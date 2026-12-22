const {readFileSync}=require('fs');
const {test,expect,FIRESTORE,stored,local}=require('./helpers');
const AAPL={sym:'AAPL',name:'Apple Inc.',qty:10,buy:80,target:200,sd:'2026-11-11',sf:2},BRK={sym:'BRK.B',name:'Berkshire',qty:1.25,buy:300,pct:30};
const SALE={id:1700000000000,d:'2026-01-05',sym:'TSLA',name:'Tesla, Inc.',qty:2,price:250,buy:200,more:[4.9]},DIV={id:1700000000001,d:'2026-02-03',sym:'AAPL',name:'Apple Inc.',amount:12.34};
const DAY=864e5,T=Math.floor(Date.now()/6e5)*6e5;
const STORE={pos:[AAPL,BRK],sales:[SALE],divs:[DIV],watch:[{sym:'MSFT',name:'Microsoft Corporation'}],hist:[{t:T-2*DAY,v:1000,c:900},{t:T-DAY,v:1100.55,c:900}]};
const KEYS_STORED=['pos','sales','divs','watch','hist','sync','syncx','gapsok','keys'];

const settings=async p=>{if(await p.locator('#settingsview').isHidden())await p.locator('#setbtn').click()};
async function download(page,button){
 const [d]=await Promise.all([page.waitForEvent('download'),button.click()]);
 return{name:d.suggestedFilename(),text:readFileSync(await d.path(),'utf8')};
}
const saveFile=async page=>{await settings(page);return download(page,page.locator('#bksave'))};
const pickFile=(page,text)=>page.locator('#bkfile').setInputFiles({name:'sicherung.json',mimeType:'application/json',buffer:Buffer.from(typeof text==='string'?text:JSON.stringify(text))});
const answer=(page,text)=>page.locator('#ask').getByRole('button',{name:text,exact:true}).click();
const msg=page=>page.locator('#bkmsg');
// Gespeicherter und angezeigter Stand
const state=page=>page.evaluate(k=>JSON.stringify([k.map(x=>localStorage.getItem(x)),pos,sales,divs,watch,hist]),KEYS_STORED);
async function restore(page,text){
 await settings(page);
 await pickFile(page,text);
 await answer(page,'Ersetzen');
 await expect(msg(page)).toContainText('Wiederhergestellt');
}

test('Sicherung enthält alle Daten, aber keine Zugangsdaten',async({device})=>{
 const page=await device({storage:STORE});
 // Erst nach dem Start setzen: Die App würde sonst Logos aus dem Internet laden
 await page.evaluate(()=>localStorage.setItem('logokey','"pk_geheim"'));
 const {name,text}=await saveFile(page),{app,format,data}=JSON.parse(text);
 expect(name).toMatch(/^depot-sicherung-\d{4}-\d\d-\d\d\.json$/);
 expect(app).toBe('depot');expect(format).toBe(1);
 expect(data.pos).toEqual([AAPL,BRK]);
 expect(data.sales).toEqual([[SALE.id,SALE.d,'TSLA','Tesla, Inc.',2,250,200,4.9]]);
 expect(data.divs).toEqual([[DIV.id,DIV.d,'AAPL','Apple Inc.',12.34]]);
 expect(data.watch).toEqual(STORE.watch);
 expect(data.hist.length).toBeGreaterThanOrEqual(2);
 expect(text).not.toMatch(/TEST-KEY|TEST-SECRET|pk_geheim/);
});

test('Sicherung auf einem leeren Gerät wiederherstellen; Abbrechen ändert nichts',async({device})=>{
 const a=await device({keys:null,storage:STORE}),{text}=await saveFile(a);
 const b=await device({keys:null});
 await settings(b);
 const before=await state(b);
 await pickFile(b,text);
 await expect(b.locator('#askx')).toContainText('2 Positionen (AAPL, BRK.B), 1 Verkauf, 1 Dividende');
 await answer(b,'Abbrechen');
 await expect(msg(b)).toContainText('Abgebrochen');
 expect(await state(b)).toBe(before);

 await restore(b,text);
 for(const k in STORE)expect(await local(b,k)).toEqual(STORE[k]);
 await b.reload();
 expect(JSON.parse((await saveFile(b)).text).data).toEqual(JSON.parse(text).data);
});

