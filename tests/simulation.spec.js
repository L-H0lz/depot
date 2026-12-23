const {test,expect,FIRESTORE,stored,local,openPosition,download,appHtml,SOURCE}=require('./helpers');
const Simulation=require('../simulation-2.js'),{world,tradingDays,normal}=require('./kurse');
const AAPL={sym:'AAPL',name:'Apple Inc.',qty:10,buy:80,target:120},MSFT={sym:'MSFT',name:'Microsoft Corporation'};
const input=(w,o={})=>({assets:[{sym:'AAPL',weight:1,total:w.total,price:w.price}],index:w.index,fx:w.fx,rf:.032,erp:.045,scenario:'mid',...o});
const flatFx=w=>w.fx.map(([d])=>[d,.9]);

test.describe('Rechenkern',()=>{
 test('Mittelwert der Endkurse trifft die angenommene Rendite, auch bei starker Schwankung',()=>{
  // 3 % Tagesschwankung sind rund 48 % im Jahr; mit 40.000 Läufen bleibt der Zufallsfehler unter 1 %
  const w=world({own:.03});
  for(const [scenario,plus] of [['low',null],['mid',0],['high',.05]]){
   const r=Simulation.run(input(w,{scenario,paths:40000})),a=r.assets[0],want=plus===null?0:.032+a.beta*.045+plus;
   expect(a.expected).toBeCloseTo(want,10);
   for(const e of r.ends)expect(Math.abs(e.mean/Math.pow(1+want,e.days/252)-1)).toBeLessThan(.01);
   // Der Median liegt um etwa die halbe Varianz tiefer
   const end=r.ends[3],v=a.over[3];
   expect(end.mid).toBeCloseTo((1+want)*Math.exp(-v*v/2),1);
  }
 });
 test('Spanne passt bei normalverteilten Kursen zur Formel',()=>{
  const w=world({n:1260,own:.012}),r=Simulation.run(input(w,{fx:flatFx(w),scenario:'low',paths:40000})),v=r.assets[0].over;
  r.ends.forEach((e,i)=>{
   const s=v[i]*Math.sqrt(e.days/252);
   expect(Math.abs(Math.log(e.high)-(1.645*s-s*s/2))).toBeLessThan(.02);
   expect(Math.abs(Math.log(e.low)-(-1.645*s-s*s/2))).toBeLessThan(.02);
   expect(e.low).toBe(r.low[e.days]);expect(e.high).toBe(r.high[e.days]);
  });
 });
 test('Kursziel: ganzer Weg zählt, nicht nur der Endkurs',()=>{
  const w=world({own:.01}),r=Simulation.run(input(w,{fx:flatFx(w),scenario:'low',paths:40000})),e=r.ends[3],s=r.assets[0].over[3],b=Math.log(1.2);
  // Geschlossene Formel für das Berühren einer Schranke; Tagesschlüsse treffen etwas seltener (Verschiebung um 0,5826 Tagesschwankungen)
  const N=x=>{const t=1/(1+.2316419*Math.abs(x)),p=.3989423*Math.exp(-x*x/2)*t*(.3193815+t*(-.3565638+t*(1.781478+t*(-1.821256+t*1.330274))));return x>0?1-p:p};
  const B=b+.5826*s/Math.sqrt(252),m=-s*s/2,want=N((m-B)/s)+Math.exp(2*m*B/(s*s))*N((-B-m)/s);
  expect(Math.abs(Simulation.reach(e,1.2)-want)).toBeLessThan(.015);
  expect(Simulation.reach(e,1.2)).toBeGreaterThan(1.3*(1-N((b-m)/s)));
  expect(Simulation.reach(e,1)).toBe(1);
  expect(Simulation.reach(e,1e6)).toBe(0);
  expect(Simulation.reach(r.ends[0],1.2)).toBeLessThan(Simulation.reach(e,1.2));
 });
 test('Beta, Dividenden und Volatilität werden richtig gemessen',()=>{
  const a=Simulation.run(input(world({beta:1.5,dividend:.04}))).assets[0];
  expect(a.measured).toBeGreaterThan(1.35);expect(a.measured).toBeLessThan(1.65);
  expect(a.beta).toBeCloseTo(.67*a.measured+.33,10);
  expect(a.dividend).toBeCloseTo(.04,6);
  expect(a.growth).toBeCloseTo((1+a.expected)/1.04-1,6);
  const w=world(),self=Simulation.run(input({...w,total:w.index,price:w.index})).assets[0];
  expect(self.measured).toBeCloseTo(1,10);
  // Gewicht der heutigen Schwankung: 85, 62, 42 und 24 %
  const part=[21,63,126,252].map(n=>Math.round(Simulation.varianceOver(1,0,n)*100));
  part.forEach((x,i)=>expect(Math.abs(x-[85,62,42,24][i])).toBeLessThanOrEqual(1));
 });
 test('Unruhige letzte Wochen verbreitern kurze Zeiträume stärker als lange',()=>{
  const days=tradingDays(1260),n=normal(5);let c=100;
  const total=days.map((d,i)=>[d,c*=1+n()*(i>1230?.04:.01)]),w={...world({days}),total,price:total},a=Simulation.run(input(w)).assets[0];
  expect(a.now).toBeGreaterThan(2*a.long);
  expect(a.over[0]).toBeGreaterThan(a.over[1]);expect(a.over[2]).toBeGreaterThan(a.over[3]);expect(a.over[3]).toBeGreaterThan(a.long);
 });
 test('Der Wechselkurs gehört zum Risiko',()=>{
  const w=world({own:.005,beta:.5});
  const euro=Simulation.run(input(w)).assets[0].long,dollar=Simulation.run(input(w,{fx:flatFx(w)})).assets[0].long;
  expect(euro).toBeGreaterThan(dollar*1.05);
 });
 test('Gleiche Eingaben, gleiches Ergebnis; Depot mit zweimal derselben Aktie wie eine Aktie',()=>{
  const w=world(),a=Simulation.run(input(w));
  expect(Simulation.run(input(w))).toEqual(a);
  const one=input(w).assets[0],two=Simulation.run(input(w,{assets:[{...one,weight:300},{...one,sym:'B',weight:700}]}));
  two.ends.forEach((e,i)=>{expect(e.low).toBeCloseTo(a.ends[i].low,9);expect(e.high).toBeCloseTo(a.ends[i].high,9)});
  // Verschiedene Aktien streuen das Risiko
  const other=world({seed:1,own:.03});
  const wide=Simulation.run(input(other)),mix=Simulation.run(input(w,{assets:[one,{sym:'C',weight:1,total:other.total,price:other.price}]}));
  expect(mix.ends[3].high-mix.ends[3].low).toBeLessThan(wide.ends[3].high-wide.ends[3].low);
 });
 test('Risikobeitrag: Anteil × Kovarianz mit dem Depot ÷ Varianz des Depots',()=>{
  // Von Hand: unabhängige Renditen, die zweite schwankt doppelt so stark. Varianzen 1 und 4, Anteile je 1/2: Beiträge 1/5 und 4/5
  const x=[1,-1,1,-1],y=[2,2,-2,-2],r=Simulation.riskShares([x,y],[.5,.5]);
  expect(r.share[0]).toBeCloseTo(.2,12);expect(r.share[1]).toBeCloseTo(.8,12);
  expect(r.vol).toBeCloseTo(Math.sqrt((.25*4+.25*16)/3*252),12);
  // Gegenläufige Aktie senkt das Risiko, zusammen bleibt es bei 100 %
  const h=Simulation.riskShares([x,x.map(v=>-.5*v)],[.7,.3]).share;
  expect(h[1]).toBeLessThan(0);expect(h[0]+h[1]).toBeCloseTo(1,12);
  const w=world(),b=world({own:.03}),res=Simulation.run(input(w,{assets:[{sym:'A',weight:3,total:w.total,price:w.price},{sym:'B',weight:1,total:b.total,price:b.price}]}));
  expect(res.assets.map(a=>a.weight)).toEqual([.75,.25]);
  expect(res.assets[0].risk+res.assets[1].risk).toBeCloseTo(1,12);
  expect(res.assets[1].risk).toBeGreaterThan(.25);
  expect(Simulation.run(input(w)).assets[0].risk).toBeCloseTo(1,12);
 });
 test('Zu kurze Historie wird abgelehnt, eine knappe markiert',()=>{
  const cut=n=>{const w=world();return input({...w,total:w.total.slice(-n),price:w.price.slice(-n)})};
  expect(()=>Simulation.run(cut(250))).toThrow('SHORT');
  expect(Simulation.run(cut(251))).toMatchObject({days:250,few:true});
  expect(Simulation.run(cut(751)).few).toBe(false);
 });
});

