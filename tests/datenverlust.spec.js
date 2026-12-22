// Mehrere Tabs, mehrere Geräte, voller Speicher und beschädigte Einträge dürfen keine Käufe oder Verkäufe kosten
const {test,expect,FIRESTORE,firestore,stored,docPath,local,addPosition,openPosition}=require('./helpers');
const AAPL={sym:'AAPL',name:'Apple Inc.',qty:10,buy:80},MSFT={sym:'MSFT',name:'Microsoft Corporation',qty:2,buy:150},TSLA={sym:'TSLA',name:'Tesla, Inc.',qty:4,buy:100};
const SALE={id:1,d:'2026-01-05',sym:'TSLA',name:'Tesla, Inc.',qty:1,price:120,buy:100};
const symbols=a=>a.filter(p=>p.sym).map(p=>p.sym).sort();
const qty=(a,s)=>a.find(p=>p.sym===s)?.qty;

async function secondTab(page){
 const tab=await page.context().newPage();
 tab.dialogs=[];
 tab.on('dialog',d=>{tab.dialogs.push(d.message());return d.accept()});
 await tab.goto('/index.html');
 return tab;
}
async function sell(page,sym,n,price){
 await openPosition(page,sym);
 await page.locator('#actSell').click();
 await page.locator('#sform [name=qty]').fill(n);
 await page.locator('#sform [name=price]').fill(price);
 await page.getByRole('button',{name:'Verkauf speichern'}).click();
 await expect(page.locator('#sform')).toBeHidden();
}
async function buyMore(page,sym,n,price){
 await openPosition(page,sym);
 await page.locator('#actPos').click();
 await page.locator('#qform [name=qty]').fill(n);
 await page.locator('#qform [name=buy]').fill(price);
 await page.locator('#qform button').click();
 await expect(page.locator('#qform')).toBeHidden();
}

test.describe('Zwei Tabs',()=>{
 test('Käufe und Verkäufe aus beiden Tabs bleiben erhalten und erscheinen im anderen',async({device})=>{
  const a=await device({storage:{pos:[AAPL,TSLA]}}),b=await secondTab(a);
  await addPosition(a,'MSFT','2','150');
  await expect(b.locator('#list')).toContainText('Microsoft');
  await sell(b,'TSLA','1','120');
  await expect(a.locator('#slist')).toContainText('Tesla');
  await sell(a,'AAPL','3','100');
  const pos=await local(b,'pos');
  expect([qty(pos,'AAPL'),qty(pos,'MSFT'),qty(pos,'TSLA')]).toEqual([7,2,3]);
  expect((await local(b,'sales')).map(x=>x.sym)).toEqual(['TSLA','AAPL']);
 });

 test('Auch ein Tab, der keine Nachricht über die Änderung bekam, überschreibt sie nicht',async({device})=>{
  const a=await device({storage:{pos:[AAPL]}}),b=await a.context().newPage();
  await b.addInitScript(()=>addEventListener('storage',e=>e.stopImmediatePropagation(),true));
  await b.goto('/index.html');
  await addPosition(a,'MSFT','2','150');
  await expect.poll(async()=>symbols(await local(a,'pos'))).toEqual(['AAPL','MSFT']);
  await expect(b.locator('#list')).not.toContainText('Microsoft');
  await addPosition(b,'TSLA','1','100');
  await expect.poll(async()=>symbols(await local(a,'pos'))).toEqual(['AAPL','MSFT','TSLA']);
 });

 test('Offenes Bearbeiten-Formular überschreibt keinen Kauf aus dem anderen Tab',async({device})=>{
  const a=await device({storage:{pos:[AAPL]}}),b=await secondTab(a);
  await openPosition(b,'AAPL');
  await b.locator('#actEdit').click();
  await b.locator('#eform [name=qty]').fill('12');
  await buyMore(a,'AAPL','5','80');
  await b.locator('#eform button').click();
  await expect.poll(()=>b.dialogs.join()).toContain('inzwischen');
  expect(qty(await local(a,'pos'),'AAPL')).toBe(15);
  await expect(b.locator('#eform [name=qty]')).toHaveValue('15');
 });
});