test('Gelöschte Position kommt zurück, der Alpaca-Zugang bleibt',async({device})=>{
 const page=await device({storage:STORE}),{text}=await saveFile(page);
 await page.locator('#homebtn').click();
 await page.locator('#list .row',{hasText:'AAPL'}).locator('.del').click();
 await expect(page.locator('#list')).not.toContainText('AAPL');
 await restore(page,text);
 await page.locator('#homebtn').click();
 await expect(page.locator('#list')).toContainText('AAPL');
 expect((await local(page,'keys')).key).toBe('TEST-KEY');
});

test('Ungültige Dateien ändern nichts',async({device})=>{
 const page=await device({keys:null,storage:STORE}),{text}=await saveFile(page);
 const edit=f=>{const j=JSON.parse(text);f(j.data,j);return j};
 const bad={
  'leere Datei':'','kein JSON':'hallo','null':'null','Liste':'[]','abgeschnitten':text.slice(0,-20),'fremde Datei':{a:1},
  'andere App':edit((d,j)=>{j.app='x'}),'Format 0':edit((d,j)=>{j.format=0}),'neueres Format':edit((d,j)=>{j.format=999}),
  'unbekannte Daten':edit(d=>{d.neu=[]}),'unbekanntes Feld':edit(d=>{d.pos[0].neu=1}),
  'Verlauf fehlt':edit(d=>{delete d.hist}),'Positionen keine Liste':edit(d=>{d.pos={}}),
  'negative Stückzahl':edit(d=>{d.pos[0].qty=-1}),'Stückzahl als Text':edit(d=>{d.pos[0].qty='10'}),'doppelte Position':edit(d=>{d.pos.push(d.pos[0])}),
  'falsches Kürzel':edit(d=>{d.pos[0].sym='<b>'}),'negatives Ziel':edit(d=>{d.pos[0].target=-3}),'Name als Zahl':edit(d=>{d.watch[0].name=5}),
  'falsches Verkaufsdatum':edit(d=>{d.sales[0][1]='2026-99-01'}),'Verkauf unvollständig':edit(d=>{d.sales[0].length=4}),
  'Dividenden fehlen':edit(d=>{delete d.divs}),'negative Dividende':edit(d=>{d.divs[0][4]=-1}),
  'Verlaufswert als Text':edit(d=>{d.hist[0][1]='x'}),'Verlauf in der Zukunft':edit(d=>{d.hist[0][0]=1e12}),'leerer Verlaufspunkt':edit(d=>{d.hist[0]=null})
 };
 const before=await state(page);
 for(const [what,file] of Object.entries(bad))await test.step(what,async()=>{
  await page.evaluate(()=>{document.getElementById('bkmsg').textContent=''});
  await pickFile(page,file);
  await expect(msg(page)).toContainText('Es wurde nichts geändert.');
  await expect(page.locator('#ask')).toBeHidden();
  expect(await state(page)).toBe(before);
 });
});

test('Voller Speicher beim Wiederherstellen: alles bleibt wie vorher',async({device})=>{
 const page=await device({keys:null,storage:STORE}),{text}=await saveFile(page),j=JSON.parse(text);
 j.data.pos=[];j.data.watch=[];
 const before=await state(page);
 await page.evaluate(()=>{
  const set=Storage.prototype.setItem;let once=2; // auch der zweite Versuch nach dem Löschen der Suchliste scheitert
  Storage.prototype.setItem=function(k,v){if(k==='watch'&&once-->0){throw new DOMException('voll','QuotaExceededError')}return set.call(this,k,v)};
 });
 await pickFile(page,j);
 await answer(page,'Ersetzen');
 await expect(msg(page)).toContainText('Speicher des Browsers ist voll');
 expect(await state(page)).toBe(before);
});

test('Vor dem Ersetzen lässt sich der jetzige Stand sichern',async({device})=>{
 const page=await device({keys:null,storage:STORE}),{text}=await saveFile(page),j=JSON.parse(text);
 j.data.pos=[AAPL];
 await pickFile(page,j);
 const now=await download(page,page.locator('#askb'));
 expect(JSON.parse(now.text).data.pos).toEqual([AAPL,BRK]);
 await answer(page,'Ersetzen');
 await expect(msg(page)).toContainText('Wiederhergestellt');
 expect(await local(page,'pos')).toEqual([AAPL]);
});