// Kurse der App: 200 $ zu 0,5 € je Dollar = 100 €
function market(o={}){
 const w=world({own:.013,dividend:.01}),scale=a=>{const k=200/a[a.length-1][1];return a.map(([d,c])=>[d,c*k])};
 const aapl={total:scale(w.total),price:scale(w.price)};
 return{rate:.5,fx:w.fx,stocks:{AAPL:{name:'Apple Inc.',price:200,prev:190},MSFT:{name:'Microsoft Corporation',price:400,prev:410}},
  daily:{AAPL:aapl,MSFT:aapl,SPY:{total:w.index,price:w.index}},...o};
}
const done=page=>expect(page.locator('#simout')).toBeVisible();
const simulate=async page=>{await page.locator('#simbtn').click();await done(page)};
const info=page=>page.locator('#siminfo');

test('Simulation im Chart: Fächer, Kennzahlen, Zeitraum, Szenario und zurück',async({device})=>{
 const page=await device({market:market(),storage:{pos:[AAPL]}});
 await openPosition(page,'AAPL');
 await expect.poll(()=>page.evaluate('bars.length')).toBeGreaterThan(0);
 await simulate(page);
 expect(await page.evaluate('!!simWorker')).toBe(true);
 await expect(page.locator('#simbox')).toContainText('Simulation, keine Vorhersage.');
 await expect(page.locator('#wrap')).toBeHidden();
 await expect(info(page)).toContainText('Mittlerer Verlauf (Median)');
 await expect(info(page)).toContainText('Kursziel 120,00 € mindestens einmal erreicht');
 // Angezeigte Werte stimmen mit einer eigenen Rechnung überein
 const m=page.market,want=Simulation.run({assets:[{sym:'AAPL',weight:1,...m.daily.AAPL}],index:m.daily.SPY.total,fx:m.fx,rf:.032,erp:.045}).ends[3];
 await expect(info(page)).toContainText((want.low*100).toLocaleString('de-DE',{style:'currency',currency:'EUR'}));
 await expect(info(page)).toContainText(Math.round(Simulation.reach(want,1.2)*100)+' %');
 const text=await info(page).innerText();
 await page.locator('#simh button',{hasText:'1 Monat'}).click();
 await expect(info(page)).not.toHaveText(text);
 expect(await local(page,'simh')).toBe(0);
 await page.locator('#sims button',{hasText:'Vorsichtig'}).click();
 await expect(page.locator('#simtext')).toContainText('Der Kurs bleibt im Durchschnitt stehen');
 await page.locator('#simbtn').click();
 await expect(page.locator('#wrap')).toBeVisible();
 await expect(page.locator('#simbox')).toBeHidden();
 await expect.poll(()=>page.evaluate(()=>shown===sym+'|5Min'&&!!chart.timeScale().getVisibleLogicalRange())).toBe(true);
});

