const {test,expect,FIRESTORE,stored,local,addPosition,appHtml}=require('./helpers');
const AAPL={sym:'AAPL',name:'Apple Inc.',qty:10,buy:80},MSFT={sym:'MSFT',name:'Microsoft Corporation',qty:2,buy:150};
const MAIL='test@example.com',PW='geheim-123';

test.beforeAll(()=>{if(!FIRESTORE)throw Error('Firestore-Emulator läuft nicht: bitte mit „npm test“ starten')});

const synced=page=>expect(page.locator('#acctstate')).toContainText('Abgeglichen um');
async function login(page,{create=false,pw=PW}={}){
 if(await page.locator('#settingsview').isHidden())await page.locator('#setbtn').click();
 await page.locator('#login [name=email]').fill(MAIL);
 await page.locator('#login [name=pw]').fill(pw);
 await page.getByRole('button',{name:create?'Neues Konto anlegen':'Anmelden',exact:true}).click();
}
async function register(page){
 await login(page,{create:true});
 await synced(page);
 return(await local(page,'acct')).uid;
}
const syncNow=async page=>{await page.locator('#syncnow').click();await synced(page)};
const symbols=a=>a.filter(p=>p.sym).map(p=>p.sym).sort();

test('Neues Konto übernimmt Positionen, Verkäufe und Watchlist; ein zweites Gerät lädt sie',async({device})=>{
 const sale={id:1,d:'2026-01-05',sym:'TSLA',name:'Tesla, Inc.',qty:1,price:120,buy:100};
 const a=await device({storage:{pos:[AAPL],sales:[sale],watch:[{sym:'MSFT',name:'Microsoft Corporation'}]}});
 const uid=await register(a);
 // So kommt es durch die echten Regeln aus firestore.rules im Emulator an
 expect(await stored(uid)).toEqual([AAPL,{sales:[[1,'2026-01-05','TSLA','Tesla, Inc.',1,120,100]],div:[]}]);
 expect(await stored(uid,'watch')).toEqual([{sym:'MSFT',name:'Microsoft Corporation'}]);

 const b=await device();
 await login(b);
 await synced(b);
 expect(await local(b,'pos')).toEqual([AAPL]);
 expect(await local(b,'sales')).toEqual([sale]);
 expect(await local(b,'watch')).toEqual([{sym:'MSFT',name:'Microsoft Corporation'}]);
});

test('Änderung auf einem Gerät erscheint auf dem anderen',async({device})=>{
 const a=await device({storage:{pos:[AAPL]}}),uid=await register(a);
 const b=await device();
 await login(b);await synced(b);
 await b.locator('#homebtn').click();
 await addPosition(b,'MSFT','2','150');
 await expect.poll(async()=>symbols(await stored(uid))).toEqual(['AAPL','MSFT']);
 await syncNow(a);
 await expect.poll(async()=>symbols(await local(a,'pos'))).toEqual(['AAPL','MSFT']);
});

test('Ohne Verbindung bleibt die Änderung auf dem Gerät und wird später hochgeladen',async({device})=>{
 const a=await device({storage:{pos:[AAPL]}}),uid=await register(a);
 a.net.offline=true;
 await a.locator('#homebtn').click();
 await addPosition(a,'MSFT','2','150');
 await expect(a.locator('#acctstate')).toContainText('Nicht abgeglichen');
 expect(symbols(await local(a,'pos'))).toEqual(['AAPL','MSFT']);
 expect(symbols(await stored(uid))).toEqual(['AAPL']);
 a.net.offline=false;
 await a.locator('#setbtn').click();
 await syncNow(a);
 await expect.poll(async()=>symbols(await stored(uid))).toEqual(['AAPL','MSFT']);
});

test('Beim ersten Anmelden kommen verschiedene Aktien zusammen',async({device})=>{
 const a=await device({storage:{pos:[AAPL]}}),uid=await register(a);
 // Ohne Kurszugang misst b keinen eigenen Verlauf. Sonst käme je nach Uhrzeit die Frage nach dem Depotverlauf dazu
 const b=await device({keys:null,storage:{pos:[MSFT]}});
 await login(b);await synced(b);
 expect(symbols(await stored(uid))).toEqual(['AAPL','MSFT']);
 expect(symbols(await local(b,'pos'))).toEqual(['AAPL','MSFT']);
});

test('Beim ersten Anmelden mit anderem Bestand derselben Aktie wird gefragt, nichts still überschrieben',async({device})=>{
 const a=await device({storage:{pos:[AAPL]}}),uid=await register(a);
 // Ohne Kurszugang misst b keinen eigenen Verlauf. Sonst käme je nach Uhrzeit die Frage nach dem Depotverlauf dazu
 const b=await device({keys:null,storage:{pos:[{...AAPL,qty:7}]}});
 await login(b);
 await expect(b.locator('#askt')).toHaveText('Apple Inc.: Welcher Stand gilt?');
 expect((await stored(uid))[0].qty).toBe(10);
 expect((await local(b,'pos'))[0].qty).toBe(7);
 await b.getByRole('button',{name:'Stand aus dem Konto'}).click();
 await synced(b);
 expect(await local(b,'pos')).toEqual([AAPL]);
});

