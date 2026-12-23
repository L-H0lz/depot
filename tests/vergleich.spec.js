// Marktvergleich im Depotverlauf und der gemeinsame Kursspeicher
const {test,expect,local}=require('./helpers');
const {world,Kennzahlen}=require('./kurse');
const last=a=>a[a.length-1],num=x=>Number(x.replace('−','-').replace(',','.').replace(/[^\d.-]/g,''));

test.describe('Formeln',()=>{
 const days=['2026-12-17','2026-12-18','2026-12-21','2026-12-22','2026-12-24'];
 test('Ein Zeitpunkt gehört zu dem Börsenschluss, dessen Kurs er zeigt',()=>{
  const at=(d,h,m=0)=>Kennzahlen.closeDay(d,h*60+m,days);
  expect(at('2026-12-18',16)).toBe('2026-12-18');
  expect(at('2026-12-18',12)).toBeNull();
  expect(at('2026-12-18',3)).toBe('2026-12-17');
  expect(at('2026-12-19',12)).toBe('2026-12-18');
  expect(at('2026-12-21',2)).toBe('2026-12-18');
  // Feiertag zwischen zwei Handelstagen
  expect(at('2026-12-23',12)).toBe('2026-12-22');
  // Der Schlusskurs von heute fehlt noch
  expect(at('2026-12-28',17)).toBeNull();
  expect(at('2026-12-28',3)).toBe('2026-12-24');
  expect(at('2026-12-01',17)).toBeNull();
 });
 test('Markt in Euro, von Hand nachgerechnet',()=>{
  // Kurs +10 %, Dollar −5 %: 1,1 × 0,95 = 1,045. Am 21. fehlt der Wechselkurs, es gilt der letzte bekannte
  const index=[['2026-12-18',100],['2026-12-21',110],['2026-12-22',110]],fx=[['2026-12-17',1],['2026-12-22',.95]];
  const r=Kennzahlen.compare({index,fx,points:[{day:'2026-12-18',min:960,ret:0},{day:'2026-12-21',min:700,ret:99},{day:'2026-12-21',min:960,ret:2},{day:'2026-12-22',min:960,ret:4},{day:'2026-12-22',min:1000,ret:50}]});
  expect(r.map(x=>x.day)).toEqual(['2026-12-18','2026-12-21','2026-12-22']);
  expect(r.map(x=>x.market)).toEqual([0,expect.closeTo(10,9),expect.closeTo(4.5,9)]);
  expect(r.map(x=>x.depot)).toEqual([0,expect.closeTo(2,9),expect.closeTo(4,9)]);
 });
 test('Ohne Kurs oder Wechselkurs entsteht kein Punkt, es wird nie mit 0 gerechnet',()=>{
  const p=[{day:'2026-12-18',min:960,ret:0},{day:'2026-12-21',min:960,ret:1}],index=[['2026-12-18',100],['2026-12-21',110]];
  expect(Kennzahlen.compare({points:p,index:[],fx:[['2026-12-01',1]]})).toEqual([]);
  expect(Kennzahlen.compare({points:p,index,fx:[]})).toEqual([]);
  expect(Kennzahlen.compare({points:p,index,fx:[['2026-12-21',1]]})).toEqual([{day:'2026-12-21',depot:0,market:0}]);
 });
});

// Depot aus 10 SPY, nach jedem Börsenschluss ein Punkt im Verlauf. buy: am n-ten Tag kommen 10 Stück dazu, kurz davor gibt es wie in der
// geöffneten App schon einen Punkt.
function spy({n=60,buy}={}){
 const w=world(),fx=new Map(w.fx),days=w.index.slice(-n),end=last(w.index),rate=last(w.fx)[1];
 let qty=10,cost=0;
 const hist=[].concat(...days.map(([d,c],i)=>{
  const px=c*fx.get(d),t=Date.parse(d+'T21:00:00Z');
  if(!i)cost=qty*px;
  const out=i===buy?[{t:t-6e5,v:qty*px,c:cost}]:[];
  if(i===buy){qty+=10;cost+=10*px}
  return[...out,{t,v:qty*px,c:cost}];
 }));
 const market={rate,fx:w.fx,stocks:{SPY:{name:'SPDR S&P 500 ETF Trust',price:end[1],prev:end[1]},AAPL:{name:'Apple Inc.',price:200,prev:190}},
  daily:{SPY:{total:w.index,price:w.index},AAPL:{total:w.total,price:w.price}}};
 return{market,storage:{pos:[{sym:'SPY',name:'SPDR S&P 500 ETF Trust',qty,buy:cost/qty}],hist,hrange:'all'}};
}
const compare=page=>page.locator('#hm button',{hasText:'Vergleich'}).click();
const lines=page=>page.evaluate(()=>({depot:hv.data().map(x=>x.value),market:hc.data().map(x=>x.value)}));

