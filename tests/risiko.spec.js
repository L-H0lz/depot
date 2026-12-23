// Risikoprofil je Aktie und fürs Depot, Klumpenrisiko, Stresstest
const {test,expect,local,openPosition}=require('./helpers');
const {world,tradingDays,Kennzahlen}=require('./kurse');
const Simulation=require('../simulation-4.js');
const last=a=>a[a.length-1],one=x=>x.toLocaleString('de-DE',{minimumFractionDigits:1,maximumFractionDigits:1}),de=d=>d.split('-').reverse().join('.');
const flat=rows=>rows.map(([d])=>[d,1]);

test.describe('Formeln',()=>{
 test('SPY gegen sich selbst ergibt ein Beta von genau 1',()=>{
  const w=world();
  for(const span of ['1y','5y','max']){
   const r=Kennzahlen.stockRisk({total:w.index,index:w.index,fx:w.fx,span});
   expect(r.beta).toBe(1);
   expect(r.vol).toBe(r.market);
  }
  expect(Kennzahlen.depotRisk({assets:[{sym:'SPY',weight:5,total:w.index}],index:w.index,fx:w.fx,span:'5y'}).beta).toBe(1);
 });
 test('Schwankung und Beta, von Hand nachgerechnet',()=>{
  // Der Markt steigt und fällt abwechselnd um 1 % (logarithmisch), die Aktie immer doppelt so stark.
  // 100 Renditen mit Mittelwert 0: Varianz = 100 × 0,01² ÷ 99, im Jahr × 252
  const days=tradingDays(101),rows=k=>days.map((d,i)=>[d,100*Math.exp(i%2?k:0)]),index=rows(.01),total=rows(.02),want=Math.sqrt(100*1e-4/99*252);
  const r=Kennzahlen.stockRisk({total,index,fx:flat(index),span:'max'});
  expect(r.market).toBeCloseTo(want,12);
  expect(r.vol).toBeCloseTo(2*want,12);
  expect(r.beta).toBeCloseTo(2,12);
  expect(r).toMatchObject({days:100,few:true,from:days[1],to:days[100]});
  // Zwei Hälften, die sich genau entgegengesetzt bewegen: Das Depot schwankt nicht, obwohl jede Aktie schwankt. Beta = (2 − 2) ÷ 2
  const d=Kennzahlen.depotRisk({assets:[{sym:'A',weight:3,total},{sym:'B',weight:3,total:rows(-.02)}],index,fx:flat(index),span:'max'});
  expect(d.vol).toBeCloseTo(0,12);
  expect(d.beta).toBeCloseTo(0,12);
 });
 test('Größter Rückgang und Abstand zum Höchststand',()=>{
  const t=['a','b','c','d','e','f'],rows=[100,120,90,130,65,117].map((v,i)=>[t[i],v]);
  // 120 → 90 sind −25 %, 130 → 65 sind −50 %, heute 117 von 130 = −10 %
  const r=Kennzahlen.drawdown(rows);
  expect(r).toMatchObject({value:-.5,from:'d',to:'e',peak:'d',since:'a'});
  expect(r.now).toBeCloseTo(-.1,12);
  expect(Kennzahlen.drawdown([['a',1],['b',2]])).toMatchObject({value:0,now:0});
 });
 test('Der Dollar zählt bei Schwankung und Rückgang mit, beim Beta nicht',()=>{
  const w=world(),half=w.fx.map(([d],i)=>[d,i<700?1:.5]),a=Kennzahlen.stockRisk({total:w.total,index:w.index,fx:flat(w.fx),span:'max'}),b=Kennzahlen.stockRisk({total:w.total,index:w.index,fx:half,span:'max'});
  expect(b.beta).toBe(a.beta);
  expect(b.vol).toBeGreaterThan(a.vol);
  expect(b.drop.value).toBeLessThan(-.5);
 });
 test('Zeiträume: 252 Handelstage, fünf Jahre, alles. Der Rückgang gilt immer für alles',()=>{
  const w=world({n:2000}),f=span=>Kennzahlen.stockRisk({total:w.total,index:w.index,fx:w.fx,span}),y=f('1y'),five=f('5y'),max=f('max');
  expect([y.days,max.days]).toEqual([252,1999]);
  expect(five.from>(+five.to.slice(0,4)-5)+five.to.slice(4)).toBe(true);
  expect(five.days).toBeGreaterThan(1290);
  expect(y.drop).toEqual(max.drop);expect(five.drop).toEqual(max.drop);
  // Bei fünf Jahren dieselben Werte wie in der Simulation
  const s=Simulation.run({assets:[{sym:'A',weight:1,total:w.total.slice(-five.days-1),price:w.price.slice(-five.days-1)}],index:w.index.slice(-five.days-1),fx:w.fx,rf:.03,erp:.04,paths:100}).assets[0];
  expect(five.vol).toBeCloseTo(s.long,12);
  expect(five.beta).toBeCloseTo(s.measured,12);
 });
 test('Unter 60 Handelstagen nichts, unter 250 vorläufig',()=>{
  const w=world(),f=n=>Kennzahlen.stockRisk({total:w.total.slice(-n-1),index:w.index,fx:w.fx,span:'5y'});
  expect(f(59)).toBeNull();
  expect(f(60).few).toBe(true);
  expect(f(249).few).toBe(true);
  expect(f(250).few).toBe(false);
 });
 test('Depot: Streuung senkt die Schwankung, Beta ist der gewichtete Durchschnitt',()=>{
  const a=world({own:.02}),b=world({own:.02,seed:9,beta:.5}),index=a.index,fx=a.fx,one=t=>Kennzahlen.stockRisk({total:t,index,fx,span:'5y'});
  const r=Kennzahlen.depotRisk({assets:[{sym:'A',weight:3,total:a.total},{sym:'B',weight:1,total:b.total}],index,fx,span:'5y'}),x=one(a.total),y=one(b.total);
  expect(r.vol).toBeLessThan(.75*x.vol+.25*y.vol);
  expect(r.beta).toBeCloseTo(.75*x.beta+.25*y.beta,10);
  expect(r.short).toBeNull();
  const young=Kennzahlen.depotRisk({assets:[{sym:'A',weight:3,total:a.total},{sym:'B',weight:1,total:b.total.slice(-400)}],index,fx,span:'5y'});
  expect(young.days).toBe(399);
  expect(young.short).toEqual({sym:'B',from:b.total[b.total.length-400][0]});
  expect(Kennzahlen.depotRisk({assets:[{sym:'A',weight:3,total:a.total},{sym:'B',weight:1,total:b.total.slice(-400)}],index,fx,span:'1y'}).short).toBeNull();
 });
 test('Klumpenrisiko: identische Aktien zählen als eine, die Beiträge ergeben 100 %',()=>{
  const w=world(),f=l=>Kennzahlen.clusterRisk({assets:l.map(([t,weight],i)=>({sym:'S'+i,weight,total:t})),index:w.index,fx:w.fx,span:'5y'});
  const same=f([[w.total,5],[w.total,5]]);
  expect(same.count).toBeCloseTo(1,10);
  expect(same.pairs).toEqual([{a:'S0',b:'S1',value:expect.closeTo(1,10)}]);
  const b=world({own:.02,seed:9}),c=world({own:.03,seed:20,beta:.2}),mix=f([[w.total,5],[b.total,2],[c.total,3]]);
  expect(mix.parts.reduce((n,x)=>n+x.risk,0)).toBeCloseTo(1,12);
  expect(mix.pairs).toHaveLength(3);
  expect(mix.pairs.map(x=>x.value)).toEqual(mix.pairs.map(x=>x.value).sort((x,y)=>y-x));
  // Dieselben Beiträge wie in der Depotprognose
  const sim=Simulation.run({assets:[[w,5],[b,2],[c,3]].map(([x,weight],i)=>({sym:'S'+i,weight,total:x.total,price:x.price})),index:w.index,fx:w.fx,rf:.03,erp:.04,paths:100});
  mix.parts.forEach((x,i)=>expect(x.risk).toBeCloseTo(sim.assets[i].risk,12));
  expect(f([[w.total,5],[b.total.slice(-250),5]])).toEqual({days:249});
 });
 test('Klumpenrisiko: 6 gleiche Aktien mit Korrelation 0,4 streuen wie 2 unabhängige',()=>{
  // Exakt konstruiert: Zeilen einer Hadamard-Matrix sind unabhängig, haben den Mittelwert 0 und dieselbe Varianz.
  // Aktie i = √0,4 × gemeinsame Bewegung + √0,6 × eigene Bewegung, also Korrelation 0,4 zwischen allen Paaren
  const bit=x=>{let n=0;for(;x;x&=x-1)n++;return n%2?-1:1},H=(row,t)=>bit(row&t),n=256,days=tradingDays(n+1);
  const rows=i=>{let v=0;return days.map((d,t)=>{if(t)v+=.01*(Math.sqrt(.4)*H(1,t-1)+Math.sqrt(.6)*H(2+i,t-1));return[d,100*Math.exp(v)]})};
  const r=Kennzahlen.clusterRisk({assets:Array.from({length:6},(_,i)=>({sym:'S'+i,weight:1,total:rows(i)})),index:rows(9),fx:days.map(d=>[d,1]),span:'max'});
  expect(r.count).toBeCloseTo(2,9);
  r.pairs.forEach(x=>expect(x.value).toBeCloseTo(.4,9));
  r.parts.forEach(x=>expect(x.risk).toBeCloseTo(1/6,9));
 });
 test('Korrelation von Hand: gegenläufig −1, halb gemeinsam 0,5',()=>{
  expect(Kennzahlen.correlation([1,2,3],[3,2,1])).toBeCloseTo(-1,12);
  expect(Kennzahlen.correlation([1,2,3],[1,3,2])).toBeCloseTo(.5,12);
 });
 test('Stresstest: ein Depot nur aus SPY zeigt genau die Marktveränderung',()=>{
  const w=world({n:2000});
  for(const o of [{from:'2020-02-19',to:'2020-03-23'},{from:'2022-01-03',to:'2022-10-12'},{move:-.2}]){
   const beta=Kennzahlen.stockRisk({total:w.index,index:w.index,fx:w.fx,span:'5y'}).beta,r=Kennzahlen.stress({assets:[{sym:'SPY',value:1000,total:w.index,beta}],index:w.index,fx:w.fx,...o});
   expect(r.depot).toBeCloseTo(r.market,12);
   expect(r.depotDollar).toBeCloseTo(r.marketDollar,12);
   expect(r.effect).toBeCloseTo(1000*r.market,9);
   expect(r.parts[0].guess).toBe('move' in o);
  }
 });
 test('Stresstest von Hand: echte Kurse, Schätzung, Dollar und Grenze bei −100 %',()=>{
  const from='2020-02-19',to='2020-03-23',rows=(a,b)=>[['2020-02-18',1],[from,a],['2020-03-02',1],[to,b],['2020-03-24',1]];
  const o={index:rows(100,70),fx:[['2020-02-19',.8],['2020-03-20',.88]],from,to};
  const r=Kennzahlen.stress({...o,assets:[{sym:'A',value:1000,total:rows(50,40),beta:9},{sym:'B',value:3000,total:[[to,5]],beta:1.5},{sym:'C',value:500,total:[],beta:4}]});
  expect(r.dollar).toBeCloseTo(.1,12);
  expect(r.market).toBeCloseTo(.7*1.1-1,12);
  expect(r.parts.map(x=>[x.sym,x.guess])).toEqual([['B',true],['C',true],['A',false]]);
  const change=k=>r.parts.find(x=>x.sym===k).change;
  expect(change('A')).toBeCloseTo(.8*1.1-1,12);
  expect(change('B')).toBeCloseTo(.55*1.1-1,12);
  expect(change('C')).toBe(-1);
  expect(r.effect).toBeCloseTo(-120-1185-500,9);
  expect(r.depot).toBeCloseTo(-1805/4500,12);
  // Eigenes Szenario: alles geschätzt, Dollar unverändert
  const own=Kennzahlen.stress({index:o.index,fx:o.fx,move:-.2,assets:[{sym:'A',value:1000,total:rows(50,40),beta:1.5}]});
  expect(own.depot).toBeCloseTo(-.3,12);
  expect(own.market).toBeCloseTo(-.2,12);
  expect([own.dollar,own.parts[0].guess]).toEqual([0,true]);
  // Ohne Marktkurse oder Wechselkurs für den Zeitraum kein Ergebnis
  expect(Kennzahlen.stress({...o,index:[[to,70]],assets:[]})).toBe(null);
  expect(Kennzahlen.stress({...o,fx:[[to,.9]],assets:[]})).toBe(null);
 });
});

