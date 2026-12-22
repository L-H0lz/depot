const {test,expect,FIRESTORE,firestore,docPath,stored,local,addPosition,openPosition}=require('./helpers');
// Tage nach New Yorker Datum, relativ zu heute, damit die Tests an jedem Tag gelten
const ny=(n=0)=>new Date(Date.parse(new Date().toLocaleDateString('sv-SE',{timeZone:'America/New_York'}))+n*864e5).toISOString().slice(0,10);
const split=(old_rate,new_rate,ex_date=ny(-1),symbol='AAPL')=>({symbol,old_rate,new_rate,ex_date});
// Kurs 120 €, Vortag 118 €
const market=(splits,more={})=>({rate:.5,stocks:{AAPL:{name:'Apple Inc. Common Stock',price:240,prev:236}},splits,...more});
const AAPL={sym:'AAPL',name:'Apple Inc.',qty:10,buy:1000},DONE={...AAPL,qty:100,buy:100,sd:ny()};
const box=page=>page.locator('#splitbox'),yes=page=>box(page).getByRole('button',{name:'Umrechnen',exact:true}),no=page=>box(page).getByRole('button',{name:'Ist schon umgerechnet'});
const first=async page=>(await local(page,'pos'))[0];

test('Split wird erst nach Bestätigung und nur einmal umgerechnet',async({device})=>{
 const page=await device({storage:{pos:[{...AAPL,target:2000}]},market:market([split(1,10)])});
 await expect(box(page)).toContainText('10:1');
 await expect(page.locator('#list')).toContainText('Split bestätigen');
 expect((await first(page)).qty).toBe(10);
 expect(await local(page,'hist')).toBeNull();
 await yes(page).click();
 for(let i=0;i<2;i++){
  await expect(page.locator('#total')).toHaveText('12.000,00 €');
  await expect(page.locator('#pl')).toContainText('(20 %)');
  await expect(box(page)).toBeHidden();
  expect(await first(page)).toMatchObject({qty:100,buy:100,target:200,sd:ny()});
  await page.reload();
 }
});

test('Schon umgerechneter Bestand bleibt unverändert',async({device})=>{
 const page=await device({storage:{pos:[{...AAPL,qty:100,buy:100,pct:30}]},market:market([split(1,10)])});
 await no(page).click();
 await expect(page.locator('#total')).toHaveText('12.000,00 €');
 expect(await first(page)).toMatchObject({qty:100,buy:100,pct:30,sd:ny()});
});

test('Umgekehrter Split mit Bruchstück',async({device})=>{
 const page=await device({storage:{pos:[{...AAPL,qty:15,buy:2,target:4}]},market:market([split(10,1)])});
 await expect(box(page)).toContainText('1:10');
 await expect(box(page)).toContainText('Bruchstücke');
 await yes(page).click();
 expect(await first(page)).toMatchObject({qty:1.5,buy:20,target:40});
});

test('Zwei Splits werden der Reihe nach bestätigt',async({device})=>{
 const page=await device({storage:{pos:[{...AAPL,sd:ny(-20)}]},market:market([split(1,2),split(1,5,ny(-10))])});
 await expect(box(page)).toContainText('5:1');
 await yes(page).click();
 await expect(box(page)).toContainText('2:1');
 await yes(page).click();
 expect((await first(page)).qty).toBe(100);
});

test('Künftiger Split und Kauf nach dem Split lösen keine Frage aus',async({device})=>{
 const page=await device({market:market([split(1,10),split(1,3,ny(2))])});
 await addPosition(page,'AAPL','5','110');
 await expect(page.locator('#total')).toHaveText('600,00 €');
 await expect(box(page)).toBeHidden();
 expect((await first(page)).sd).toBe(ny());
});

test('Kurse von vor dem Ex-Tag werden auf die neuen Aktien umgerechnet',async({device})=>{
 const m=market([split(1,10,ny())]),before=ny(-1)+'T17:00:00Z';
 Object.assign(m.stocks.AAPL,{price:2400,at:before,prev:2360,prevAt:before});
 const page=await device({storage:{pos:[{...AAPL,sd:ny(-3)}]},market:m});
 await yes(page).click();
 await expect(page.locator('#total')).toHaveText('12.000,00 €');
});

