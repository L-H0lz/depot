// Dividenden und Gebühren: Eingabe, Gewinn, Gewinnkurve und Abgleich
const {test,expect,FIRESTORE,firestore,stored,docPath,local,addPosition,openPosition}=require('./helpers');
const AAPL={sym:'AAPL',name:'Apple Inc.',qty:10,buy:80};
const DIV={id:5,d:'2026-01-10',sym:'AAPL',name:'Apple Inc.',amount:12.5};
const FEESALE={id:7,d:'2026-01-05',sym:'AAPL',name:'Apple Inc.',qty:2,price:100,buy:80,more:[5]};

async function dividend(page,amount,date){
 await page.getByRole('button',{name:'Dividende erfassen'}).click();
 await page.locator('#dform [name=amount]').fill(amount);
 if(date)await page.locator('#dform [name=date]').fill(date);
 await page.locator('#dform button').click();
}

test('Dividende zählt zum Gesamtgewinn und lässt sich löschen',async({device})=>{
 const page=await device({storage:{pos:[AAPL]}});
 await openPosition(page,'AAPL');
 await dividend(page,'12,50','2026-01-10');
 await expect(page.locator('#dform')).toBeHidden();
 expect((await local(page,'divs'))[0]).toMatchObject({sym:'AAPL',name:'Apple Inc.',d:'2026-01-10',amount:12.5});
 // 10 Stück: Wert 1000, Einstand 800
 await expect(page.locator('#posinfo')).toContainText('+212,50 €');
 await page.locator('#homebtn').click();
 await expect(page.locator('#rz')).toHaveText('Dividenden +12,50 €Gesamtgewinn +212,50 €');
 await page.locator('#eyebtn').click();
 await expect(page.locator('#rz')).not.toContainText('Gesamtgewinn');
 await expect(page.locator('#rz .bl')).toHaveCount(1);
 await page.locator('#eyebtn').click();
 await page.locator('#salebox summary').click();
 await page.locator('#slist .del').click();
 await expect(page.locator('#salebox')).toBeHidden();
 expect(await local(page,'divs')).toEqual([]);
 expect(await local(page,'pos')).toEqual([AAPL]);
});

test('Ungültige Dividende wird abgelehnt, mehrdeutige nachgefragt',async({device})=>{
 const page=await device({storage:{pos:[AAPL]}});
 await openPosition(page,'AAPL');
 await dividend(page,'abc');
 await expect.poll(()=>page.dialogs.join()).toContain('positive Zahl');
 await page.locator('#dform [name=amount]').fill('1.250');
 await page.locator('#dform button').click();
 await page.getByRole('button',{name:/^1250 /}).click();
 await expect(page.locator('#dform')).toBeHidden();
 expect((await local(page,'divs')).map(x=>x.amount)).toEqual([1250]);
});

test('Verkaufsgebühr mindert den realisierten Gewinn, Dividende geht auch nach Komplettverkauf',async({device})=>{
 const page=await device({storage:{pos:[AAPL]}});
 await openPosition(page,'AAPL');
 await page.getByRole('button',{name:'Verkauf erfassen'}).click();
 for(const [k,v] of [['qty','10'],['price','100'],['fee','-1']])await page.locator(`#sform [name=${k}]`).fill(v);
 await page.locator('#sform button').click();
 await expect.poll(()=>page.dialogs.join()).toContain('positive Zahlen');
 await page.locator('#sform [name=fee]').fill('9,90');
 await page.locator('#sform button').click();
 await expect(page.locator('#sform')).toBeHidden();
 expect((await local(page,'sales'))[0].more).toEqual([9.9]);
 await expect(page.locator('#posinfo')).toContainText('+190,10 €');
 await dividend(page,'10');
 await expect(page.locator('#posinfo')).toContainText('Dividenden+10,00 €');
 await page.locator('#homebtn').click();
 await expect(page.locator('#rz')).toContainText('Gesamtgewinn +200,10 €');
});

test('Kaufgebühr zählt zum Kaufkurs',async({device})=>{
 const page=await device();
 await page.locator('#addbtn').click();
 for(const [k,v] of [['sym','AAPL'],['qty','10'],['buy','80'],['fee','5']])await page.locator(`#add [name=${k}]`).fill(v);
 await page.getByRole('button',{name:'Position speichern'}).click();
 await expect(page.locator('#modal')).toBeHidden();
 expect((await local(page,'pos'))[0].buy).toBeCloseTo(80.5);
 await openPosition(page,'AAPL');
 await page.locator('#actPos').click();
 for(const [k,v] of [['qty','10'],['buy','90'],['fee','10']])await page.locator(`#qform [name=${k}]`).fill(v);
 await page.locator('#qform button').click();
 await expect(page.locator('#qform')).toBeHidden();
 expect((await local(page,'pos'))[0].buy).toBeCloseTo((805+910)/20);
});