const AAPL={sym:'AAPL',name:'Apple Inc.',qty:10,buy:80},MSFT={sym:'MSFT',name:'Microsoft Corporation',qty:5,buy:100};
function market(o={}){
 const w=world({own:.013}),b=world({own:.02,seed:9,beta:.6});
 return{rate:.5,fx:w.fx,stocks:{AAPL:{name:'Apple Inc.',price:200,prev:190},MSFT:{name:'Microsoft Corporation',price:400,prev:410}},
  daily:{AAPL:{total:w.total,price:w.price},MSFT:{total:b.total,price:b.price},SPY:{total:w.index,price:w.index}},...o};
}
const value=(page,box,name)=>page.locator(box+' .metric',{hasText:name}).locator('b');

test('Aktie: aufklappen, Werte, Zeitraum, nächste Aktie',async({device})=>{
 const m=market(),page=await device({market:m,storage:{pos:[AAPL,MSFT]}});
 await openPosition(page,'AAPL');
 await expect(page.locator('#riskprof')).toBeVisible();
 await expect(page.locator('#srspan')).toBeHidden();
 await page.locator('#riskprof summary').click();
 const want=(s,span)=>Kennzahlen.stockRisk({total:m.daily[s].total,index:m.daily.SPY.total,fx:m.fx,span}),a=want('AAPL','5y');
 await expect(value(page,'#srout','Schwankung')).toHaveText(one(a.vol*100)+' %');
 await expect(value(page,'#srout','Beta')).toHaveText(one(a.beta));
 await expect(value(page,'#srout','Rückgang')).toHaveText('−'+one(-a.drop.value*100)+' %');
 await expect(page.locator('#srout')).toContainText('Der S&P 500 lag im selben Zeitraum bei '+one(a.market*100)+' %.');
 await expect(page.locator('#srout')).toContainText('Vom Höchststand am '+de(a.drop.from)+' bis zum Tiefpunkt am '+de(a.drop.to)+'.');
 await expect(page.locator('#srout')).toContainText('fiel diese Aktie im Schnitt um etwa '+Math.round(a.beta*10)+' %');
 await page.locator('#srspan button',{hasText:'1 Jahr'}).click();
 await expect(value(page,'#srout','Schwankung')).toHaveText(one(want('AAPL','1y').vol*100)+' %');
 await expect(value(page,'#srout','Rückgang')).toHaveText('−'+one(-a.drop.value*100)+' %');
 expect(await local(page,'riskspan')).toBe('1y');
 await page.locator('#homebtn').click();
 await openPosition(page,'MSFT');
 await expect(value(page,'#srout','Schwankung')).toHaveText(one(want('MSFT','1y').vol*100)+' %');
 // Keine Wertung und keine Eurobeträge
 expect(await page.locator('#srout').innerText()).not.toMatch(/€|gut|schlecht|riskant/i);
});