test('Zoom des Charts bleibt nach der Simulation erhalten',async({device})=>{
 const page=await device({market:market(),storage:{pos:[AAPL]}});
 await openPosition(page,'AAPL');
 await expect.poll(()=>page.evaluate('bars.length')).toBeGreaterThan(0);
 const range=()=>page.evaluate(()=>{const r=chart.timeScale().getVisibleLogicalRange();return[r.from,r.to].map(x=>Math.round(x*10)/10)});
 await page.waitForTimeout(300);
 await page.evaluate(()=>chart.timeScale().setVisibleLogicalRange({from:8,to:18}));
 await expect.poll(range).toEqual([8,18]);
 await simulate(page);
 await page.locator('#simbtn').click();
 await expect.poll(range).toEqual([8,18]);
});

test('Neuer Kurs und neues Kursziel ändern die Anzeige ohne neue Berechnung',async({device})=>{
 const page=await device({market:market(),storage:{pos:[AAPL]}});
 await openPosition(page,'AAPL');
 await simulate(page);
 const run=await page.evaluate('simRun'),text=await info(page).innerText();
 page.push('AAPL',220);
 await expect(info(page)).not.toHaveText(text);
 await page.locator('#goal [name=target]').fill('105');
 await page.locator('#goal button').click();
 await expect(info(page)).toContainText('schon erreicht');
 expect(await page.evaluate('simRun')).toBe(run);
});