test('Offline zählt ein gespeicherter Kurs von vor dem Split für die neuen Aktien',async({device})=>{
 const at=Date.parse(ny(-2)+'T17:00:00Z'),page=await device({storage:{rate:.5,pos:[DONE]},market:market([split(1,10)])});
 await expect(page.locator('#total')).toHaveText('12.000,00 €');
 page.net.offline=true;
 // Beim Verlassen speichert die App ihre Kurse, deshalb wird der alte Stand erst danach eingesetzt
 await page.addInitScript(o=>localStorage.setItem('prices',o),JSON.stringify({AAPL:[2400,2360,at,ny(-2)]}));
 await page.reload();
 await expect(page.locator('#total')).toHaveText('12.000,00 €');
});

test('Lehnt Alpaca die Abfrage ab, läuft die App weiter und sagt es in den Einstellungen',async({device})=>{
 const page=await device({storage:{pos:[{...AAPL,buy:100}]},market:market([],{splitStatus:403})});
 await expect(page.locator('#total')).toHaveText('1.200,00 €');
 await page.locator('#setbtn').click();
 await expect(page.locator('#splitstate')).toContainText('keine Splits');
});

async function sell(page,qty,price,date){
 await openPosition(page,'AAPL');
 await page.getByRole('button',{name:'Verkauf erfassen'}).click();
 await page.locator('#sform [name=qty]').fill(qty);
 await page.locator('#sform [name=price]').fill(price);
 if(date)await page.locator('#sform [name=date]').fill(date);
 await page.locator('#sform button').click();
}

test('Verkauf klärt zuerst den offenen Split, Abbrechen ändert nichts',async({device})=>{
 const page=await device({storage:{pos:[AAPL]},market:market([split(1,10)])});
 await expect(box(page)).toBeVisible();
 await sell(page,'20','120');
 await page.locator('#askc').click();
 expect((await first(page)).qty).toBe(10);
 await page.locator('#sform button').click();
 await page.locator('#aska').click();
 await expect(page.locator('#sform')).toBeHidden();
 expect((await first(page)).qty).toBe(80);
 expect((await local(page,'sales'))[0]).toMatchObject({qty:20,price:120,buy:100});
});

test('Nachgetragener Verkauf von vor dem Split wird umgerechnet',async({device})=>{
 const page=await device({storage:{pos:[DONE]},market:market([split(1,10)])});
 await expect(page.locator('#total')).toHaveText('12.000,00 €');
 await sell(page,'3','1100',ny(-5));
 await page.locator('#aska').click();
 await expect(page.locator('#sform')).toBeHidden();
 expect((await first(page)).qty).toBe(70);
 expect((await local(page,'sales'))[0]).toMatchObject({qty:30,price:110,buy:100});
});

test('Dividenden und Gebühren sind Gesamtbeträge und bleiben beim Split gleich',async({device})=>{
 const sale={id:Date.now()-10*864e5,d:ny(-10),sym:'AAPL',name:'Apple Inc.',qty:4,price:1100,buy:1000,more:[25]},div={id:7,d:ny(-8),sym:'AAPL',name:'Apple Inc.',amount:30};
 const page=await device({storage:{pos:[AAPL],sales:[sale],divs:[div]},market:market([split(1,10)])});
 await expect(box(page)).toBeVisible();
 await expect(page.locator('#rz')).toContainText('+375,00 €');
 // Vor der Bestätigung ist der Depotwert unvollständig, also auch kein Gesamtgewinn
 await expect(page.locator('#rz')).not.toContainText('Gesamtgewinn');
 await yes(page).click();
 // Kursgewinn 2.000 €, realisiert 375 €, Dividende 30 €
 await expect(page.locator('#rz')).toContainText('+2.405,00 €');
 expect(await local(page,'sales')).toEqual([sale]);
 expect(await local(page,'divs')).toEqual([div]);
 // Nachgetragener Verkauf von vor dem Split: Stücke und Kurs werden umgerechnet, die Gebühr nicht
 await openPosition(page,'AAPL');
 await page.getByRole('button',{name:'Verkauf erfassen'}).click();
 for(const [n,v] of [['qty','3'],['price','1100'],['fee','10'],['date',ny(-5)]])await page.locator(`#sform [name=${n}]`).fill(v);
 await page.locator('#sform button').click();
 await page.locator('#aska').click();
 await expect(page.locator('#sform')).toBeHidden();
 expect((await local(page,'sales'))[1]).toMatchObject({qty:30,price:110,buy:100,more:[10]});
});