test('Depot in „Analysen“: Werte, ausgeklammerte Aktien und Bestandsänderung',async({device})=>{
 const m=market(),page=await device({market:m,storage:{pos:[AAPL,MSFT]}}),index=m.daily.SPY.total;
 await page.locator('#toolbtn').click();
 await expect(page.locator('#toolrisk')).toContainText('Berechnet für dein heutiges Depot, nicht für deinen tatsächlichen Verlauf.');
 const r=Kennzahlen.depotRisk({assets:[{sym:'AAPL',weight:1000,total:m.daily.AAPL.total},{sym:'MSFT',weight:1000,total:m.daily.MSFT.total}],index,fx:m.fx,span:'5y'});
 await expect(value(page,'#drout','Schwankung')).toHaveText(one(r.vol*100)+' %');
 await expect(value(page,'#drout','Beta')).toHaveText(one(r.beta));
 await expect(value(page,'#drout','Rückgang')).toHaveText('−'+one(-r.drop.value*100)+' %');
 await page.locator('#homebtn').click();await page.locator('#eyebtn').click();await page.locator('#toolbtn').click();
 expect(await page.locator('#toolrisk').innerText()).not.toContain('€');
 await page.evaluate(()=>{pos=[pos[0]];render()});
 const x=Kennzahlen.stockRisk({total:m.daily.AAPL.total,index,fx:m.fx,span:'5y'});
 await expect(value(page,'#drout','Schwankung')).toHaveText(one(x.vol*100)+' %');
});