test('Inkognito: nur Prozent, kein Kursziel',async({device})=>{
 const page=await device({market:market(),storage:{pos:[AAPL],hide:true}});
 await openPosition(page,'AAPL');
 await simulate(page);
 await expect(page.locator('#simbox')).not.toContainText('€');
 await expect(info(page)).toContainText('%');
 await expect(info(page)).not.toContainText('Kursziel');
 expect(await page.evaluate('simView.goal')).toBeNull();
 await page.locator('#eyebtn2').click();
 await expect(info(page)).toContainText('Kursziel 120,00 €');
});

test('Analysen: Aktien aus Depot und Watchlist, Zurück führt wieder dorthin',async({device})=>{
 const page=await device({market:market(),storage:{pos:[AAPL],watch:[MSFT,{sym:'AAPL',name:'Apple Inc.'}]}});
 await page.locator('#toolbtn').click();
 await expect(page.locator('#toolsview')).toBeVisible();
 await expect(page.locator('#toollist button')).toHaveText(['Apple Inc. (AAPL)','Microsoft Corporation (MSFT)']);
 await page.locator('#toollist button',{hasText:'MSFT'}).click();
 await done(page);
 await expect(info(page)).toContainText('Verlust');
 await expect(info(page)).not.toContainText('Kursziel');
 await page.goBack();
 await expect(page.locator('#toolsview')).toBeVisible();
 await page.locator('#toolbtn').click();
 await expect(page.locator('#homeview')).toBeVisible();
 // Eine andere Aktie öffnet wieder den normalen Chart
 await openPosition(page,'AAPL');
 await expect(page.locator('#simbox')).toBeHidden();
 await expect(page.locator('#wrap')).toBeVisible();
});

test('Nur gesuchte Aktie: letzter Kurs aus dem Chart',async({device})=>{
 const page=await device({market:market()});
 await page.locator('#q').fill('micro');
 await page.locator('#results button',{hasText:'MSFT'}).click();
 await expect.poll(()=>page.evaluate('bars.length')).toBeGreaterThan(0);
 await simulate(page);
 await expect(info(page)).toContainText('€');
});

test('Verständliche Meldungen: junge Aktie, keine Wechselkurse, kein Internet',async({device})=>{
 const m=market(),page=await device({market:m,storage:{pos:[AAPL]}}),full=m.daily.AAPL,fx=m.fx,msg=page.locator('#simmsg'),again=async()=>{
  await page.evaluate(()=>{dailyCache.clear();fxDays=null});
  if(await page.locator('#simbox').isVisible())await page.locator('#simbtn').click();
  await page.locator('#simbtn').click();
 };
 await openPosition(page,'AAPL');
 m.daily.AAPL={total:full.total.slice(-100),price:full.price.slice(-100)};
 await again();
 await expect(msg).toContainText('zu wenige Kurse');
 await expect(page.locator('#simout')).toBeHidden();
 m.daily.AAPL={total:[],price:[]};await again();
 await expect(msg).toHaveText('Keine Kursdaten für AAPL');
 m.daily.AAPL=full;m.fx=[];await again();
 await expect(msg).toContainText('Wechselkurse sind unvollständig');
 m.fx=fx;page.net.offline=true;await again();
 await expect(msg).toHaveText(/nicht (abrufbar|erreichbar)/);
 page.net.offline=false;await again();
 await done(page);
 await expect(msg).toBeHidden();
});