for(const [name,pos,qty] of [['zum Bestand',[DONE],140],['nach Komplettverkauf',[],40]]){
 test('Zurückgebuchter alter Verkauf wird umgerechnet, '+name,async({device})=>{
  const sale={id:Date.now()-10*864e5,d:ny(-10),sym:'AAPL',name:'Apple Inc.',qty:4,price:1100,buy:1000};
  const page=await device({storage:{pos,sales:[sale]},market:market([split(1,10)])});
  await expect(page.locator('#rz')).toContainText('+400,00 €');
  await page.locator('#salebox summary').click();
  await page.locator('#slist .del').click();
  await expect(page.locator('#askx')).toContainText('40 Stück');
  await page.locator('#aska').click();
  await expect(page.locator('#salebox')).toBeHidden();
  expect(await first(page)).toMatchObject({qty,buy:100});
  await expect(box(page)).toBeHidden();
 });
}

test('Zwei Tabs: im einen bestätigt, im anderen erledigt',async({device})=>{
 const page=await device({storage:{pos:[AAPL]},market:market([split(1,10)])}),tab=await page.context().newPage();
 await tab.goto('/index.html');
 await expect(box(tab)).toBeVisible();
 await yes(page).click();
 await expect(box(tab)).toBeHidden();
 await expect(tab.locator('#total')).toHaveText('12.000,00 €');
});

