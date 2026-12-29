// Doppeltes Tippen, ausbleibende Antworten, gelöschtes Konto auf einem zweiten Gerät, falsche Uhr und unbrauchbare Eingaben
const {test,expect,FIRESTORE,stored,local,openPosition,download}=require('./helpers');
const AAPL={sym:'AAPL',name:'Apple Inc.',qty:10,buy:80},MAIL='test@example.com',PW='geheim-123';
const settings=async p=>{if(await p.locator('#settingsview').isHidden())await p.locator('#setbtn').click()};
async function login(page,name){
 await settings(page);
 await page.locator('#login [name=email]').fill(MAIL);
 await page.locator('#login [name=pw]').fill(PW);
 await page.getByRole('button',{name,exact:true}).click();
 await expect(page.locator('#acctstate')).toContainText('Abgeglichen um');
}
const needEmulator=()=>{if(!FIRESTORE)throw Error('Firestore-Emulator läuft nicht: bitte mit „npm test“ starten')};
// Zweimal absenden, bevor die erste Antwort da ist
const twice=(page,id)=>page.evaluate(id=>{const f=document.getElementById(id);f.requestSubmit();f.requestSubmit()},id);

test('Doppeltes Tippen beim Speichern bucht einen Kauf nur einmal',async({device})=>{
 const page=await device({storage:{pos:[AAPL]}});
 await expect(page.locator('#total')).toHaveText('1.000,00 €');
 let free;const gate=new Promise(ok=>{free=ok});
 await page.route(u=>u.pathname.startsWith('/v2/assets/'),async r=>{await gate;await r.fallback()});
 await openPosition(page,'AAPL');
 await page.locator('#actPos').click();
 const f=page.locator('#qform');
 await f.locator('[name=qty]').fill('5');
 await f.locator('[name=buy]').fill('110');
 await twice(page,'qform');
 await expect(f.locator('button')).toHaveAttribute('aria-busy','true');
 free();
 await expect(f).toBeHidden();
 expect((await local(page,'pos')).map(p=>[p.sym,p.qty,p.buy])).toEqual([['AAPL',15,90]]);
 // Danach geht der nächste Kauf wieder
 await page.locator('#actPos').click();
 await f.locator('[name=qty]').fill('5');
 await f.locator('[name=buy]').fill('90');
 await f.locator('button').click();
 await expect(f).toBeHidden();
 expect((await local(page,'pos'))[0].qty).toBe(20);
});

test('Doppeltes Tippen erfasst einen Verkauf nur einmal',async({device})=>{
 const page=await device({storage:{pos:[AAPL]}});
 await expect(page.locator('#total')).toHaveText('1.000,00 €');
 let free;const gate=new Promise(ok=>{free=ok});
 await page.route(u=>u.pathname==='/v1/corporate-actions',async r=>{await gate;await r.fallback()});
 await openPosition(page,'AAPL');
 await page.locator('#actSell').click();
 const f=page.locator('#sform');
 await f.locator('[name=qty]').fill('2');
 await f.locator('[name=price]').fill('100');
 // Die Prüfung auf Splits ist wieder fällig, das Speichern wartet also auf das Netz
 await page.evaluate(()=>{splits.t=0});
 await twice(page,'sform');
 await expect(f.locator('button')).toHaveAttribute('aria-busy','true');
 free();
 await expect(f).toBeHidden();
 expect(await local(page,'sales')).toHaveLength(1);
 expect((await local(page,'pos'))[0].qty).toBe(8);
});

test('Bleibt eine Antwort des Kontos aus, geht der Abgleich nach der Zeitgrenze weiter',async({device})=>{
 needEmulator();
 const page=await device({storage:{pos:[AAPL]}});
 await login(page,'Neues Konto anlegen');
 // Zeitgrenzen im Test verkürzen; der erste Abruf bekommt nie eine Antwort
 await page.evaluate(()=>{const t=AbortSignal.timeout.bind(AbortSignal);AbortSignal.timeout=ms=>t(ms/30)});
 let hang=true;
 await page.route(u=>u.hostname==='firestore.googleapis.com',r=>hang?undefined:r.fallback());
 await page.locator('#syncnow').click();
 await expect(page.locator('#acctstate')).toContainText('Nicht abgeglichen: Keine Verbindung zum Konto-Dienst.');
 hang=false;
 await page.locator('#syncnow').click();
 await expect(page.locator('#acctstate')).toContainText('Abgeglichen um');
});