test('Lehnt Alpaca die Kurse aller Börsen ab, reichen die der IEX; ohne Worker rechnet die Seite selbst',async({device})=>{
 const page=await device({market:market({sipStatus:403}),storage:{pos:[AAPL]}});
 await page.evaluate(()=>{simWorker=null});
 await openPosition(page,'AAPL');
 await simulate(page);
 await expect(info(page)).toContainText('Median');
});

test('Offener Split: kein Kursziel, bis er bestätigt ist',async({device})=>{
 const page=await device({market:market({splits:[{symbol:'AAPL',old_rate:1,new_rate:2,ex_date:'2026-10-05'}]}),storage:{pos:[AAPL]}});
 await openPosition(page,'AAPL');
 await simulate(page);
 await expect(info(page)).not.toContainText('Kursziel');
 await expect(page.locator('#simtext')).toContainText('sobald der Aktiensplit bestätigt ist');
});

test('Quelle ohne Tageskurse: keine Simulation',async({device})=>{
 const code=appHtml().match(SOURCE)[0].match(/const createSource=([\s\S]*);\s*<\/script>/)[1];
 const page=await device({source:'ctx=>{const s=('+code+')(ctx);delete s.daily;s.settings.fields=[];s.ready=()=>false;return s}',storage:{pos:[AAPL]}});
 await page.locator('#homebtn').click();
 await openPosition(page,'AAPL');
 await expect(page.locator('#simrow')).toBeHidden();
 await page.locator('#toolbtn').click();
 await expect(page.locator('#toolsim')).toBeHidden();
});

// ---------- Depotprognose ----------
const prog=async page=>{await page.locator('#hp button',{hasText:'Prognose'}).click()};
const progDone=page=>expect(page.locator('#progout')).toBeVisible();
const pinfo=page=>page.locator('#proginfo');
const two=()=>{const m=market(),b=world({own:.03,dividend:0});m.daily.MSFT={total:b.total,price:b.price};return m};
const MS={...MSFT,qty:5,buy:150};

test('Depotprognose: Umschalter, Spanne in Euro, Risikobeitrag und zurück zum Verlauf',async({device})=>{
 const m=two(),now=Math.floor(Date.now()/6e5)*6e5,hist=[3,2,1].map(d=>({t:now-d*864e5,v:1900,c:1550})),page=await device({market:m,storage:{pos:[AAPL,MS],hist}});
 await expect(page.locator('#total')).toHaveText('2.000,00 €');
 await expect(page.locator('#histview')).toBeVisible();
 await prog(page);await progDone(page);
 await expect(page.locator('#histview')).toBeHidden();
 await expect(page.locator('#progbox')).toContainText('Simulation, keine Vorhersage.');
 // 1.000 € je Position, gegen eine eigene Rechnung geprüft
 const want=Simulation.run({assets:['AAPL','MSFT'].map(s=>({sym:s,weight:1000,...m.daily[s]})),index:m.daily.SPY.total,fx:m.fx,rf:.032,erp:.045}),euro=v=>v.toLocaleString('de-DE',{style:'currency',currency:'EUR'});
 await expect(pinfo(page)).toContainText('2.000,00 €');
 await expect(pinfo(page)).toContainText(euro(want.ends[3].low*2000));
 await expect(pinfo(page)).toContainText(euro(want.ends[3].high*2000));
 const risk=want.assets.map(a=>Math.round(a.risk*100));
 await expect(page.locator('.risk')).toHaveCount(2);
 await expect(page.locator('.risk').first()).toContainText('Microsoft Corporation50 % des Depots, '+risk[1]+' % des Risikos');
 await expect(page.locator('.risk').last()).toContainText(risk[0]+' % des Risikos');
 const text=await pinfo(page).innerText();
 await page.locator('#progh button',{hasText:'3 Monate'}).click();
 await expect(pinfo(page)).not.toHaveText(text);
 await page.locator('#hp button',{hasText:'Verlauf'}).click();
 await expect(page.locator('#histview')).toBeVisible();
 await expect(page.locator('#progbox')).toBeHidden();
 await expect.poll(()=>page.evaluate(()=>!!hchart.timeScale().getVisibleLogicalRange())).toBe(true);
 // Der gespeicherte Verlauf bleibt unberührt
 expect((await local(page,'hist')).filter(p=>p.v===1900).length).toBe(3);
});