test.describe('Speicherfehler',()=>{
 const fill=page=>page.evaluate(()=>{
  localStorage.removeItem('assets');
  for(let n=1<<20;n>=1;n=n>>1)for(let i=0;;i++)try{localStorage.setItem('voll'+n+'-'+i,'x'.repeat(n))}catch{break}
 });

 test('Bei vollem Speicher bleibt das Formular offen und der Fehler sichtbar',async({device})=>{
  const a=await device({storage:{pos:[AAPL]}});
  // Der erste Verlaufspunkt muss gespeichert sein, sonst meldet die App zusätzlich den Depotverlauf
  await expect.poll(async()=>(await local(a,'hist'))?.length).toBe(1);
  await expect.poll(()=>local(a,'assets')).not.toBeNull();
  await fill(a);
  await addPosition(a,'MSFT','2','150');
  await expect(a.locator('#warn')).toContainText('Nicht gespeichert: Positionen und Verkäufe');
  expect(a.dialogs.join()).toContain('Nicht gespeichert');
  await expect(a.locator('#modal')).toBeVisible();
  await expect(a.locator('#add [name=qty]')).toHaveValue('2');
  await expect(a.locator('#list')).not.toContainText('Microsoft');
  expect(await local(a,'pos')).toEqual([AAPL]);
  // Platz geschaffen: derselbe Klick speichert, der Hinweis verschwindet
  await a.evaluate(()=>{for(const k of Object.keys(localStorage))if(k.startsWith('voll'))localStorage.removeItem(k)});
  await a.getByRole('button',{name:'Position speichern'}).click();
  await expect(a.locator('#modal')).toBeHidden();
  await expect(a.locator('#warn')).toBeHidden();
  expect(symbols(await local(a,'pos'))).toEqual(['AAPL','MSFT']);
 });

 test('Scheitert nur der Verkauf am Speicher, sinkt auch der Bestand nicht',async({device})=>{
  const a=await device({storage:{pos:[AAPL]}});
  await a.evaluate(()=>{const set=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k==='sales')throw new DOMException('voll','QuotaExceededError');return set.call(this,k,v)}});
  await openPosition(a,'AAPL');
  await a.locator('#actSell').click();
  await a.locator('#sform [name=qty]').fill('3');
  await a.locator('#sform [name=price]').fill('100');
  await a.getByRole('button',{name:'Verkauf speichern'}).click();
  await expect(a.locator('#warn')).toContainText('Nicht gespeichert');
  await expect(a.locator('#sform')).toBeVisible();
  expect(qty(await local(a,'pos'),'AAPL')).toBe(10);
 });

 test('Die Suchliste macht Platz für einen Kauf',async({device})=>{
  const a=await device({storage:{pos:[AAPL]}});
  await expect.poll(()=>local(a,'assets')).not.toBeNull();
  await fill(a);
  await a.evaluate(()=>{for(const k of Object.keys(localStorage))if(k.startsWith('voll')&&localStorage.getItem(k).length<5000)localStorage.removeItem(k);localStorage.setItem('assets',JSON.stringify({t:Date.now(),list:[['X','x'.repeat(4000)]]}));
   for(let n=4096;n>=1;n=n>>1)for(let i=0;;i++)try{localStorage.setItem('voll'+n+'-'+i,'x'.repeat(n))}catch{break}});
  await addPosition(a,'MSFT','2','150');
  await expect(a.locator('#modal')).toBeHidden();
  expect(symbols(await local(a,'pos'))).toEqual(['AAPL','MSFT']);
 });
});