test('Ein Depot nur aus SPY zeigt dieselbe Linie wie der Markt',async({device})=>{
 const page=await device(spy());
 await compare(page);
 await expect(page.locator('#hcmp')).toContainText('gleichauf');
 const l=await lines(page);
 expect(l.depot).toHaveLength(60);
 expect(l.depot[0]).toBe(0);expect(l.market[0]).toBe(0);
 l.depot.forEach((x,i)=>expect(Math.abs(x-l.market[i])).toBeLessThan(.02));
 expect(Math.max(...l.market.map(Math.abs))).toBeGreaterThan(1);
});

test('Ein Nachkauf erzeugt keinen Sprung in der Depotlinie',async({device})=>{
 const page=await device(spy({buy:55}));
 await compare(page);
 await expect(page.locator('#hcmp')).toContainText('gleichauf');
 const l=await lines(page);
 l.depot.forEach((x,i)=>expect(Math.abs(x-l.market[i])).toBeLessThan(.02));
});

// Nach 14 Tagen behält der Verlauf nur einen Punkt je Tag. Die Bewegung des Kauftags zählt dann nur anteilig (returnPoints), mehr geht nicht verloren.
test('Ein alter Nachkauf verschiebt die Linie höchstens um die Bewegung dieses Tages',async({device})=>{
 const page=await device(spy({buy:30}));
 await compare(page);
 await expect(page.locator('#hcmp')).toBeVisible();
 const l=await lines(page),step=(a,i)=>(1+a[i]/100)/(1+a[i-1]/100)-1;
 for(let i=1;i<60;i++)i===30?expect(Math.abs(step(l.depot,i))).toBeLessThanOrEqual(Math.abs(step(l.market,i))):expect(step(l.depot,i)).toBeCloseTo(step(l.market,i),3);
});

test('Satz, Zeitraum, Hinweise und Zurückschalten',async({device})=>{
 const o=spy();
 // Das Depot steigt am letzten Tag um 10 % mehr als der Markt
 last(o.storage.hist).v*=1.1;
 const page=await device({...o,storage:{...o.storage,hrange:'1d'}});
 await expect(page.locator('#hr button').first()).toBeVisible();
 await compare(page);
 await expect(page.locator('#hr button',{hasText:'1 T'})).toBeHidden();
 await expect(page.locator('#hr button',{hasText:'1 W'})).toHaveAttribute('aria-pressed','true');
 await expect(page.locator('#hnote')).toContainText('Weniger als ein Monat sagt noch wenig aus.');
 await page.locator('#hr button',{hasText:'Alles'}).click();
 await expect(page.locator('#hnote')).not.toContainText('Weniger als ein Monat');
 const [,a,b,c]=(await page.locator('#hcmp').innerText()).match(/^Dein Depot: (.+?) % · S&P 500: (.+?) % · (.+?) Prozentpunkte besser$/);
 expect(num(a)-num(b)).toBeCloseTo(num(c),5);
 const l=await lines(page);
 expect(num(b)).toBeCloseTo(last(l.market),0);
 expect((1+last(l.depot)/100)/(1+last(l.market)/100)).toBeCloseTo(1.1,3);
 await expect(page.locator('#hlegend')).toContainText('Vergleichskurse: alle US-Börsen, ab '+o.market.daily.SPY.total[0][0].split('-').reverse().join('.'));
 // Inkognito ändert nichts, es kommen nur Prozentwerte vor
 const text=await page.locator('#hcmp').innerText();
 await page.locator('#eyebtn').click();
 await expect(page.locator('#hcmp')).toHaveText(text);
 expect(await page.locator('#histview').innerText()).not.toContain('€');
 await page.locator('#eyebtn').click();
 await page.reload();
 await expect(page.locator('#hcmp')).toHaveText(text);
 await page.locator('#hm button',{hasText:'Wert'}).click();
 await expect(page.locator('#hcmp')).toBeHidden();
 await expect(page.locator('#hr button',{hasText:'1 T'})).toBeVisible();
 await expect(page.locator('#hlegend')).toContainText('Depotwert in €');
 expect(await page.evaluate(()=>hc.options().lineStyle)).toBe(2);
});

