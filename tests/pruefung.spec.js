// Prüfung der Simulation an alten Kursen (pruefung/), hier mit erfundenen Kursen
const {test,expect}=require('./helpers');
const Simulation=require('../simulation-4.js'),Pruefung=require('../pruefung/pruefung-2.js'),{world}=require('./kurse');

test('Bei Kursen ohne Überraschungen liegen etwa 90 % in der Spanne',()=>{
 test.setTimeout(6e4);
 const data={};
 for(let i=0;i<4;i++){const w=world({n:2200,seed:10*i+1,own:.012});data['S'+i]=Pruefung.stock(Simulation,{sym:'S'+i,...w,paths:1500})}
 const s=Pruefung.summary(data,Simulation,()=>'2020-01-01');
 expect(s.total[0].n).toBeGreaterThan(200);
 expect(s.total[0].periods).toBeGreaterThan(60);
 for(const x of s.total.slice(0,2)){expect(x.hit).toBeGreaterThan(.82);expect(x.hit).toBeLessThan(.97)}
 for(const x of s.total)expect(x.range[0]).toBeLessThanOrEqual(x.range[1]);
});

test('Ganze Depots: gemeinsame Schwankung stimmt, die Zusammenstellung ist immer gleich',()=>{
 test.setTimeout(6e4);
 const parts=[1,2,3].map(i=>{const w=world({n:2200,seed:1,own:.008*i});return{sym:'S'+i,weight:i,total:w.total,price:w.price}}),w=world({n:2200,seed:1});
 const rows=Pruefung.forecast(Simulation,{assets:parts,index:w.index,fx:w.fx,paths:1500}),x=Pruefung.summary({D:rows},Simulation,()=>'2020-01-01').total[0];
 expect(x.hit).toBeGreaterThan(.8);expect(x.hit).toBeLessThan(.98);
 // Ein Depot aus einer Aktie ist dasselbe wie die Aktie
 const one=world({n:900}),{total,price,...rest}=one;
 expect(Pruefung.forecast(Simulation,{assets:[{sym:'A',weight:5,total,price}],...rest,paths:300})).toEqual(Pruefung.stock(Simulation,{sym:'A',...one,paths:300}));
 const mix=()=>Pruefung.mixes(['A','B','C','D','E'],20,Simulation.random(11));
 expect(mix()).toEqual(mix());
 for(const m of mix()){expect(m.length).toBeGreaterThanOrEqual(3);expect(new Set(m.map(a=>a.sym)).size).toBe(m.length)}
});

test('Eine Vorhersage hängt nicht von späteren Kursen ab',()=>{
 const w=world({n:890}),job=w=>Pruefung.stock(Simulation,{sym:'A',...w,paths:500}),cut=Pruefung.dates(w.index)[0],later=a=>a.map(([d,c],i)=>[d,i>cut?c*(1+(i-cut)*.01):c]);
 const first=rows=>rows.filter(r=>r[0]===0).map(r=>[...r.slice(0,5),...r.slice(6,8)]),a=job(w),b=job({...w,total:later(w.total),price:later(w.price),index:later(w.index),fx:later(w.fx)});
 expect(first(a).length).toBe(3);
 expect(first(b)).toEqual(first(a));
 expect(b[0][5]).not.toEqual(a[0][5]);
 // Zins und Risikoprämie stammen vom Ende des Vorjahres
 expect(Pruefung.knownAt('2020-03-01')).toEqual([-.21,5.2]);
});

test('Testseite rechnet mit dem gespeicherten Zugang und zeigt das Ergebnis',async({device})=>{
 test.setTimeout(12e4);
 const w=world({n:1560}),same={total:w.total,price:w.price},syms=['AAPL','MSFT'];
 const fx=[...Array.from({length:1000},(_,i)=>[new Date(Date.parse(w.fx[0][0])-(1000-i)*864e5).toISOString().slice(0,10),.9]),...w.fx];
 const page=await device({market:{rate:.5,stocks:{},fx,daily:{SPY:{total:w.index,price:w.index},...Object.fromEntries(syms.map(s=>[s,same]))}}});
 await page.route('**/pruefung/index.html',async r=>{const x=await r.fetch();r.fulfill({response:x,body:(await x.text()).replace(/const SYMS=\[.*?\]/,'const SYMS='+JSON.stringify(syms))})});
 // Die App speichert nach dem Start noch Suchliste und Wechselkurs
 await page.waitForLoadState('networkidle');
 const before=await page.evaluate(()=>JSON.stringify(localStorage));
 await page.goto('/pruefung/index.html');
 await page.locator('#go').click();
 await expect(page.locator('#msg')).toContainText('Fertig',{timeout:9e4});
 await expect(page.locator('#tables table')).toHaveCount(7);
 await expect(page.locator('#tables h2').first()).toContainText('Ganze Depots');
 await expect(page.locator('#tables table').first()).not.toContainText('–');
 expect(await page.evaluate(()=>report)).not.toContain('TEST-KEY');
 expect(await page.evaluate(()=>JSON.stringify(localStorage))).toBe(before);
 await page.evaluate(()=>localStorage.removeItem('keys'));
 await page.locator('#go').click();
 await expect(page.locator('#msg')).toContainText('kein Alpaca-Zugang gespeichert');
});