test.describe('Beschädigte Einträge',()=>{
 const setRaw=async(page,o)=>{await page.evaluate(o=>{for(const k in o)localStorage.setItem(k,o[k])},o);await page.reload()};
 const copies=page=>page.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('defekt|')).map(k=>localStorage[k]));

 test('App startet trotz unlesbarer Einträge in allen Speicherplätzen',async({device})=>{
  const a=await device({storage:{pos:[AAPL]}}),names=['pos','sales','watch','hist','acct','sync','syncx','assets','rate','ratedate','prices','views','hviews','hrange','hmode','tf','sort','wsort','line','hide','logokey','gapsok'];
  for(const bad of ['{"a":','{"a":1}','5','"text"','[null,1,{"sym":5}]']){
   await setRaw(a,Object.fromEntries(names.map(k=>[k,bad])));
   await expect(a.locator('#warn')).toContainText('beschädigt');
   await expect(a.locator('#list')).toContainText('Noch keine Positionen');
   await a.evaluate(()=>{for(const k of Object.keys(localStorage))if(k.startsWith('defekt|'))localStorage.removeItem(k)});
  }
 });

 test('Lesbare Positionen bleiben, das Original wird bis zum Löschen aufgehoben',async({device})=>{
  const a=await device(),raw=JSON.stringify([AAPL,{sym:'MSFT',qty:'zwei',buy:150}]);
  await setRaw(a,{pos:raw});
  await expect(a.locator('#list')).toContainText('Apple');
  expect(await copies(a)).toEqual([raw]);
  await addPosition(a,'TSLA','1','100');
  await expect.poll(async()=>symbols(await local(a,'pos'))).toEqual(['AAPL','TSLA']);
  await a.reload();
  await expect(a.locator('#warn')).toContainText('Positionen');
  expect(await copies(a)).toEqual([raw]);
  const [file]=await Promise.all([a.waitForEvent('download'),a.getByRole('button',{name:'Original herunterladen'}).click()]);
  expect(require('fs').readFileSync(await file.path(),'utf8')).toContain(raw);
  await a.getByRole('button',{name:'Original löschen'}).click();
  await expect(a.locator('#warn')).toBeHidden();
  expect(await copies(a)).toEqual([]);
  expect(symbols(await local(a,'pos'))).toEqual(['AAPL','TSLA']);
 });
});

