const {readFileSync}=require('fs');
const {test,expect,openPosition,local,FIRESTORE}=require('./helpers');
const POS=[{sym:'AAPL',name:'Apple Inc.',qty:10,buy:80}];
const back=page=>page.evaluate(()=>phone.back());
const minimized=page=>page.evaluate(()=>phone.calls.filter(c=>c==='App.minimizeApp').length);
const settings=page=>page.locator('#setbtn').click();
const msg=page=>page.locator('#bkmsg');

test('Zurück-Taste schließt immer nur das Oberste und verlässt die App erst auf der Startseite',async({device})=>{
 const page=await device({native:true,storage:{pos:POS}});
 // Aktie mit offenem Formular
 await openPosition(page,'AAPL');
 await page.locator('#actSell').click();
 await back(page);
 await expect(page.locator('#sform')).toBeHidden();
 await expect(page.locator('#chartview')).toBeVisible();
 await back(page);
 await expect(page.locator('#homeview')).toBeVisible();
 // Einstellungen und Watchlist
 for(const b of ['#setbtn','#watchbtn']){
  await page.locator(b).click();
  await back(page);
  await expect(page.locator('#homeview')).toBeVisible();
 }
 // Suche
 await page.locator('#searchbtn').click();
 await page.locator('#q').fill('App');
 await back(page);
 await expect(page.locator('#q')).toHaveValue('');
 await back(page);
 await expect(page.locator('#homeview')).toBeVisible();
 // Fenster und Rückfrage übereinander
 await page.locator('#addbtn').click();
 await page.locator('#add [name=sym]').fill('MSFT');
 await page.locator('#add [name=qty]').fill('1.250');
 await page.locator('#add [name=buy]').fill('100');
 await page.getByRole('button',{name:'Position speichern'}).click();
 await expect(page.locator('#ask')).toBeVisible();
 await back(page);
 await expect(page.locator('#ask')).toBeHidden();
 await expect(page.locator('#modal')).toBeVisible();
 await back(page);
 await expect(page.locator('#modal')).toBeHidden();
 await expect(page.locator('#list')).not.toContainText('Microsoft');

 expect(await minimized(page)).toBe(0);
 await back(page);
 expect(await minimized(page)).toBe(1);
});

test('Aus der Watchlist geöffnete Aktie führt zurück zur Watchlist',async({device})=>{
 const page=await device({native:true,storage:{watch:[{sym:'MSFT',name:'Microsoft'}]}});
 await page.locator('#watchbtn').click();
 await page.locator('#wlist .pick').click();
 await back(page);
 await expect(page.locator('#watchview')).toBeVisible();
 await back(page);
 await expect(page.locator('#homeview')).toBeVisible();
});

test('Rückfrage ohne Abbrechen wird von der Zurück-Taste nicht beantwortet',async({device})=>{
 const page=await device({native:true,signin:true});
 await page.locator('#signskip').click();
 await page.evaluate(()=>{window.answer=0;ask('Welcher Stand gilt?','','Konto','Gerät').then(r=>{answer=r})});
 await expect(page.locator('#ask')).toBeVisible();
 await back(page);
 expect(await minimized(page)).toBe(1);
 await expect(page.locator('#ask')).toBeVisible();
 expect(await page.evaluate(()=>answer)).toBe(0);
});

test('Sicherung wird in der App über den Speicherdialog gesichert und lässt sich wieder einlesen',async({device})=>{
 const page=await device({native:true,storage:{pos:POS}});
 await settings(page);
 await page.locator('#bksave').click();
 await expect(msg(page)).toHaveText('Sicherung gespeichert.');
 const [[name,text]]=await page.evaluate(()=>Object.entries(phone.files));
 expect(name).toMatch(/^depot-sicherung-.*\.json$/);
 expect(await page.locator('#bkfile').getAttribute('accept')).toBe('*/*');
 // Dateiverwaltungen kennen die Endung oft nicht
 await page.locator('#bkfile').setInputFiles({name,mimeType:'application/octet-stream',buffer:Buffer.from(text)});
 await page.locator('#aska').click();
 await expect(msg(page)).toContainText('Wiederhergestellt: 1 Position');
});

test('Abgebrochenes oder fehlgeschlagenes Speichern wird nie als Erfolg gemeldet',async({device})=>{
 const page=await device({native:true,storage:{pos:POS}});
 await settings(page);
 await page.evaluate(()=>{phone.pick=false});
 await page.locator('#bksave').click();
 await expect(msg(page)).toHaveText('Sichern abgebrochen.');
 await page.evaluate(()=>{phone.pick=true;phone.fail=true});
 await page.locator('#bksave').click();
 await expect(msg(page)).toContainText('konnte nicht gespeichert werden');
});