// Älterer Verlaufspunkt im Konto; das zweite Gerät misst danach selbst und hat damit einen Punkt, den das Konto nicht kennt
const T=Math.floor(Date.now()/6e5)*6e5-36e5,measured=page=>expect.poll(async()=>(await local(page,'hist')||[]).length).toBe(1);
test('Ein neues Gerät mit demselben Bestand fragt nicht nach dem Depotverlauf und behält den aus dem Konto',async({device})=>{
 const uid=await register(await device({keys:null,storage:{pos:[AAPL],hist:[{t:T,v:1000,c:AAPL.qty*AAPL.buy}]}}));
 const b=await device({storage:{pos:[AAPL]}});
 await measured(b);
 await login(b);await synced(b);
 await expect(b.locator('#ask')).toBeHidden();
 expect((await local(b,'hist')).map(p=>p.t)).toContain(T);
 const saved=await stored(uid,'hist');
 expect(saved).toHaveLength(2);
 expect(saved[0]).toEqual([T/1e3,1000,AAPL.qty*AAPL.buy]);
});

test('Ein Depotverlauf aus einem anderen Bestand wird nicht ungefragt vermischt',async({device})=>{
 const uid=await register(await device({keys:null,storage:{pos:[AAPL],hist:[{t:T,v:1000,c:AAPL.qty*AAPL.buy}]}}));
 const b=await device({storage:{pos:[MSFT]}});
 await measured(b);
 await login(b);
 await expect(b.locator('#askt')).toHaveText('Welcher Depotverlauf gilt?');
 expect(await stored(uid,'hist')).toHaveLength(1);
 await b.getByRole('button',{name:'Verlauf aus dem Konto'}).click();
 await synced(b);
 expect((await local(b,'hist')).map(p=>p.t)).toContain(T);
});

test('Gleichzeitige Änderungen auf zwei Geräten werden zusammengeführt',async({device})=>{
 const a=await device({storage:{pos:[AAPL]}}),uid=await register(a);
 const b=await device();
 await login(b);await synced(b);
 // a kennt den neuen Stand von b nicht, wenn es seine eigene Änderung hochlädt
 a.net.offline=true;
 await a.locator('#homebtn').click();
 await addPosition(a,'TSLA','1','100');
 await expect(a.locator('#acctstate')).toContainText('Nicht abgeglichen');
 await b.locator('#homebtn').click();
 await addPosition(b,'MSFT','2','150');
 await expect.poll(async()=>symbols(await stored(uid))).toEqual(['AAPL','MSFT']);
 a.net.offline=false;
 await a.locator('#setbtn').click();
 await a.locator('#syncnow').click();
 await synced(a);
 await expect.poll(async()=>symbols(await stored(uid))).toEqual(['AAPL','MSFT','TSLA']);
 expect(symbols(await local(a,'pos'))).toEqual(['AAPL','MSFT','TSLA']);
});

test('Falsches Passwort wird gemeldet',async({device})=>{
 const a=await device();
 await register(a);
 const b=await device();
 await login(b,{pw:'falsch-123'});
 await expect(b.locator('#acctmsg')).toHaveText('E-Mail oder Passwort stimmt nicht.');
 expect(await local(b,'acct')).toBeNull();
});

test('Konto löschen entfernt die Daten im Konto, nicht auf dem Gerät',async({device})=>{
 const a=await device({storage:{pos:[AAPL]}}),uid=await register(a);
 await a.locator('#delopen').click();
 await a.locator('#delform [name=pw]').fill(PW);
 await a.getByRole('button',{name:'Konto endgültig löschen'}).click();
 await expect(a.locator('#acctmsg')).toContainText('Konto gelöscht');
 expect(await stored(uid)).toBeNull();
 expect(await stored(uid,'watch')).toBeNull();
 expect(symbols(await local(a,'pos'))).toEqual(['AAPL']);
});

const leave=async(page,answer)=>{await page.locator('#logout').click();await page.locator('#ask').getByRole('button',{name:answer,exact:true}).click()};
const REMOVE='Abmelden und Daten entfernen';
const stock=page=>page.evaluate(()=>new Promise(ok=>{const r=indexedDB.open('kurse',1);r.onupgradeneeded=()=>r.result.createObjectStore('tage',{keyPath:'sym'});r.onsuccess=()=>{const q=r.result.transaction('tage').objectStore('tage').getAll();q.onsuccess=()=>{r.result.close();ok(q.result.map(x=>x.sym))}}}));