test('Junge Aktien und offene Splits werden mit Namen ausgeklammert',async({device})=>{
 const m=market();m.daily.MSFT.total=m.daily.MSFT.total.slice(-200);
 const page=await device({market:m,storage:{pos:[AAPL,MSFT]}});
 await page.locator('#toolbtn').click();
 await expect(page.locator('#drout')).toContainText('Nicht enthalten: Microsoft Corporation (weniger als 250 Handelstage).');
 await page.locator('#homebtn').click();await openPosition(page,'MSFT');await page.locator('#riskprof summary').click();
 await expect(page.locator('#srout')).toContainText('Vorläufig: Es gibt erst 199');
 const s=await device({market:market({splits:[{symbol:'AAPL',old_rate:1,new_rate:2,ex_date:last(tradingDays(3))}]}),storage:{pos:[{...AAPL,sd:'2026-01-01'},MSFT]}});
 await expect(s.locator('#splitbox')).toBeVisible();
 await s.locator('#toolbtn').click();
 await expect(s.locator('#drout')).toContainText('Nicht enthalten: Apple Inc. (aktueller Kurs fehlt oder ein Split ist offen).');
});

test('Fehlende Daten werden angezeigt und nicht ständig neu angefragt',async({device})=>{
 const m=market();m.daily.AAPL={total:m.daily.AAPL.total.slice(-40),price:[]};m.daily.SPY={total:[],price:[]};
 const page=await device({market:m,storage:{pos:[AAPL]}});
 await openPosition(page,'AAPL');await page.locator('#riskprof summary').click();
 await expect(page.locator('#srmsg')).toHaveText('Die Kurse des S&P 500 zum Vergleich fehlen gerade.');
 let n=0;page.on('request',r=>{if(r.url().includes('1Day'))n++});
 await page.evaluate(()=>{for(let i=0;i<5;i++)render()});
 await expect(page.locator('#srmsg')).toHaveText('Die Kurse des S&P 500 zum Vergleich fehlen gerade.');
 expect(n).toBe(0);
 const full=market();full.daily.AAPL.total=full.daily.AAPL.total.slice(-40);
 const p2=await device({market:full,storage:{pos:[AAPL]}});
 await openPosition(p2,'AAPL');await p2.locator('#riskprof summary').click();
 await expect(p2.locator('#srmsg')).toContainText('noch zu wenige Kurse');
 const p3=await device({storage:{pos:[]}});
 await p3.locator('#toolbtn').click();
 await expect(p3.locator('#drmsg')).toHaveText('Lege zuerst eine Position an.');
});

