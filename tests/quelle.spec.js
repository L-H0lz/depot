// Austauschbare Kursquelle: Die App läuft hier mit simulierten Quellen, Alpaca ist gesperrt. Schnittstelle: docs/kursquelle.md
const {logout,test,expect,local,appHtml,SOURCE,addPosition,openPosition}=require('./helpers');
const AAPL={sym:'AAPL',name:'Apple Inc.',qty:10,buy:80};

// Läuft im Browser. Kein eigener Zugang, eigene Fehlertexte. window.sim steuert die Quelle und merkt sich Abrufe.
const simulated=ctx=>{
 const sim=window.sim={calls:[],error:'',splits:[]},stocks={AAPL:['Apple Inc.',200,190],MSFT:['Microsoft Corporation',400,410]};
 const day=864e5,now=()=>Date.now();
 return{
  name:'Testbörse',feed:'Test',liveMax:1,
  settings:{title:'Kursdaten',fields:[],note:'Kommen von der Testbörse.',missing:'Bitte zuerst anmelden.'},
  ready:()=>true,
  clock:async()=>({open:true,nextOpen:now()+day,nextClose:now()+36e5}),
  async quotes(syms){
   sim.calls.push(['quotes',syms]);
   if(sim.error)return{quotes:{},rejected:[],error:sim.error};
   const ok=syms.filter(s=>stocks[s]);
   return{quotes:Object.fromEntries(ok.map(s=>[s,{price:stocks[s][1],at:now(),prev:stocks[s][2],prevAt:now()-1000}])),rejected:syms.filter(s=>!stocks[s]),error:''};
  },
  async candles(sym,o){
   sim.calls.push(['candles',sym,o.interval,o.limit]);
   if(sim.error)throw Error(sim.error);
   const t0=Math.floor(now()/3e5)*300;
   return[2,1,0].map(i=>({time:t0-i*300,o:200,h:201,l:199,c:200,v:100}));
  },
  async history(syms,{from}){
   const out={},step=6e5;
   for(const s of syms){out[s]=[];for(let t=Math.ceil(from/step)*step;t<now()-step;t+=step)out[s].push({time:t/1000,c:180})}
   return out;
  },
  symbols:async()=>[...Object.entries(stocks).map(([s,x])=>[s,x[0]]),['ZU-LANG99','Ungültiges Kürzel']],
  companyName:async s=>stocks[s]?.[0]??null,
  async splits(){if(sim.denied)throw Object.assign(Error(sim.denied),{code:'DENIED'});return sim.splits},
  live(on){
   sim.on=on;
   setTimeout(on.open,0);
   return{alive:()=>true,close(){},watch(syms){sim.watched=syms;setTimeout(()=>on.confirmed(syms),0)}};
  }
 };
};
// Varianten: gleiche Quelle, einzelne Teile ersetzt
const variant=change=>`ctx=>{const s=(${simulated})(ctx);(${change})(s,ctx);return s}`;

test('Außerhalb des Quellen-Blocks kommt Alpaca nicht vor',()=>{
 const html=appHtml();
 expect(html).toMatch(SOURCE);
 // Ausnahme: die erlaubten Adressen in der Content-Security-Policy, siehe docs/kursquelle.md
 expect(html.replace(SOURCE,'').replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/,'')).not.toMatch(/alpaca|apca/i);
});

test('Quelle ohne eigenen Zugang: Start, Kurse, Suche, Name und Einstellungen',async({device})=>{
 const page=await device({source:simulated});
 await expect(page.locator('#homeview')).toBeVisible();
 await expect(page.locator('#market')).toContainText('Börse offen bis');
 await addPosition(page,'AAPL','10','80');
 await expect(page.locator('#total')).toHaveText('1.000,00 €');
 await expect(page.locator('#pl')).toContainText('Heute+50,00 €+5,26 %');
 await expect(page.locator('#list .nm')).toHaveText('Apple Inc.');
 await expect(page.locator('#status')).toContainText('Live verbunden (Test)');
 await addPosition(page,'XXXX','1','1');
 await expect.poll(()=>page.dialogs).toEqual(['Testbörse kennt den Ticker XXXX nicht.']);
 await page.locator('#cancel').click();
 expect((await local(page,'assets')).list.map(a=>a[0])).toEqual(['AAPL','MSFT']);
 await page.locator('#searchbtn').click();
 await page.locator('#q').fill('micro');
 await page.locator('#results button',{hasText:'MSFT'}).click();
 await expect(page.locator('#title')).toHaveText('Microsoft Corporation (MSFT)');
 await page.locator('#setbtn').click();
 await expect(page.locator('#srctitle')).toHaveText('Kursdaten');
 await expect(page.locator('#keys')).toContainText('Kommen von der Testbörse.');
 await expect(page.locator('#keys input')).toHaveCount(0);
 await expect(page.locator('#keys button')).toBeHidden();
 expect(await local(page,'keys')).toBeNull();
});