test('Zwei Rückfragen erscheinen nacheinander',async({device})=>{
 const page=await device({keys:null});
 await page.evaluate(()=>{window.picked=[];ask('Erste','','A','B').then(x=>picked.push('1'+x));ask('Zweite','','A','B').then(x=>picked.push('2'+x))});
 await expect(page.locator('#askt')).toHaveText('Erste');
 await answer(page,'A');
 await expect(page.locator('#askt')).toHaveText('Zweite');
 await answer(page,'B');
 await expect.poll(()=>page.evaluate(()=>picked)).toEqual(['1a','2b']);
});

test('Mit Konto ersetzt die Sicherung auch den Stand im Konto',async({device})=>{
 test.skip(!FIRESTORE,'Firestore-Emulator läuft nicht: bitte mit „npm test“ starten');
 const {text}=await saveFile(await device({keys:null,storage:STORE})),{data}=JSON.parse(text);
 const page=await device({keys:null,storage:{pos:[{sym:'MSFT',name:'Microsoft Corporation',qty:3,buy:100}],watch:[{sym:'TSLA',name:'Tesla, Inc.'}],hist:[{t:T-3*DAY,v:5,c:5}]}});
 await settings(page);
 await page.locator('#login [name=email]').fill('sicherung@example.com');
 await page.locator('#login [name=pw]').fill('geheim-123');
 await page.locator('#signup').click();
 await expect(page.locator('#acctstate')).toContainText('Abgeglichen um');
 const {uid}=await local(page,'acct');
 await expect.poll(()=>stored(uid,'hist')).toHaveLength(1);

 await restore(page,text);
 await expect.poll(()=>stored(uid)).toEqual([...data.pos,{sales:data.sales,div:data.divs}]);
 await expect.poll(()=>stored(uid,'watch')).toEqual(data.watch);
 await expect.poll(()=>stored(uid,'hist')).toEqual(data.hist);
 // Ein weiterer Abgleich holt den alten Stand nicht zurück
 await page.evaluate(()=>sync(true));
 expect(await local(page,'watch')).toEqual(STORE.watch);
 expect(await stored(uid,'hist')).toEqual(data.hist);
});

test('Wiederherstellen in einem Tab erscheint im anderen und wird dort nicht überschrieben',async({device})=>{
 const a=await device({keys:null,storage:STORE}),{text}=await saveFile(a),j=JSON.parse(text);
 j.data.pos=[AAPL];j.data.watch=[];
 const b=await a.context().newPage();
 await b.goto('/index.html');
 await restore(a,j);
 await expect(b.locator('#list')).not.toContainText('Berkshire');
 await b.evaluate(()=>{refresh();savePos();saveWatch()});
 expect(await local(a,'pos')).toEqual([AAPL]);
 expect(await local(a,'watch')).toEqual([]);
});

test('Änderung eines anderen Geräts geht beim Wiederherstellen nicht still verloren',async({device})=>{
 test.skip(!FIRESTORE,'Firestore-Emulator läuft nicht: bitte mit „npm test“ starten');
 const login=async(p,create)=>{
  await settings(p);
  await p.locator('#login [name=email]').fill('zwei@example.com');
  await p.locator('#login [name=pw]').fill('geheim-123');
  await p.getByRole('button',{name:create?'Neues Konto anlegen':'Anmelden',exact:true}).click();
  await expect(p.locator('#acctstate')).toContainText('Abgeglichen um');
 };
 const MSFT={sym:'MSFT',name:'Microsoft Corporation',qty:3,buy:100};
 const a=await device({keys:null,storage:{pos:[AAPL,BRK]}});
 await login(a,true);
 const {uid}=await local(a,'acct'),{text}=await saveFile(a);
 const b=await device({keys:null});
 await login(b);
 // a löscht BRK.B, danach legt b eine neue Aktie an, die a noch nicht kennt
 await a.evaluate(async()=>{pos=pos.filter(p=>p.sym!=='BRK.B');savePos();await sync()});
 await b.evaluate(async()=>{await sync()});
 await b.evaluate(async m=>{pos=[...pos,m];savePos();await sync()},MSFT);
 await restore(a,text);
 await expect.poll(async()=>(await stored(uid)).filter(p=>p.sym).map(p=>p.sym).sort()).toEqual(['AAPL','BRK.B','MSFT']);
});