test('Depotprognose inkognito: nur Prozent',async({device})=>{
 const page=await device({market:two(),storage:{pos:[AAPL,MS],hide:true}});
 await prog(page);await progDone(page);
 await expect(page.locator('#progbox')).not.toContainText('€');
 await expect(page.locator('.risk').first()).toContainText('% des Risikos');
 await page.locator('#eyebtn').click();
 await expect(pinfo(page)).toContainText('€');
});

test('Junge Aktie fehlt in der Prognose und wird genannt, unter 80 % gibt es keine',async({device})=>{
 const m=two(),b=m.daily.MSFT;m.daily.MSFT={total:b.total.slice(-100),price:b.price.slice(-100)};
 const page=await device({market:m,storage:{pos:[AAPL,{...MS,qty:1}]}});
 await prog(page);await progDone(page);
 // 1.000 von 1.200 €
 await expect(page.locator('#progpart')).toContainText('Prognose deckt 83 % deines Depots ab');
 await expect(page.locator('#progpart')).toContainText('Microsoft Corporation');
 await expect(pinfo(page)).toContainText('1.000,00 €');
 await expect(page.locator('#riskbox')).toBeHidden();
 // Nach einem Nachkauf rechnet die Prognose von selbst neu
 await page.evaluate(()=>{pos.find(p=>p.sym==='MSFT').qty=5;savePos();render()});
 await expect(page.locator('#progmsg')).toContainText('Keine Prognose möglich: Nur 50 %');
 await expect(page.locator('#progout')).toBeHidden();
});

test('Kennt die Quelle ein Kürzel nicht, fehlt nur diese Aktie',async({device})=>{
 const page=await device({market:two(),storage:{pos:[AAPL,{...MS,qty:1}]}});
 await page.evaluate(()=>{const f=source.daily;source.daily=(s,o)=>s.includes('MSFT')?Promise.reject(Error('Alpaca-Fehler 400')):f(s,o)});
 await prog(page);await progDone(page);
 await expect(page.locator('#progpart')).toContainText('83 %');
});

test('Offener Split fehlt in der Prognose, leeres Depot bekommt einen Hinweis',async({device})=>{
 const m=two();m.splits=[{symbol:'MSFT',old_rate:1,new_rate:2,ex_date:'2026-10-05'}];
 const page=await device({market:m,storage:{pos:[AAPL,{...MS,qty:1}]}});
 await expect(page.locator('#splitbox')).toBeVisible();
 await prog(page);await progDone(page);
 // Ohne aktuellen Wert zählt das eingesetzte Geld: 1.000 von 1.150 €
 await expect(page.locator('#progpart')).toContainText('86 %');
 const empty=await device({market:market()});
 await prog(empty);
 await expect(empty.locator('#progmsg')).toHaveText('Lege zuerst eine Position an.');
});

test('Analysen führt direkt zur Depotprognose',async({device})=>{
 const page=await device({market:two(),storage:{pos:[AAPL,MS]}});
 await page.locator('#toolbtn').click();
 await page.locator('#toolprogbtn').click();
 await expect(page.locator('#homeview')).toBeVisible();
 await progDone(page);
});