test('Gewinnkurve enthält Dividende ab ihrem Tag und Gebühr ab dem Verkauf',async({device})=>{
 // Der Tag gilt nach deutscher Zeit wie in der App: Nach UTC wäre es zwischen 0 und 1 Uhr noch der Vortag
 const DAY=864e5,t=Math.floor(Date.now()/6e5)*6e5,day=n=>new Date(t-n*DAY).toLocaleDateString('sv-SE',{timeZone:'Europe/Berlin'});
 const hist=[5,3,1].map(n=>({t:t-n*DAY,v:1000,c:800}));
 const page=await device({storage:{pos:[AAPL],hist,divs:[{...DIV,d:day(4)}],sales:[{...FEESALE,id:t-2*DAY}]}});
 // Verkauf: 2 × (100 − 80) − 5 = 35
 expect(await page.evaluate(()=>profitPoints().slice(0,3).map(p=>p.g))).toEqual([200,212.5,247.5]);
});

test.describe('Abgleich',()=>{
 test.beforeAll(()=>{if(!FIRESTORE)throw Error('Firestore-Emulator läuft nicht: bitte mit „npm test“ starten')});
 const synced=page=>expect(page.locator('#acctstate')).toContainText('Abgeglichen um');
 async function login(page,create){
  await page.locator('#setbtn').click();
  await page.locator('#login [name=email]').fill('div@example.com');
  await page.locator('#login [name=pw]').fill('geheim-123');
  await page.getByRole('button',{name:create?'Neues Konto anlegen':'Anmelden',exact:true}).click();
  await synced(page);
  return(await local(page,'acct')).uid;
 }
 const sync=page=>page.evaluate(()=>sync(true));
 const divs=async p=>(await local(p,'divs')).map(x=>x.amount).sort((a,b)=>a-b);
 const add=(p,amount)=>p.evaluate(a=>addDiv('AAPL',a,'2026-02-01'),amount);

 test('Dividenden und Gebühren kommen auf dem zweiten Gerät an, Neues wird vereint, Gelöschtes bleibt weg',async({device})=>{
  const a=await device({storage:{pos:[AAPL],sales:[FEESALE],divs:[DIV]}}),uid=await login(a,true);
  expect((await stored(uid)).at(-1)).toEqual({sales:[[7,'2026-01-05','AAPL','Apple Inc.',2,100,80,5]],div:[[5,'2026-01-10','AAPL','Apple Inc.',12.5]]});
  const b=await device();
  await login(b);
  expect(await local(b,'divs')).toEqual([DIV]);
  expect(await local(b,'sales')).toEqual([FEESALE]);
  a.net.offline=true;
  await add(a,'3');
  await b.evaluate(()=>removeDiv(5));
  await add(b,'4');
  await expect.poll(async()=>(await stored(uid)).at(-1).div.map(x=>x[4])).toEqual([4]);
  a.net.offline=false;
  await sync(a);
  await expect.poll(()=>divs(a)).toEqual([3,4]);
  await expect(a.locator('#ask')).toBeHidden();
  await sync(b);
  await expect.poll(()=>divs(b)).toEqual([3,4]);
 });

 test('Schreibt eine ältere App-Version ohne Dividenden und Gebühren, bleiben beide erhalten',async({device})=>{
  const a=await device({storage:{pos:[AAPL],sales:[FEESALE],divs:[DIV]}}),uid=await login(a,true);
  const old=[{...AAPL,qty:11},{sales:[[7,'2026-01-05','AAPL','Apple Inc.',2,100,80]]}];
  await firestore('admin','PATCH',docPath(uid),{body:{fields:{pos:{stringValue:JSON.stringify(old)}}}});
  await sync(a);
  await expect.poll(async()=>(await local(a,'pos'))[0].qty).toBe(11);
  expect(await local(a,'divs')).toEqual([DIV]);
  expect(await local(a,'sales')).toEqual([FEESALE]);
  await expect.poll(async()=>(await stored(uid)).at(-1)).toEqual({sales:[[7,'2026-01-05','AAPL','Apple Inc.',2,100,80,5]],div:[[5,'2026-01-10','AAPL','Apple Inc.',12.5]]});
 });

 test('Konto aus der Zeit vor den Dividenden: eigene Dividende bleibt und wird hochgeladen',async({device})=>{
  const a=await device({storage:{pos:[AAPL]}}),uid=await login(a,true);
  await firestore('admin','PATCH',docPath(uid),{body:{fields:{pos:{stringValue:JSON.stringify([AAPL,{sales:[]}])}}}});
  await add(a,'6');
  await expect.poll(async()=>(await stored(uid)).at(-1).div?.map(x=>x[4])).toEqual([6]);
  expect(await divs(a)).toEqual([6]);
 });
});