test('Klumpenrisiko: Kernaussage, Paare, Balken, Details und Zeitraum',async({device})=>{
 const m=market(),c=world({own:.012,seed:1});
 m.daily.TSLA={total:c.total,price:c.price};m.stocks.TSLA={name:'Tesla, Inc.',price:300,prev:300};
 const page=await device({market:m,storage:{pos:[AAPL,MSFT,{sym:'TSLA',name:'Tesla, Inc.',qty:10,buy:100}]}}),box=page.locator('#toolcluster');
 await page.locator('#toolbtn').click();
 const f=span=>Kennzahlen.clusterRisk({assets:[['AAPL',1000],['MSFT',1000],['TSLA',1500]].map(([sym,weight])=>({sym,weight,total:m.daily[sym].total})),index:m.daily.SPY.total,fx:m.fx,span}),r=f('5y');
 await expect(page.locator('#clmain')).toHaveText('Deine 3 Aktien streuen etwa so wie '+(Math.round(r.count)===1?'eine einzige.':Math.round(r.count)+' unabhängige.'));
 await expect(page.locator('#clpairs p')).toHaveCount(3);
 await expect(page.locator('#clpairs p').first()).toHaveText('Apple Inc. und Tesla, Inc.: laufen meist gemeinsam');
 await expect(box).toContainText('In Krisen bewegen sich Aktien meist stärker gemeinsam.');
 const top=[...r.parts].sort((a,b)=>b.risk-a.risk)[0];
 await expect(page.locator('#clparts .risk')).toHaveCount(3);
 await expect(page.locator('#clparts .risk small').first()).toHaveText(Math.round(top.weight*100)+' % des Depots, '+Math.round(top.risk*100)+' % des Risikos');
 await expect(page.locator('#clall')).toBeHidden();
 await box.locator('summary').click();
 await expect(page.locator('#clall')).toContainText('AAPL und TSLA');
 await page.locator('#clspan button',{hasText:'1 Jahr'}).click();
 await expect(page.locator('#clnote')).toContainText('252 gemeinsamen Handelstagen');
 await expect(page.locator('#drspan button',{hasText:'1 Jahr'})).toHaveAttribute('aria-pressed','true');
 expect(await box.innerText()).not.toContain('€');
});