test('Fehlende Daten werden angezeigt',async({device})=>{
 const o=spy(),page=await device({...o,storage:{...o.storage,hist:[]}});
 await compare(page);
 await expect(page.locator('#hnote')).toContainText('mindestens zwei Börsentage');
 await expect(page.locator('#hcmp')).toBeHidden();
 const none=spy();none.market.daily.SPY={total:[],price:[]};
 const p2=await device(none);
 await compare(p2);
 await expect(p2.locator('#hnote')).toHaveText('Die Kurse des S&P 500 zum Vergleich fehlen gerade.');
 const iex=spy();iex.market.sipStatus=403;
 const p3=await device(iex);
 await compare(p3);
 await expect(p3.locator('#hlegend')).toContainText('Vergleichskurse: nur Börse IEX');
});

test.describe('Kursspeicher',()=>{
 // Abgerufene Tageskurse: [Kürzel, ab wann], nur die mit Dividenden und ohne die der kleinen Kurven in der Liste (letzte 45 Tage)
 const ago=n=>new Date(Date.now()-n*864e5).toISOString().slice(0,10);
 const watch=page=>{
  const got=[];
  page.on('request',r=>{const u=new URL(r.url());if(u.pathname==='/v2/stocks/bars'&&u.searchParams.get('timeframe')==='1Day'&&u.searchParams.get('adjustment')==='all'&&!(u.searchParams.get('start')>ago(48)&&u.searchParams.get('start')<ago(42)))got.push([u.searchParams.get('symbols'),u.searchParams.get('start')])});
  return got;
 };
 // Tut so, als wären die gespeicherten Kurse von gestern und reichten nur bis zum drittletzten Handelstag
 const age=(page,o={})=>page.evaluate(async o=>{
  const db=await openDaily(),t=db.transaction('tage','readwrite'),s=t.objectStore('tage');
  await new Promise((ok,no)=>{t.oncomplete=ok;t.onerror=no;const r=s.getAll();r.onsuccess=()=>r.result.forEach(x=>s.put({...x,day:'2026-01-01'<x.day?new Date(Date.parse(x.day)-864e5).toISOString().slice(0,10):x.day,total:x.total.slice(0,-3),price:x.price.slice(0,-3),...o}))});
 },o);
 const read=page=>page.evaluate(()=>priceData(['AAPL']).then(d=>({stock:d.stocks.AAPL,index:d.index})));
 test('Beim nächsten Start werden nur neue Tage geladen',async({device})=>{
  const o=spy(),page=await device(o),got=watch(page);
  const first=await read(page);
  expect(got).toEqual([['AAPL,SPY','2016-01-01']]);
  expect(first.stock.total).toEqual(o.market.daily.AAPL.total);
  await page.reload();
  await read(page);
  expect(got).toHaveLength(1);
  await age(page);await page.reload();
  expect(await read(page)).toEqual({stock:{...first.stock,day:expect.any(String)},index:{...first.index,day:expect.any(String)}});
  expect(got).toHaveLength(2);
  expect(got[1][1]>'2026-01-01').toBe(true);
 });
 test('Eine neue Dividende oder ein Split lädt nur diese Aktie ganz neu',async({device})=>{
  const o=spy(),page=await device(o),got=watch(page);
  await read(page);
  await age(page);
  const all=o.market.daily.AAPL.total;
  o.market.daily.AAPL={...o.market.daily.AAPL,total:all.map(([d,c],i)=>[d,i<all.length-2?c*.99:c])};
  await page.reload();
  expect((await read(page)).stock.total).toEqual(o.market.daily.AAPL.total);
  expect(got.slice(2)).toEqual([['AAPL','2016-01-01']]);
 });
 test('Nach einem Monat wird alles neu geladen',async({device})=>{
  const page=await device(spy()),got=watch(page);
  await read(page);await age(page,{full:'2026-01-01'});await page.reload();await read(page);
  expect(got[1]).toEqual(['AAPL,SPY','2016-01-01']);
 });
 test('Ohne Gerätespeicher lädt die App alles aus dem Netz',async({device})=>{
  const o=spy(),page=await device(o);
  await page.addInitScript(()=>{IDBFactory.prototype.open=()=>{throw Error('gesperrt')}});
  await page.reload();
  expect((await read(page)).stock.total).toEqual(o.market.daily.AAPL.total);
 });
 test('Kurse gelangen nicht in die Datensicherung und nicht in den localStorage',async({device})=>{
  const page=await device(spy());
  const before=await page.evaluate(()=>makeBackup().text.length);
  await compare(page);await read(page);
  expect(Math.abs(await page.evaluate(()=>makeBackup().text.length)-before)).toBeLessThan(200);
  expect(await page.evaluate(()=>Object.keys(localStorage).filter(k=>/kurs|daily|tage/i.test(k)))).toEqual([]);
  expect(await local(page,'hmode')).toBe('vergleich');
 });
});