const setValues=async(page,rf,erp)=>{
 if(await page.locator('#settingsview').isHidden())await page.locator('#setbtn').click();
 await page.locator('#simform [name=rf]').fill(rf);
 await page.locator('#simform [name=erp]').fill(erp);
 await page.locator('#simform').getByRole('button',{name:'Speichern'}).click();
};
test('Eigener Zins und eigene Risikoprämie: speichern, prüfen, Standardwerte',async({device})=>{
 const page=await device({market:market(),storage:{pos:[AAPL]}});
 await setValues(page,'25','4');
 await expect.poll(()=>page.dialogs.length).toBe(1);
 expect(await local(page,'simcfg')).toBeNull();
 await setValues(page,'0','6,5');
 expect(await local(page,'simcfg')).toMatchObject({rf:0,erp:6.5});
 await page.reload();
 await openPosition(page,'AAPL');
 await simulate(page);
 await page.locator('#simbox summary').click();
 await expect(page.locator('#simdet')).toContainText('6,5 %');
 await page.locator('#setbtn').click();
 await page.locator('#simdef').click();
 await expect(page.locator('#simform [name=rf]')).toHaveValue('3,2');
 expect(await local(page,'simcfg')).toMatchObject({rf:null,erp:null});
 expect(await local(page,'pos')).toEqual([AAPL]);
});

test('Eigene Werte stehen in der Sicherung und kommen zurück; ältere Sicherungen gelten weiter',async({device})=>{
 const save=async p=>{if(await p.locator('#settingsview').isHidden())await p.locator('#setbtn').click();return(await download(p,p.locator('#bksave'))).text};
 const restore=async(p,text)=>{
  await p.locator('#bkfile').setInputFiles({name:'s.json',mimeType:'application/json',buffer:Buffer.from(text)});
  await p.locator('#aska').click();
  await expect(p.locator('#bkmsg')).toContainText('Wiederhergestellt');
 };
 const a=await device({storage:{pos:[AAPL]}}),old=await save(a);
 expect(JSON.parse(old).data).not.toHaveProperty('sim');
 await setValues(a,'2','5');
 const text=await save(a);
 expect(JSON.parse(text).data.sim).toEqual([[2,5,expect.any(Number)]]);
 const b=await device();
 await b.locator('#setbtn').click();
 await restore(b,text);
 expect(await local(b,'simcfg')).toMatchObject({rf:2,erp:5});
 await restore(b,old);
 expect(await local(b,'simcfg')).toMatchObject({rf:2,erp:5});
});

test('Eigene Werte gleichen sich über das Konto ab, die letzte Änderung gilt',async({device})=>{
 if(!FIRESTORE)throw Error('Firestore-Emulator läuft nicht: bitte mit „npm test“ starten');
 const sign=async(page,name)=>{
  await page.locator('#setbtn').click();
  await page.locator('#login [name=email]').fill('sim@example.com');
  await page.locator('#login [name=pw]').fill('geheim-123');
  await page.getByRole('button',{name,exact:true}).click();
  await expect(page.locator('#acctstate')).toContainText('Abgeglichen um');
 };
 const sync=async p=>{await p.locator('#syncnow').click();await expect(p.locator('#acctstate')).toContainText('Abgeglichen um')};
 const a=await device({storage:{pos:[AAPL]}});
 await sign(a,'Neues Konto anlegen');
 const uid=(await local(a,'acct')).uid;
 expect((await stored(uid)).slice(-1)[0]).toEqual({sales:[],div:[]});
 await setValues(a,'2','5');
 await expect.poll(async()=>(await stored(uid)).slice(-1)[0].sim).toEqual([2,5,expect.any(Number)]);
 const b=await device();
 await sign(b,'Anmelden');
 expect(await local(b,'simcfg')).toMatchObject({rf:2,erp:5});
 await expect(b.locator('#simform [name=rf]')).toHaveValue('2');
 await setValues(b,'3','6');
 await expect.poll(async()=>(await stored(uid)).slice(-1)[0].sim).toEqual([3,6,expect.any(Number)]);
 await sync(a);
 await expect.poll(()=>local(a,'simcfg')).toMatchObject({rf:3,erp:6});
 expect((await stored(uid))[0]).toEqual(AAPL);
});