test('Fehler des Kontos mit Einzelheiten werden verständlich angezeigt',async({device})=>{
 needEmulator();
 const page=await device({storage:{pos:[AAPL]}});
 await login(page,'Neues Konto anlegen');
 await page.route(u=>u.hostname==='firestore.googleapis.com',r=>r.fulfill({status:400,headers:{'access-control-allow-origin':'*'},json:{error:{code:400,message:'Request rejected',status:'INVALID_ARGUMENT',details:[{'@type':'type.googleapis.com/google.rpc.ErrorInfo',reason:'API_KEY_INVALID'}]}}}));
 await page.locator('#syncnow').click();
 await expect(page.locator('#acctstate')).toContainText('Nicht abgeglichen: Der Firebase-Schlüssel stimmt nicht.');
});

test('Gelöschtes Konto: Ein zweites Gerät lädt die Daten nicht wieder hoch',async({device})=>{
 needEmulator();
 const a=await device({storage:{pos:[AAPL]}});
 await login(a,'Neues Konto anlegen');
 const {uid}=await local(a,'acct'),b=await device({keys:null});
 await login(b,'Anmelden');
 await a.locator('#delopen').click();
 await a.locator('#delform [name=pw]').fill(PW);
 await a.getByRole('button',{name:'Konto endgültig löschen'}).click();
 await expect(a.locator('#acctmsg')).toContainText('Konto gelöscht');
 // b hat noch einen gültigen Ausweis im Speicher
 await b.locator('#syncnow').click();
 await expect(b.locator('#acctmsg')).toContainText('Bitte neu anmelden');
 for(const sub of [undefined,'watch','hist'])expect(await stored(uid,sub)).toBeNull();
 expect((await local(b,'pos')).map(p=>p.sym)).toEqual(['AAPL']);
});

test('Ein Punkt aus der Zukunft hält den Depotverlauf nicht an und geht nicht verloren',async({device})=>{
 const far=Date.now()+30*864e5,old=Date.now()-3*864e5;
 const page=await device({storage:{pos:[AAPL],hist:[{t:old,v:900,c:800},{t:far,v:5,c:800}]}});
 await expect(page.locator('#total')).toHaveText('1.000,00 €');
 await expect.poll(async()=>(await local(page,'hist')).map(p=>p.v)).toEqual([900,1000,5]);
 expect(await page.evaluate(()=>hn)).toBe(2);
 // Die Sicherung bleibt damit wiederherstellbar
 await settings(page);
 const {text}=await download(page,page.locator('#bksave'));
 expect(JSON.parse(text).data.hist.map(x=>x[1])).toEqual([900,1000]);
});

test('Unbrauchbare Eingaben werden abgelehnt: zu große Zahlen und Schlüssel mit unsichtbaren Zeichen',async({device})=>{
 const page=await device({storage:{pos:[AAPL]}});
 await page.locator('#addbtn').click();
 const f=page.locator('#add');
 await f.locator('[name=sym]').fill('MSFT');
 await f.locator('[name=qty]').fill('9'.repeat(400));
 await f.locator('[name=buy]').fill('100');
 await f.getByRole('button',{name:'Position speichern'}).click();
 await expect.poll(()=>page.dialogs.length).toBe(1);
 expect(page.dialogs[0]).toContain('positive Zahlen');
 expect(await local(page,'pos')).toHaveLength(1);
 await page.locator('#cancel').click();
 await settings(page);
 await page.locator('#keys [name=key]').fill('ABC\u200bDEF');
 await page.locator('#keys [name=secret]').fill('geheim');
 await page.locator('#keys button').click();
 await expect.poll(()=>page.dialogs.length).toBe(2);
 expect(page.dialogs[1]).toContain('unsichtbare Zeichen');
 expect((await local(page,'keys')).key).toBe('TEST-KEY');
});

test('Eingeschleuste Ereignis-Attribute führt der Browser nicht aus',async({browser,browserName})=>{
 test.skip(browserName!=='chromium');
 // Ohne device(): Die Sperre meldet sich in der Konsole, und das ist hier gewollt
 const context=await browser.newContext({serviceWorkers:'block'}),page=await context.newPage();
 await context.route(u=>u.hostname!=='127.0.0.1',r=>r.abort());
 await page.goto('/index.html');
 const blocked=page.waitForEvent('console',m=>/script-src-attr/.test(m.text()));
 await page.evaluate(()=>{const d=document.createElement('div');d.innerHTML='<img src="data:," onerror="window.hacked=1">';document.body.append(d)});
 await blocked;
 expect(await page.evaluate(()=>window.hacked)).toBeUndefined();
 await context.close();
});