// Live-Verbindungen, die seit dem Start der Seite geöffnet wurden
async function reconnects(page,minutes,how){
 return page.evaluate(([m,how])=>{
  let n=0;const Real=WebSocket,now=Date.now;
  window.WebSocket=class extends Real{constructor(...a){super(...a);n++}};
  const show=h=>{
   if(how!=='browser')h?phone.pause():phone.resume();
   if(how==='android')return;
   Object.defineProperty(document,'hidden',{configurable:true,get:()=>h});document.dispatchEvent(new Event('visibilitychange'))};
  show(true);Date.now=()=>now()+m*6e4;show(false);
  Date.now=now;window.WebSocket=Real;
  return n;
 },[minutes,how]);
}
test('Nach längerer Zeit im Hintergrund baut die App die Live-Verbindung neu auf, die Website nicht',async({device})=>{
 for(const [native,minutes,count,how] of [[true,5,1,'browser'],[true,5,1,'android'],[true,5,1,'beide'],[true,.1,0,'beide'],[false,5,0,'browser']]){
  const page=await device({native,storage:{pos:POS}});
  await expect.poll(()=>page.evaluate(()=>liveOk)).toBe(true);
  expect(await reconnects(page,minutes,how)).toBe(count);
 }
});

test('Website bleibt unverändert: Download statt Speicherdialog, kein App-Layout',async({device})=>{
 const page=await device({storage:{pos:POS}});
 expect(await page.evaluate(()=>[handy.app,document.documentElement.className])).toEqual([false,'']);
 expect(await page.locator('#bkfile').getAttribute('accept')).toBe('application/json,.json');
 await settings(page);
 const [d]=await Promise.all([page.waitForEvent('download'),page.locator('#bksave').click()]);
 expect(JSON.parse(readFileSync(await d.path(),'utf8')).app).toBe('depot');
});

const popup=page=>page.locator('#signin');
test('Anmelde-Fenster erscheint in der App bei jedem Öffnen ohne Konto und lässt sich überspringen',async({device})=>{
 const page=await device({native:true,signin:true,storage:{pos:POS}});
 await expect(popup(page)).toBeVisible();
 await page.getByRole('button',{name:'Ohne Konto weiter'}).click();
 await expect(popup(page)).toBeHidden();
 await expect(page.locator('#list')).toContainText('Apple');
 // Das Formular steht danach wieder in den Einstellungen
 await settings(page);
 await expect(page.locator('#settingsview #login')).toBeVisible();
 await page.reload();
 await expect(popup(page)).toBeVisible();
 await back(page);
 await expect(popup(page)).toBeHidden();
 expect(await minimized(page)).toBe(0);
});
test('Anmelde-Fenster zeigt Fehler und blockiert den Start ohne Internet nicht',async({device})=>{
 const page=await device({native:true,signin:true,storage:{pos:POS}});
 const f=popup(page).locator('#login');
 await f.locator('[name=email]').fill('niemand@example.com');
 await f.locator('[name=pw]').fill('falsch-123');
 await f.getByRole('button',{name:'Anmelden',exact:true}).click();
 await expect(popup(page).locator('#acctmsg')).toHaveText('E-Mail oder Passwort stimmt nicht.');
 page.net.offline=true;
 await f.getByRole('button',{name:'Anmelden',exact:true}).click();
 await expect(popup(page).locator('#acctmsg')).toHaveText('Keine Verbindung zum Konto-Dienst.');
 await page.locator('#signskip').click();
 await expect(page.locator('#list')).toContainText('Apple');
});
test('Nach der Anmeldung schließt sich das Fenster und kommt erst nach dem Abmelden wieder',async({device})=>{
 test.skip(!FIRESTORE,'braucht den Firestore-Emulator (npm test)');
 const page=await device({native:true,signin:true,storage:{pos:POS}});
 const f=popup(page).locator('#login');
 await f.locator('[name=email]').fill('neu@example.com');
 await f.locator('[name=pw]').fill('geheim-123');
 await f.getByRole('button',{name:'Neues Konto anlegen'}).click();
 await expect(popup(page)).toBeHidden();
 await expect.poll(async()=>(await local(page,'sync'))?.dirty).toBe(false);
 await page.reload();
 await expect(page.locator('#list')).toContainText('Apple');
 await expect(popup(page)).toBeHidden();
 await settings(page);
 await page.locator('#logout').click();
 await expect(page.locator('#login')).toBeVisible();
 await page.reload();
 await expect(popup(page)).toBeVisible();
});
test('Die Website zeigt kein Anmelde-Fenster',async({device})=>{
 const page=await device({signin:true,storage:{pos:POS}});
 await expect(page.locator('#list')).toContainText('Apple');
 await expect(popup(page)).toBeHidden();
});

test('Eine Rückfrage liegt über dem Anmelde-Fenster und lässt sich zuerst beantworten',async({device})=>{
 const page=await device({native:true,keys:null});
 await page.evaluate(()=>{ask('Frage','','A','B').then(x=>{window.picked=x})});
 await expect(page.locator('#askt')).toHaveText('Frage');
 await page.locator('#aska').click();
 await expect.poll(()=>page.evaluate(()=>window.picked)).toBe('a');
 await page.locator('#homebtn').click();
 await expect(page.locator('#signin')).toBeHidden();
 await expect(page.locator('#homeview')).toBeVisible();
});
