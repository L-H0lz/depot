// Startet die gebaute App (Debug-APK) in einem Android-Emulator oder auf einem angeschlossenen Handy.
// Aufruf: npm run test:android -- mit laufendem Gerät und APK unter android/app/build/outputs/apk/debug/
const {test,expect,_android}=require('@playwright/test');
const fs=require('fs'),path=require('path');
const {skipSignin,simulate,KEYS,stored,local,addPosition,openPosition}=require('../tests/helpers');
const PKG='io.github.lh0lz.depot',APK=path.join(__dirname,'../android/app/build/outputs/apk/debug/app-debug.apk');
const SHOTS=path.join(__dirname,'../test-results/bilder');
let dev;
const sh=async c=>(await dev.shell(c)).toString().trim();
const shot=async name=>{fs.mkdirSync(SHOTS,{recursive:true});await dev.screenshot({path:path.join(SHOTS,name+'.png')})};
async function open({signin}={}){
 let page;
 for(let n=1;;n++){
  await sh(`am force-stop ${PKG}`);
  await sh(`am start -W -n ${PKG}/.MainActivity`);
  page=await (await dev.webView({pkg:PKG},{timeout:6e4})).page();
  await page.waitForLoadState();
  // Direkt nach dem Hochfahren braucht der Emulator für den ersten Start manchmal viele Sekunden
  const t=Date.now();
  await expect.poll(()=>page.evaluate(()=>window.depotReady===true),{timeout:6e4,message:'App ist vollständig gestartet'}).toBe(true);
  if(Date.now()-t>2000)console.log('Start der App dauerte nach dem Laden noch '+(Date.now()-t)+' ms');
  // Kurz nach dem Hochfahren zeigt der Emulator die App manchmal gar nicht an: Sie läuft, ihr Fenster bleibt aber 0 x 0 groß.
  // Dann festhalten, was stattdessen vorn ist, und neu starten
  const shown=await expect.poll(()=>page.evaluate(()=>Math.min(innerWidth,innerHeight)),{timeout:2e4}).toBeGreaterThan(200).then(()=>true,()=>false);
  if(shown)break;
  console.log(`Start ${n}: Fenster ohne Größe. `+await sh('dumpsys activity activities | grep -m3 -E "ResumedActivity|mSleeping"; dumpsys window | grep -m4 -E "mCurrentFocus|mFocusedApp|KeyguardShowing|mAwake"'));
  await shot('ohne-fenster-'+n);
  if(n===3)throw Error('Das Fenster der App bleibt ohne Größe');
 }
 if(!signin)await skipSignin(page);
 return page;
}
test.beforeAll(async()=>{
 [dev]=await _android.devices();
 if(!dev)throw Error('Kein Android-Gerät gefunden (adb devices)');
 dev.setDefaultTimeout(6e4);
 console.log('Android '+await sh('getprop ro.build.version.release')+', '+await sh('dumpsys webviewupdate | grep -m1 "Current WebView"'));
 await sh(`pm uninstall ${PKG}`);
 await dev.installApk(APK);
});
test.afterAll(()=>dev?.close());