test('Klumpenrisiko erst ab zwei Positionen, sonst mit Hinweis',async({device})=>{
 const one=await device({market:market(),storage:{pos:[AAPL]}});
 await one.locator('#toolbtn').click();
 await expect(one.locator('#drout')).toBeVisible();
 await expect(one.locator('#toolcluster')).toBeHidden();
 const m=market();m.daily.MSFT.total=m.daily.MSFT.total.slice(-100);
 const page=await device({market:m,storage:{pos:[AAPL,MSFT]}});
 await page.locator('#toolbtn').click();
 await expect(page.locator('#clmsg')).toHaveText('Dafür braucht es mindestens zwei Positionen mit genug Kursen. Nicht enthalten: Microsoft Corporation (weniger als 250 Handelstage).');
});

test('Stresstest: Krisen, eigenes Szenario, Schätzung und Inkognitomodus',async({device})=>{
 const m=market(),a=world({n:2000}),b=world({n:2000,own:.02,seed:9,beta:.6});
 m.fx=a.fx;
 m.daily={AAPL:{total:a.total,price:a.price},MSFT:{total:b.total.slice(-1400),price:b.price.slice(-1400)},SPY:{total:a.index,price:a.index}};
 const page=await device({market:m,storage:{pos:[AAPL,MSFT]}}),rows=page.locator('#stparts .risk');
 await page.locator('#toolbtn').click();
 const assets=['AAPL','MSFT'].map(sym=>({sym,value:1000,total:m.daily[sym].total,beta:Kennzahlen.stockRisk({total:m.daily[sym].total,index:a.index,fx:a.fx,span:'5y'}).beta}));
 const want=o=>Kennzahlen.stress({assets,index:a.index,fx:a.fx,...o}),pc=v=>{const n=Math.round(v*100);return(n<0?'−':n?'+':'')+Math.abs(n)+' %'},eur=v=>{const n=Math.round(v);return' ('+(n<0?'−':n?'+':'')+Math.abs(n).toLocaleString('de-DE')+' €)'};
 const shows=async(r,mark)=>{
  await expect(page.locator('#stres b')).toHaveText(['Dein heutiges Depot: '+pc(r.depot)+eur(r.effect)+mark,'S&P 500: '+pc(r.market)]);
  await expect(rows.locator('small')).toHaveText(r.parts.map(x=>pc(x.change)+eur(x.effect)+(x.guess?', geschätzt':'')));
 };
 // Microsoft hat hier erst ab 2021 Kurse
 const corona=want({from:'2020-02-19',to:'2020-03-23'});
 expect(corona.parts.filter(x=>x.guess).map(x=>x.sym)).toEqual(['MSFT']);
 await shows(corona,', zum Teil geschätzt');
 await expect(page.locator('#stout')).toContainText('So hätte sich dein heutiges Depot damals entwickelt. Die nächste Krise verläuft anders.');
 await expect(page.locator('#stres')).toContainText('Ohne den Dollar: Depot '+pc(corona.depotDollar)+', S&P 500 '+pc(corona.marketDollar)+'.');
 await page.locator('#stpick button',{hasText:'Zinsschock'}).click();
 await shows(want({from:'2022-01-03',to:'2022-10-12'}),'');
 await expect(page.locator('#stmove')).toBeHidden();
 await page.locator('#stpick button',{hasText:'Eigenes'}).click();
 await shows(want({move:-.2}),', geschätzt');
 await page.locator('#stmove').fill('-40');
 await expect(page.locator('#stval')).toHaveText('−40 %');
 await shows(want({move:-.4}),', geschätzt');
 await expect(page.locator('#sthint')).toContainText('Der Dollar bleibt dabei unverändert.');
 await page.evaluate(()=>{hide=true;render()});
 await expect(page.locator('#stres b').first()).toHaveText('Dein heutiges Depot: '+pc(want({move:-.4}).depot)+', geschätzt');
 expect(await page.locator('#toolstress').innerText()).not.toContain('€');
});

test('Stresstest: reichen die Kurse nicht so weit zurück, steht das da',async({device})=>{
 const m=market(),page=await device({market:m,storage:{pos:[AAPL]}});
 await page.locator('#toolbtn').click();
 await expect(page.locator('#stmsg')).toHaveText('Für diesen Zeitraum fehlen Kurse des S&P 500. Sie beginnen erst am '+de(m.daily.SPY.total[0][0])+'.');
 await expect(page.locator('#stout')).toBeHidden();
 await page.locator('#stpick button',{hasText:'Eigenes'}).click();
 await expect(page.locator('#stres')).toContainText('S&P 500: −20 %');
});