test.describe('Konto',()=>{
 test.beforeAll(()=>{if(!FIRESTORE)throw Error('Firestore-Emulator läuft nicht: bitte mit „npm test“ starten')});
 const synced=page=>expect(page.locator('#acctstate')).toContainText('Abgeglichen um');
 async function login(page,button){
  await page.locator('#setbtn').click();
  await page.locator('#login [name=email]').fill('split@example.com');
  await page.locator('#login [name=pw]').fill('geheim-123');
  await page.getByRole('button',{name:button,exact:true}).click();
  await synced(page);
 }
 // Gemeinsamer Stand 10 Stück zu 1.000 €. a ist ohne Verbindung, während b etwas ändert.
 async function pair(device,storage={pos:[AAPL]}){
  const m=()=>market([split(1,10)]),a=await device({storage,market:m()});
  await login(a,'Neues Konto anlegen');
  const {uid}=await local(a,'acct'),b=await device({market:m()});
  await login(b,'Anmelden');
  await expect(box(b)).toBeVisible();
  a.net.offline=true;
  return{a,b,uid};
 }
 const online=async p=>{p.net.offline=false;await p.locator('#syncnow').click()};
 const uploaded=p=>expect.poll(async()=>(await local(p,'sync')).dirty).toBe(false);
 // Ein Kauf von 5 alten Aktien zu 1.300 €, bevor dieses Gerät vom Split wusste
 const oldBuy=page=>page.evaluate(()=>{const p=pos[0];p.buy=(p.qty*p.buy+5*1300)/(p.qty+5);p.qty+=5;savePos();render()});

 test('Kauf auf dem einen, Umrechnung auf dem anderen Gerät: beides gilt',async({device})=>{
  const {a,b,uid}=await pair(device);
  await oldBuy(a);
  await yes(b).click();await uploaded(b);
  await online(a);
  await expect.poll(async()=>(await first(a)).qty).toBe(150);
  await expect(a.locator('#ask')).toBeHidden();
  await expect.poll(async()=>(await stored(uid))[0].qty).toBe(150);
  const x=await first(a);
  expect(x.buy).toBeCloseTo(110);expect(x.sd).toBe(ny());
 });

 test('Kauf auf beiden Geräten, nur eines hat umgerechnet: beide Änderungen verrechnen richtig',async({device})=>{
  const {a,b}=await pair(device);
  await oldBuy(a);
  await yes(b).click();
  await b.evaluate(()=>{const p=pos[0];p.qty+=20;savePos();render()});await uploaded(b);
  await online(a);
  await a.getByRole('button',{name:/^Beide Änderungen: 170 Stück/}).click();
  await expect.poll(async()=>(await first(a)).qty).toBe(170);
  expect((await first(a)).sd).toBe(ny());
 });

 test('Kursziel auf dem anderen Gerät wird mit umgerechnet',async({device})=>{
  const {a,b,uid}=await pair(device);
  await a.evaluate(()=>{pos[0].target=2000;savePos();render()});
  await yes(b).click();await uploaded(b);
  await online(a);
  await expect.poll(async()=>(await stored(uid))[0].target).toBe(200);
  expect(await first(a)).toMatchObject({qty:100,buy:100,target:200});
 });

 test('Umgerechnet gegen schon enthalten: der Nutzer entscheidet',async({device})=>{
  const {a,b,uid}=await pair(device);
  await no(a).click();
  await yes(b).click();await uploaded(b);
  await online(a);
  await expect(a.locator('#askt')).toContainText('Welcher Stand gilt?');
  await expect(a.locator('#askc')).toBeHidden();
  await a.locator('#aska').click();
  await expect.poll(async()=>(await first(a)).qty).toBe(100);
  await expect.poll(async()=>(await stored(uid))[0].qty).toBe(100);
 });

 test('Älterer Stand bewusst gewählt: der Split wird danach erneut angeboten',async({device})=>{
  const {a,b}=await pair(device);
  await oldBuy(a);
  await yes(b).click();
  await b.evaluate(()=>{const p=pos[0];p.qty+=20;savePos();render()});await uploaded(b);
  await online(a);
  await a.getByRole('button',{name:'Stand von diesem Gerät'}).click();
  await expect(box(a)).toContainText('150 Stück');
  await yes(a).click();
  expect((await first(a)).qty).toBe(150);
 });

 test('Ältere App-Version lässt den Split-Stand weg: er wird ergänzt, nicht noch einmal gefragt',async({device})=>{
  const a=await device({storage:{pos:[AAPL]},market:market([split(1,10)])});
  await login(a,'Neues Konto anlegen');
  const {uid}=await local(a,'acct');
  await yes(a).click();
  await expect.poll(async()=>(await stored(uid))[0].sd).toBe(ny());
  await uploaded(a);
  await firestore('admin','PATCH',docPath(uid),{body:{fields:{pos:{stringValue:JSON.stringify([{sym:'AAPL',name:'Apple Inc.',qty:110,buy:100},{sales:[]}])}}}});
  await a.locator('#syncnow').click();
  await expect.poll(async()=>(await first(a)).qty).toBe(110);
  await expect(box(a)).toBeHidden();
  await expect.poll(async()=>(await stored(uid))[0].sd).toBe(ny());
 });

 for(const both of [false,true])test(both?'Zwei Geräte bestätigen gleichzeitig: trotzdem nur eine Umrechnung':'Ein Gerät bestätigt, das andere fragt nicht mehr',async({device})=>{
  const m=()=>market([split(1,10)]);
  const a=await device({storage:{pos:[AAPL]},market:m()});
  await login(a,'Neues Konto anlegen');
  const {uid}=await local(a,'acct'),b=await device({market:m()});
  await login(b,'Anmelden');
  await expect(box(b)).toBeVisible();
  await expect(box(a)).toBeVisible();
  if(both)await Promise.all([yes(a).click(),yes(b).click()]);else await yes(a).click();
  await expect.poll(async()=>(await stored(uid))[0].qty).toBe(100);
  for(const page of [b,a]){
   await page.locator('#syncnow').click();
   await expect.poll(async()=>(await first(page)).qty).toBe(100);
   await expect(box(page)).toBeHidden();
   await expect(page.locator('#ask')).toBeHidden();
  }
  expect((await stored(uid))[0]).toMatchObject({qty:100,buy:100,sd:ny()});
 });
});