test('startet mit den Dateien aus der App',async()=>{
 const page=await open();
 await expect(page).toHaveTitle('Depot');
 await expect(page.getByRole('heading',{name:'Einstellungen'})).toBeVisible();
 expect(await page.evaluate(()=>location.origin)).toBe('https://localhost');
 expect(await page.evaluate(()=>typeof window.Capacitor)).toBe('object');
 expect(await page.evaluate(async()=>(await navigator.serviceWorker?.getRegistrations())?.length||0)).toBe(0);
 await shot('start');
});
test('startet ohne Internet und behält gespeicherte Daten',async()=>{
 let page=await open();
 await page.evaluate(()=>localStorage.setItem('probe','bleibt'));
 // Android schreibt den Speicher verzögert auf die Platte
 await page.waitForTimeout(6000);
 await sh('svc wifi disable');await sh('svc data disable');
 try{
  page=await open();
  await expect(page.getByRole('heading',{name:'Einstellungen'})).toBeVisible();
  expect(await page.evaluate(()=>localStorage.getItem('probe'))).toBe('bleibt');
  await shot('ohne-internet');
 }finally{await sh('svc wifi enable');await sh('svc data enable')}
});
const back=()=>sh('input keyevent 4');
const front=async()=>(await sh('dumpsys activity activities | grep -m1 topResumedActivity')).includes(PKG);
test('Zurück-Taste führt durch die App und verlässt sie erst auf der Startseite',async()=>{
 const page=await open();
 await page.locator('#homebtn').click();
 await page.locator('#addbtn').click();
 await expect(page.locator('#modal')).toBeVisible();
 await shot('tastatur');
 // Bei offener Tastatur schließt die erste Zurück-Taste nur diese
 await expect.poll(async()=>{if(await page.locator('#modal').isVisible())await back();
  // Das Fenster gleitet erst hinaus. Eine zweite Zurück-Taste in dieser Zeit gälte schon der Startseite
  await page.waitForTimeout(1000);return page.locator('#modal').isVisible()}).toBe(false);
 await expect(page.locator('#homeview')).toBeVisible();
 expect(await front()).toBe(true);
 await page.locator('#setbtn').click();
 await back();
 await expect(page.locator('#homeview')).toBeVisible();
 expect(await front()).toBe(true);
 await shot('startseite');
 await back();
 await expect.poll(front).toBe(false);
});
test('Inhalt liegt nicht unter Statusleiste oder Navigationsleiste',async()=>{
 const page=await open();
 // Entweder hält die App Abstand über das CSS oder Android rückt die ganze Ansicht ein
 const m=await page.evaluate(()=>({top:document.querySelector('main').getBoundingClientRect().top,nav:innerHeight-document.getElementById('homebtn').getBoundingClientRect().bottom,below:parseFloat(getComputedStyle(document.body).paddingBottom),pad:parseFloat(getComputedStyle(document.body).paddingTop),h:innerHeight*devicePixelRatio,screen:screen.height*devicePixelRatio}));
 console.log('Ränder '+JSON.stringify(m));
 expect(m.pad>0||m.h<m.screen-50).toBe(true);
 // Die Leiste unten endet über der Navigationsleiste von Android
 expect(m.nav).toBeGreaterThanOrEqual(m.below-1);
});
test('Sicherung speichern und wieder einlesen',async()=>{
 let page=await open();
 await page.evaluate(()=>localStorage.setItem('pos',JSON.stringify([{sym:'AAPL',name:'Apple Inc.',qty:10,buy:80}])));
 await page.reload();
 if(await page.locator('#settingsview').isHidden())await page.locator('#setbtn').click();
 // Abbrechen darf keinen Erfolg melden
 await page.locator('#bksave').click();
 await dev.wait({res:'android:id/button1'});
 // Die erste Zurück-Taste schließt im Dialog nur die Tastatur
 await expect(async()=>{if(!await front())await back();await page.waitForTimeout(1500);expect(await front()).toBe(true)}).toPass({timeout:4e4});
 await expect(page.locator('#bkmsg')).toHaveText('Sichern abgebrochen.');

 await page.locator('#bksave').click();
 await page.waitForTimeout(3000);
 await shot('speicherdialog');
 console.log('Speicherdialog: '+await page.locator('#bkmsg').textContent()+' | '+await sh('dumpsys activity activities | grep -m1 topResumedActivity'));
 await dev.wait({res:'android:id/button1'});
 const save=await dev.info({res:'android:id/button1'}),{x,y,width,height}=save.bounds;
 console.log('Speichern-Knopf '+JSON.stringify(save));
 await sh(`input tap ${Math.round(x+width/2)} ${Math.round(y+height/2)}`);
 await page.waitForTimeout(3000);
 await shot('nach-speichern');
 console.log('Nach dem Tippen: '+await page.locator('#bkmsg').textContent()+' | im Vordergrund: '+await front()+' | '+await sh('logcat -d -t 400 | grep -iE "Capacitor|DocumentsUI|AndroidRuntime" | tail -15'));
 await expect(page.locator('#bkmsg')).toHaveText('Sicherung gespeichert.',{timeout:2e4});
 const name=await page.evaluate(()=>'depot-sicherung-'+today()+'.json');
 const file=await sh(`find /sdcard/ -name "${name}" 2>/dev/null | head -1`);
 expect(JSON.parse(await sh(`cat "${file}"`)).data.pos[0].sym).toBe('AAPL');

 await page.evaluate(()=>localStorage.setItem('pos','[]'));
 await page.reload();
 if(await page.locator('#settingsview').isHidden())await page.locator('#setbtn').click();
 await page.locator('#bkload').click();
 await page.waitForTimeout(4000);
 await shot('datei-waehlen');
 console.log('Dateiauswahl: '+await sh('dumpsys activity activities | grep -m1 topResumedActivity')+' | '+await sh('logcat -d -t 300 | grep -iE "Capacitor|AndroidRuntime|chooser" | tail -12'));
 // Je nach Android-Fassung öffnet sich „Zuletzt verwendet“ statt des Ordners, in dem die Sicherung liegt
 if(!await dev.wait({text:name},{timeout:8e3}).then(()=>true,()=>false)){
  await dev.tap({desc:'Show roots'});
  await page.waitForTimeout(1500);
  await shot('datei-ordner');
  await dev.tap({text:'Downloads'});
  await page.waitForTimeout(2000);
  await shot('datei-downloads');
  await dev.wait({text:name});
 }
 await dev.tap({text:name});
 await expect(page.locator('#askx')).toContainText('1 Position (AAPL)');
 await page.locator('#aska').click();
 await expect(page.locator('#bkmsg')).toContainText('Wiederhergestellt: 1 Position');
 await shot('wiederhergestellt');
});
test('Hell und Dunkel folgen dem Handy oder der Wahl in den Einstellungen, auch nach dem Neustart',async()=>{
 let page=await open();
 const dark=()=>page.evaluate(()=>document.documentElement.classList.contains('dark')),pick=t=>page.locator('#farbe').getByRole('button',{name:t}).click();
 // Statusleiste auf dem Bildschirmfoto: dunkle Fläche mit heller Schrift oder umgekehrt, sonst „unlesbar“
 const bars=async()=>page.evaluate(async src=>{
  const i=new Image();i.src=src;await i.decode();
  const c=document.createElement('canvas');c.width=i.width;c.height=120;
  const x=c.getContext('2d');x.drawImage(i,0,0);
  const d=x.getImageData(0,0,c.width,120).data,l=[];
  for(let k=0;k<d.length;k+=4)l.push((d[k]+d[k+1]+d[k+2])/3);
  l.sort((a,b)=>a-b);
  const mid=l[l.length>>1],lo=l[0],hi=l[l.length-1];
  return mid<60&&hi>150?true:mid>180&&lo<120?false:'unlesbar '+[lo,mid,hi].map(Math.round);
 },'data:image/png;base64,'+(await dev.screenshot()).toString('base64'));
 const show=async()=>{if(await page.locator('#settingsview').isHidden())await page.locator('#setbtn').click()};
 try{
  for(const [night,want] of [['no',false],['yes',true],['no',false]]){
   await sh('cmd uimode night '+night);
   await expect.poll(dark,{message:'Handy nachts '+night}).toBe(want);
   await expect.poll(bars,{message:'Statusleiste nachts '+night}).toBe(want);
  }
  await show();await shot('hell');
  await pick('Dunkel');
  expect(await dark()).toBe(true);await expect.poll(bars).toBe(true);
  await page.waitForTimeout(6000);
  page=await open();
  expect(await dark()).toBe(true);await expect.poll(bars).toBe(true);
  await show();await shot('dunkel');
  await pick('Hell');await sh('cmd uimode night yes');await page.waitForTimeout(1500);
  expect(await dark()).toBe(false);await expect.poll(bars).toBe(false);
  await pick('Wie das Gerät');
  await expect.poll(dark).toBe(true);
 }finally{await sh('cmd uimode night no')}
});
test('Links nach außen öffnen sich nicht in der App',async()=>{
 const page=await open();
 await page.evaluate(()=>{const a=document.createElement('a');a.href='https://www.tradingview.com/';a.target='_blank';document.body.append(a);a.click()});
 await expect.poll(front).toBe(false);
 expect(await page.evaluate(()=>location.href)).toContain('https://localhost');
});
// Alle Teile zusammen: Kurse, Eingabe, Konto, Neustart und Zurück-Taste in der gebauten App. Dienste nachgebaut, Firestore im Emulator.
test('Ganzer Ablauf: Kurse, Position, Konto, Neustart, Verkauf',async()=>{
 await sh(`pm clear ${PKG}`);
 const accounts=new Map(),problems=[],start=async()=>{
  // Ohne Internet starten, bis die Dienste nachgebaut sind: Das echte Firebase würde das Testkonto abweisen und abmelden
  await sh('svc wifi disable');await sh('svc data disable');
  const page=await open();
  await simulate(page.context(),page,{accounts,problems});
  await sh('svc wifi enable');await sh('svc data enable');
  await expect.poll(()=>page.evaluate(()=>navigator.onLine),{timeout:3e4}).toBe(true);
  await page.reload();
  return page;
 };
 let page=await start();
 const f=page.locator('#keys');
 await f.locator('[name=key]').fill(KEYS.key);
 await f.locator('[name=secret]').fill(KEYS.secret);
 await f.getByRole('button',{name:'Zugang speichern'}).click();
 await expect(page.locator('#homeview')).toBeVisible();
 await addPosition(page,'AAPL','2,5','80');
 // 2,5 Stück zu 200 $ und Kurs 0,5 sind 250 €
 await expect(page.locator('#total')).toContainText('250,00');
 await page.locator('#setbtn').click();
 await page.locator('#login [name=email]').fill('test@example.com');
 await page.locator('#login [name=pw]').fill('geheim-123');
 await page.getByRole('button',{name:'Neues Konto anlegen'}).click();
 await expect(page.locator('#acctstate')).toContainText('Abgeglichen um');
 await shot('konto');
 const uid=(await local(page,'acct')).uid;
 expect((await stored(uid)).filter(p=>p.sym).map(p=>[p.sym,p.qty])).toEqual([['AAPL',2.5]]);
 await page.waitForTimeout(6000);

 page=await start();
 await expect(page.locator('#total')).toContainText('250,00');
 await shot('depot');
 await openPosition(page,'AAPL');
 await expect(page.locator('#chartview')).toBeVisible();
 await page.waitForTimeout(1500);
 await shot('aktie');
 await page.locator('#actSell').click();
 const s=page.locator('#sform');
 await s.locator('[name=qty]').fill('1,5');
 await s.locator('[name=price]').fill('100');
 await s.locator('button').last().click();
 await expect.poll(async()=>(await stored(uid)).filter(p=>p.sym).map(p=>p.qty)).toEqual([1]);
 await expect(async()=>{if(await page.locator('#homeview').isHidden())await back();await page.waitForTimeout(800);expect(await page.locator('#homeview').isVisible()).toBe(true)}).toPass({timeout:3e4});
 await expect(page.locator('#total')).toContainText('100,00');
 await shot('nach-verkauf');
 expect(problems).toEqual([]);
});
// Nur mit LIVE=1: Darf die App (Herkunft https://localhost) die echten Dienste ansprechen? Ohne Schlüssel, daher ist 401 oder 403 in Ordnung.
test('Echte Dienste lassen die App zu',async()=>{
 test.skip(!process.env.LIVE,'nur mit LIVE=1');
 const page=await open();
 const r=await page.evaluate(async()=>{
  const out={},H={'APCA-API-KEY-ID':'x','APCA-API-SECRET-KEY':'x'};
  const get=async(n,u,headers)=>{try{out[n]=(await fetch(u,{headers})).status}catch(e){out[n]=String(e)}};
  await get('kurse','https://data.alpaca.markets/v2/stocks/snapshots?symbols=AAPL',H);
  await get('aktien','https://paper-api.alpaca.markets/v2/clock',H);
  await get('wechselkurs','https://api.frankfurter.dev/v1/latest?base=USD&symbols=EUR');
  await get('firestore','https://firestore.googleapis.com/v1/projects/depot-3e6b7/databases/(default)/documents/users/x',{Authorization:'Bearer x'});
  out.live=await new Promise(ok=>{const w=new WebSocket('wss://stream.data.alpaca.markets/v2/iex');w.onmessage=()=>{ok('verbunden');w.close()};w.onerror=()=>ok('Fehler');setTimeout(()=>ok('Zeit abgelaufen'),15e3)});
  return out;
 });
 console.log('Echte Dienste: '+JSON.stringify(r));
 for(const k of ['kurse','aktien'])expect([401,403]).toContain(r[k]);
 expect(r.wechselkurs).toBe(200);
 expect(r.firestore).toBeGreaterThanOrEqual(400);
 expect(r.live).toBe('verbunden');
});
test('Eingaben bleiben bei offener Tastatur erreichbar, Komma lässt sich tippen',async()=>{
 await sh('settings put secure show_ime_with_hard_keyboard 1');
 const page=await open(),keyboard=async()=>(await sh('dumpsys input_method | grep -m1 mInputShown')).includes('mInputShown=true');
 await page.locator('#homebtn').click();
 await page.locator('#addbtn').click();
 const qty=page.locator('#add [name=qty]');
 await qty.click();
 await page.waitForTimeout(3000);
 if(!await keyboard()){
  // Echter Fingertipp; screenY = Lage der Ansicht auf dem Bildschirm
  const p=await qty.evaluate(e=>{const r=e.getBoundingClientRect();return{x:Math.round((r.x+r.width/2)*devicePixelRatio),y:Math.round((r.y+r.height/2+screenY)*devicePixelRatio),screenY}});
  console.log('Fingertipp '+JSON.stringify(p));
  await sh(`input tap ${p.x} ${p.y}`);
 }
 await expect.poll(keyboard,{timeout:2e4}).toBe(true);
 await sh('input text 2,5');
 await expect(qty).toHaveValue('2,5');
 await expect(page.locator('#nav')).toBeHidden();
 await shot('eingabe-mit-tastatur');
 const cancel=page.locator('#cancel');
 await cancel.scrollIntoViewIfNeeded();
 const m=await cancel.evaluate(e=>({bottom:e.getBoundingClientRect().bottom,view:visualViewport.height,offset:visualViewport.offsetTop}));
 console.log('Tastatur '+JSON.stringify(m));
 expect(m.bottom).toBeLessThanOrEqual(m.view+m.offset+1);
 await cancel.click();
 await expect(page.locator('#modal')).toBeHidden();
 await expect(page.locator('#nav')).toBeVisible();
});
test('Rückkehr aus dem Hintergrund: Stand bleibt, Live-Verbindung wird nach einer Minute erneuert',async()=>{
 const page=await open();
 await page.evaluate(()=>{window.count=0;connect=()=>{count++};stream={alive:()=>true,close(){},update(){}};setView('watch')});
 const away=async minutes=>{
  await sh('input keyevent 3');
  await expect.poll(()=>page.evaluate(()=>awayAt>0),{timeout:2e4}).toBe(true);
  if(minutes)await page.evaluate(m=>{awayAt-=m*6e4},minutes);
  console.log('Im Hintergrund: document.hidden='+await page.evaluate(()=>document.hidden));
  await sh(`am start -W -n ${PKG}/.MainActivity`);
  await expect.poll(()=>page.evaluate(()=>awayAt>0),{timeout:2e4}).toBe(false);
  return page.evaluate(()=>count);
 };
 expect(await away(0)).toBe(0);
 expect(await away(2)).toBe(1);
 await expect(page.locator('#watchview')).toBeVisible();
});
test('Querformat: nichts wird abgeschnitten, Eingaben bleiben erhalten',async()=>{
 const page=await open();
 await page.locator('#searchbtn').click();
 await page.locator('#q').fill('Probe');
 await sh('settings put system accelerometer_rotation 0');
 await sh('settings put system user_rotation 1');
 try{
  await expect.poll(()=>page.evaluate(()=>innerWidth>innerHeight),{timeout:2e4}).toBe(true);
  await page.waitForTimeout(1000);
  await shot('querformat');
  await expect(page.locator('#q')).toHaveValue('Probe');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }finally{await sh('settings put system user_rotation 0')}
});
test('Beim Öffnen erscheint das Anmelde-Fenster, nach der Anmeldung nicht mehr',async()=>{
 await sh(`pm clear ${PKG}`);
 const accounts=new Map(),problems=[];
 let page=await open({signin:true});
 await expect(page.locator('#signin')).toBeVisible();
 // Das Startbild von Android verschwindet erst kurz nach dem Laden
 await page.waitForTimeout(3000);
 await shot('anmeldung');
 await simulate(page.context(),page,{accounts,problems});
 await page.locator('#login [name=email]').click();
 await page.waitForTimeout(2000);
 await shot('anmeldung-tastatur');
 await page.locator('#login [name=email]').fill('fenster@example.com');
 await page.locator('#login [name=pw]').fill('geheim-123');
 await page.getByRole('button',{name:'Neues Konto anlegen'}).click();
 await expect(page.locator('#signin')).toBeHidden();
 await expect(page.locator('#acctstate')).toContainText('Abgeglichen um');
 await page.waitForTimeout(6000);
 // Ohne Internet neu starten: Das echte Firebase kennt das Testkonto nicht und würde es sonst abmelden
 await sh('svc wifi disable');await sh('svc data disable');
 try{
  page=await open({signin:true});
  await expect(page.locator('#acctmail')).toContainText('fenster@example.com');
  await expect(page.locator('#signin')).toBeHidden();
 }finally{await sh('svc wifi enable');await sh('svc data enable')}
 expect(problems).toEqual([]);
 await sh(`pm clear ${PKG}`);
});
test('Anmelde-Fenster: Zurück-Taste führt ohne Konto weiter',async()=>{
 await sh(`pm clear ${PKG}`);
 const page=await open({signin:true});
 await expect(page.locator('#signin')).toBeVisible();
 await back();
 await expect(page.locator('#signin')).toBeHidden();
 expect(await front()).toBe(true);
});