test('Abmelden und Daten entfernen leert das Gerät, im Konto bleibt alles',async({device})=>{
 const a=await device({storage:{pos:[AAPL],watch:[{sym:'TSLA',name:'Tesla, Inc.'}],hist:[{t:Date.now()-2*864e5,v:1000,c:800}],logokey:'pk_test',farbe:'hell'}}),uid=await register(a);
 await a.evaluate(async()=>{const db=await openDaily();await new Promise(ok=>{const t=db.transaction('tage','readwrite');t.objectStore('tage').put({sym:'AAPL',day:nyToday(),total:[],price:[]});t.oncomplete=ok});db.close()});
 // Eine Änderung kurz vorher muss noch ins Konto
 await a.evaluate(()=>{pos[0].qty=11;savePos()});
 await Promise.all([a.waitForEvent('load'),leave(a,REMOVE)]);
 await a.waitForFunction(()=>window.depotReady);
 await expect(a.locator('#list')).toContainText('Noch keine Positionen');
 expect(await a.evaluate(()=>['acct','keys','logokey','pos','watch','hist','sync','syncx','prices','spark','views'].filter(k=>![null,'null','{}','[]'].includes(localStorage.getItem(k))))).toEqual([]);
 expect(await a.evaluate(()=>Object.values(localStorage).join())).not.toMatch(/AAPL|TSLA|TEST-|pk_test|example/);
 expect(await local(a,'farbe')).toBe('hell');
 expect(await stock(a)).toEqual([]);
 expect((await stored(uid))[0]).toMatchObject({sym:'AAPL',qty:11});
 expect(symbols(await stored(uid,'watch'))).toEqual(['TSLA']);
 // Wieder anmelden holt alles zurück
 await login(a);await synced(a);
 expect((await local(a,'pos'))[0]).toMatchObject({sym:'AAPL',qty:11});
 expect(symbols(await local(a,'watch'))).toEqual(['TSLA']);
 expect((await local(a,'hist')).length).toBeGreaterThan(0);
});

test('Ein zweiter Tab leert sich mit und schreibt nichts zurück',async({device})=>{
 test.skip(!!process.env.ANDROID,'die App hat keine Tabs');
 const a=await device({storage:{pos:[AAPL]}}),uid=await register(a);
 const b=await a.context().newPage();
 await b.goto('/index.html');
 await expect(b.locator('#list')).toContainText('Apple');
 await Promise.all([b.waitForEvent('load'),leave(a,REMOVE)]);
 await expect(b.locator('#list')).toContainText('Noch keine Positionen');
 await expect(a.locator('#list')).toContainText('Noch keine Positionen');
 expect(await b.evaluate(()=>Object.values(localStorage).join())).not.toContain('AAPL');
 expect(symbols(await stored(uid))).toEqual(['AAPL']);
});

test('Ist nicht alles im Konto, wird nichts entfernt',async({device})=>{
 const a=await device({storage:{pos:[AAPL]}});
 await register(a);
 // Die Verbindung bricht ab, während die Frage offen ist
 await a.locator('#logout').click();
 await expect(a.locator('#ask')).toBeVisible();
 a.net.offline=true;
 await a.evaluate(()=>{pos[0].qty=12;savePos()});
 await a.locator('#ask').getByRole('button',{name:REMOVE}).click();
 await expect(a.locator('#acctmsg')).toContainText('Es wurde nichts entfernt');
 expect((await local(a,'pos'))[0].qty).toBe(12);
 expect((await local(a,'acct')).email).toBe(MAIL);
 // Ohne Verbindung wird das Entfernen gar nicht erst angeboten
 a.accept=false;
 await a.locator('#logout').click();
 await expect.poll(()=>a.dialogs.join()).toContain('Trotzdem abmelden?');
 await expect(a.locator('#ask')).toBeHidden();
});

test('Abbrechen beim Abmelden ändert nichts',async({device})=>{
 const a=await device({storage:{pos:[AAPL]}});
 await register(a);
 await leave(a,'Abbrechen');
 await expect(a.locator('#acct')).toBeVisible();
 expect((await local(a,'acct')).email).toBe(MAIL);
});

test('Jeder gespeicherte Eintrag steht in OWN_KEYS',()=>{
 const html=appHtml(),own=html.match(/const OWN_KEYS=\[(.*?)\]/)[1].match(/\w+/g);
 const used=[...html.matchAll(/\b(?:save|read)\('(\w+)'|localStorage\.setItem\('(\w+)'/g)].map(m=>m[1]||m[2]);
 expect(used.length).toBeGreaterThan(30);
 expect(used.filter(k=>!own.includes(k))).toEqual([]);
});