test('Kerzen und Live-Kurse kommen aus der Quelle, höchstens liveMax Aktien',async({device})=>{
 const page=await device({source:simulated,storage:{pos:[AAPL,{sym:'MSFT',name:'Microsoft Corporation',qty:1,buy:100}]}});
 await expect(page.locator('#status')).toContainText('Live verbunden (Test) für 1 von 2 Aktien');
 await openPosition(page,'AAPL');
 await expect.poll(()=>page.evaluate('bars.length')).toBe(3);
 expect(await page.evaluate('sim.calls.find(c=>c[0]==="candles")')).toEqual(['candles','AAPL','5Min',1000]);
 expect(await page.evaluate('sim.watched')).toEqual(['AAPL']);
 await page.evaluate(()=>sim.on.trade({sym:'AAPL',price:220,at:Date.now(),size:100}));
 expect(await page.evaluate('bars.at(-1)')).toMatchObject({h:220,c:220});
 await expect(page.locator('#posinfo')).toContainText('1.100,00 €');
});

test('Lücken im Verlauf werden mit Kursen der Quelle gefüllt',async({device})=>{
 const t=Math.floor(Date.now()/6e5)*6e5-6*36e5;
 const page=await device({source:simulated,storage:{pos:[AAPL],hist:[{t,v:700,c:800}]}});
 await expect.poll(async()=>(await local(page,'hist')).filter(p=>p.v===900).length).toBeGreaterThan(30);
 expect((await local(page,'hist'))[0]).toEqual({t,v:700,c:800});
});

test('Splits und Fehlertexte kommen aus der Quelle',async({device})=>{
 const page=await device({source:variant(()=>{sim.splits=[{sym:'AAPL',ex:'2026-10-05',f:2}]}),storage:{pos:[AAPL]}});
 await expect(page.locator('#splitbox')).toContainText('Aktiensplit Apple Inc. 2:1');
 await page.getByRole('button',{name:'Umrechnen',exact:true}).click();
 await expect.poll(async()=>(await local(page,'pos'))[0]).toMatchObject({qty:20,buy:40,sf:2});
 const broken=await device({source:variant(()=>{sim.error='Testbörse macht Pause';sim.denied='Keine Splits von der Testbörse.'}),storage:{pos:[AAPL]}});
 await expect(broken.locator('#status')).toContainText('Kursabruf gestört: Testbörse macht Pause');
 await expect(broken.locator('#splitstate')).toHaveText('Keine Splits von der Testbörse.');
 await openPosition(broken,'AAPL');
 await expect(broken.locator('#cmsg')).toHaveText('Testbörse macht Pause');
});

test('Quelle ohne Live-Verbindung',async({device})=>{
 const page=await device({source:variant(s=>{s.live=null}),storage:{pos:[AAPL]}});
 await expect(page.locator('#total')).toHaveText('1.000,00 €');
 await expect(page.locator('#status')).toContainText('Kurse kommen alle 30 Sekunden. Letzter Kurs');
});

// So könnte später ein eigener Server arbeiten, der die Anmeldung im Konto prüft
test('Quelle mit Kontoanmeldung: Kurse kommen mit der Anmeldung und enden mit ihr',async({device})=>{
 const source=variant((s,ctx)=>{
  const quotes=s.quotes;
  s.ready=ctx.signedIn;
  s.quotes=async syms=>{sim.token=await ctx.idToken();return quotes(syms)};
 });
 const page=await device({source,storage:{pos:[AAPL]}});
 await expect(page.locator('#settingsview')).toBeVisible();
 await expect(page.locator('#status')).toHaveText('Noch nicht verbunden');
 expect(await page.evaluate('sim.calls')).toEqual([]);
 await page.locator('#login [name=email]').fill('quelle@example.com');
 await page.locator('#login [name=pw]').fill('passwort1');
 await page.locator('#signup').click();
 await expect(page.locator('#acctmail')).toContainText('quelle@example.com');
 await expect(page.locator('#total')).toHaveText('1.000,00 €');
 await expect(page.locator('#status')).toContainText('Live verbunden');
 expect(await page.evaluate('sim.token.split(".").length')).toBe(3);
 await logout(page);
 await expect(page.locator('#status')).toHaveText('Noch nicht verbunden');
});

test('Fremde Adressen sperrt der Browser, auch wenn Code in der App sie aufruft',async({device})=>{
 const page=await device();
 await page.evaluate(()=>{window.hits=[];document.addEventListener('securitypolicyviolation',e=>hits.push(e.blockedURI))});
 // Diese Sperre ist hier gewollt und darf den Test nicht scheitern lassen
 page.removeAllListeners('console');
 const got=await page.evaluate(async()=>{
  const r=await fetch('https://boese.example/?k=geheim').then(()=>'durch',()=>'gesperrt');
  const i=await new Promise(ok=>{const m=new Image();m.onload=()=>ok('durch');m.onerror=()=>ok('gesperrt');m.src='https://boese.example/x.png'});
  return[r,i,hits.length];
 });
 expect(got).toEqual(['gesperrt','gesperrt',2]);
});