test.describe('Zwei Geräte',()=>{
 test.beforeAll(()=>{if(!FIRESTORE)throw Error('Firestore-Emulator läuft nicht: bitte mit „npm test“ starten')});
 const synced=page=>expect(page.locator('#acctstate')).toContainText('Abgeglichen um');
 async function login(page,create,mail='test@example.com'){
  if(await page.locator('#settingsview').isHidden())await page.locator('#setbtn').click();
  await page.locator('#login [name=email]').fill(mail);
  await page.locator('#login [name=pw]').fill('geheim-123');
  await page.getByRole('button',{name:create?'Neues Konto anlegen':'Anmelden',exact:true}).click();
 }
 // Zwei Geräte mit demselben abgeglichenen Bestand, a danach ohne Verbindung
 async function pair(device,storage){
  const a=await device({storage});
  await login(a,true);await synced(a);
  const b=await device();
  await login(b);await synced(b);
  a.net.offline=true;
  for(const p of [a,b])await p.locator('#homebtn').click();
  return{a,b,uid:(await local(a,'acct')).uid};
 }
 const uploaded=page=>expect.poll(async()=>(await local(page,'sync')).dirty).toBe(false);
 const online=async page=>{page.net.offline=false;if(await page.locator('#settingsview').isHidden())await page.locator('#setbtn').click();await page.locator('#syncnow').click()};
 const answer=(page,name)=>page.locator('#ask').getByRole('button',{name}).click();
 const both=async(a,b,uid,want)=>{
  await uploaded(a);
  await online(b);await synced(b);
  const flat=l=>Object.fromEntries(l.filter(p=>p.sym).map(p=>[p.sym,p.qty]));
  expect(flat(await stored(uid))).toEqual(want);
  await expect.poll(async()=>flat(await local(a,'pos'))).toEqual(want);
  await expect.poll(async()=>flat(await local(b,'pos'))).toEqual(want);
 };

 test('Käufe, Verkäufe und Löschungen bei verschiedenen Aktien werden ohne Rückfrage vereint',async({device})=>{
  const {a,b,uid}=await pair(device,{pos:[AAPL,MSFT,TSLA]});
  await sell(a,'AAPL','4','100');
  await b.locator('#list .row',{hasText:'Microsoft'}).locator('.del').click();
  await sell(b,'TSLA','1','120');
  await uploaded(b);
  await online(a);await synced(a);
  await expect(a.locator('#ask')).toBeHidden();
  await both(a,b,uid,{AAPL:6,TSLA:3});
  for(const p of [a,b])expect((await local(p,'sales')).map(x=>x.sym).sort()).toEqual(['AAPL','TSLA']);
 });

 test('Kursziel auf einem Gerät und Kauf auf dem anderen passen zusammen',async({device})=>{
  const {a,b,uid}=await pair(device,{pos:[AAPL]});
  await openPosition(a,'AAPL');
  await a.locator('#goal [name=target]').fill('150');
  await a.getByRole('button',{name:'Ziel speichern'}).click();
  await buyMore(b,'AAPL','5','80');
  await uploaded(b);
  await online(a);await synced(a);
  await both(a,b,uid,{AAPL:15});
  expect((await local(b,'pos'))[0].target).toBe(150);
 });

 for(const [name,n,buy] of [['Stand aus dem Konto',15,90],['Stand von diesem Gerät',20,100],[/^Beide Änderungen/,25,102]])
  test('Dieselbe Aktie auf beiden Geräten gekauft: '+name,async({device})=>{
   const {a,b,uid}=await pair(device,{pos:[AAPL,MSFT]});
   await buyMore(a,'AAPL','10','120');
   await buyMore(b,'AAPL','5','110');
   await uploaded(b);
   await online(a);
   await expect(a.locator('#askt')).toHaveText('Apple Inc.: Welcher Stand gilt?');
   await expect(a.locator('#askx')).toContainText('Im Konto: 15 Stück zu Ø 90,00 €. Auf diesem Gerät: 20 Stück zu Ø 100,00 €');
   expect(qty(await local(a,'pos'),'AAPL')).toBe(20);
   expect(qty(await stored(uid),'AAPL')).toBe(15);
   await answer(a,name);
   await both(a,b,uid,{AAPL:n,MSFT:2});
   expect((await local(a,'pos')).find(p=>p.sym==='AAPL').buy).toBeCloseTo(buy);
  });

 test('Auf beiden Geräten gleich viel verkauft: beide Verkäufe zählen nur auf Wunsch',async({device})=>{
  const {a,b,uid}=await pair(device,{pos:[AAPL]});
  await sell(a,'AAPL','3','100');
  await sell(b,'AAPL','3','110');
  await uploaded(b);
  await online(a);
  await answer(a,/^Beide Änderungen: 4 Stück/);
  await both(a,b,uid,{AAPL:4});
  expect(await local(a,'sales')).toHaveLength(2);
 });

 test('Offene Frage entfällt, wenn der andere Tab sie beantwortet',async({device})=>{
  const {a,b,uid}=await pair(device,{pos:[AAPL]});
  await buyMore(a,'AAPL','10','120');
  await buyMore(b,'AAPL','5','110');
  await uploaded(b);
  await online(a);
  await expect(a.locator('#ask')).toBeVisible();
  const c=await secondTab(a);
  await answer(c,/^Beide Änderungen/);
  await expect(a.locator('#ask')).toBeHidden();
  await both(a,b,uid,{AAPL:25});
 });

 test('Antwort auf den Upload geht verloren: weiterer Kauf führt zu keiner falschen Frage',async({device})=>{
  const {a,b,uid}=await pair(device,{pos:[AAPL]});
  a.net.offline=false;
  await a.context().route(u=>u.hostname==='firestore.googleapis.com'&&!u.pathname.includes('/data/'),async r=>{
   if(r.request().method()!=='PATCH')return r.fallback();
   // Kommt im Konto an, das Gerät erfährt es nicht
   const f=JSON.parse(r.request().postData()).fields;
   await firestore('admin','PATCH',docPath(uid),{body:{fields:f}});
   a.net.offline=true;
   return r.abort();
  },{times:1});
  await buyMore(a,'AAPL','5','80');
  await expect.poll(async()=>qty(await stored(uid),'AAPL')).toBe(15);
  await a.locator('#homebtn').click();
  await buyMore(a,'AAPL','3','80');
  await online(a);await synced(a);
  await both(a,b,uid,{AAPL:18});
 });

 test('Beschädigter Bestand löscht nichts im Konto, sondern wird von dort ergänzt',async({device})=>{
  const {a,b,uid}=await pair(device,{pos:[AAPL,MSFT],sales:[SALE],watch:[{sym:'TSLA',name:'Tesla, Inc.'}]});
  await a.evaluate(()=>{localStorage.setItem('pos','[{"sym":"AA');localStorage.setItem('sales','kaputt');localStorage.setItem('watch','{}')});
  a.net.offline=false;
  await a.reload();
  await both(a,b,uid,{AAPL:10,MSFT:2});
  expect(await local(a,'sales')).toEqual([SALE]);
  await expect.poll(async()=>symbols(await local(a,'watch'))).toEqual(['TSLA']);
  expect(symbols(await stored(uid,'watch'))).toEqual(['TSLA']);
 });

 test('Bestand aus der vorigen App-Version ohne gemerkten Stand: Löschung im Konto wird übernommen',async({device})=>{
  const {a,b,uid}=await pair(device,{pos:[AAPL,MSFT]});
  await a.evaluate(()=>{const s=JSON.parse(localStorage.sync);localStorage.setItem('sync',JSON.stringify({uid:s.uid,t:s.t,dirty:false}))});
  await b.locator('#list .row',{hasText:'Microsoft'}).locator('.del').click();
  await uploaded(b);
  await online(a);await synced(a);
  await both(a,b,uid,{AAPL:10});
 });

 test('Zusätzliche Angaben einer neueren App-Version bleiben im Konto erhalten',async({device})=>{
  const {a,b,uid}=await pair(device,{pos:[AAPL]});
  const extra=[AAPL,{neu:1},{sonst:[[7,'x']],sales:[[1,'2026-01-05','TSLA','Tesla, Inc.',1,120,100,2.5]],div:[]}];
  await firestore('admin','PATCH',docPath(uid),{body:{fields:{pos:{stringValue:JSON.stringify(extra)}}}});
  await addPosition(a,'MSFT','2','150');
  await online(a);await synced(a);
  await both(a,b,uid,{AAPL:10,MSFT:2});
  const now=await stored(uid);
  expect(now).toContainEqual({neu:1});
  expect(now.at(-1)).toEqual(extra[2]);
 });

 test('Unlesbare Position im Konto wird gesichert und löscht nichts auf dem Gerät',async({device})=>{
  const {a,b,uid}=await pair(device,{pos:[AAPL,MSFT]});
  await firestore('admin','PATCH',docPath(uid),{body:{fields:{pos:{stringValue:JSON.stringify([AAPL,{sym:'MSFT',qty:null,buy:1},{sales:[]}])}}}});
  await online(a);await synced(a);
  await expect(a.locator('#warn')).toContainText('Daten im Konto');
  await both(a,b,uid,{AAPL:10,MSFT:2});
 });

 test('Anmeldung mit einem anderen Konto vermischt nichts ungefragt',async({device})=>{
  const a=await device({storage:{pos:[AAPL]}});
  await login(a,true);await synced(a);
  await a.locator('#logout').click();
  await expect(a.locator('#acctmsg')).toContainText('Abgemeldet');
  const b=await device({storage:{pos:[MSFT]}});
  await login(b,true,'zwei@example.com');await synced(b);
  await login(a,false,'zwei@example.com');
  await expect(a.locator('#askx')).toContainText('aus einem anderen Konto');
  await answer(a,'Stand aus dem Konto');
  await synced(a);
  expect(symbols(await local(a,'pos'))).toEqual(['MSFT']);
  expect(symbols(await stored((await local(b,'acct')).uid))).toEqual(['MSFT']);
 });
});
