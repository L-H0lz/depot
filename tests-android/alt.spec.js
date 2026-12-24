// Prüft die App auf einem Android 9 ohne Updates (Browser-Teil von 2018, Chromium 69).
// Playwright kann so alte Fassungen nicht steuern: Schon das Verbinden bleibt hängen. Darum spricht dieser Test selbst mit der
// Entwicklerschnittstelle der App und tippt mit echten Fingertipps über adb. Dienste sind dieselben Nachbauten wie in tests/.
const {test,expect,_android}=require('@playwright/test');
const {execFileSync}=require('child_process'),fs=require('fs'),path=require('path');
const {simulate,KEYS,stored}=require('../tests/helpers');
const {world}=require('../tests/kurse');
const PKG='io.github.lh0lz.depot',APK=path.join(__dirname,'../android/app/build/outputs/apk/debug/app-debug.apk');
const SHOTS=path.join(__dirname,'../test-results/bilder');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let dev,page;
// Antwortet der Emulator nicht, steht so wenigstens der Befehl in der Meldung statt nur „Zeit abgelaufen“
const sh=async c=>{
 let t;
 const late=new Promise((_,no)=>{t=setTimeout(()=>no(Error('Keine Antwort vom Emulator auf: '+c)),6e4)});
 try{return(await Promise.race([dev.shell(c),late])).toString().trim()}finally{clearTimeout(t)}
};
const shot=async name=>{fs.mkdirSync(SHOTS,{recursive:true});await dev.screenshot({path:path.join(SHOTS,name+'.png')})};

// Läuft in der Seite vor der App: reicht alle Abrufe nach außen an den Test weiter, der sie alle 100 ms abholt
function bridge(){
 const q=window.__q=[],open=window.__open={},real=window.fetch.bind(window);
 let n=0;
 window.fetch=async(input,o={})=>{
  const url=new URL(input,location.href).href;
  if(new URL(url).hostname==='localhost')return real(input,o);
  const id=++n,headers={};
  new Headers(o.headers||{}).forEach((v,k)=>{headers[k]=v});
  return new Promise((ok,no)=>{
   open[id]=r=>{delete open[id];r?ok(new Response(r.body,{status:r.status})):no(new TypeError('Failed to fetch'))};
   if(o.signal)o.signal.addEventListener('abort',()=>no(new DOMException('Aborted','AbortError')));
   q.push({id,url,method:o.method||'GET',headers,body:o.body==null?null:String(o.body)});
  });
 };
 window.WebSocket=class{
  constructor(url){
   this.readyState=0;this.id=++n;
   open[this.id]=m=>{
    if(m.open){this.readyState=1;if(this.onopen)this.onopen({})}
    if(m.data&&this.onmessage)this.onmessage({data:m.data});
    if(m.close){this.readyState=3;if(this.onclose)this.onclose({})}
   };
   q.push({id:this.id,socket:url});
  }
  addEventListener(e,f){this['on'+e]=f}
  send(data){q.push({id:this.id,data})}
  close(){this.readyState=3}
 };
 Object.assign(window.WebSocket,{CONNECTING:0,OPEN:1,CLOSING:2,CLOSED:3});
}

// Verbindung zur Seite in der App
async function connect(){
 let port,target;
 await expect(async()=>{
  const pid=await sh(`pidof ${PKG}`);
  expect(pid).toMatch(/^\d+$/);
  port=execFileSync(process.env.ANDROID_HOME?path.join(process.env.ANDROID_HOME,'platform-tools/adb'):'adb',['forward','tcp:0','localabstract:webview_devtools_remote_'+pid],{timeout:1e4}).toString().trim();
  const list=await (await fetch(`http://127.0.0.1:${port}/json`,{signal:AbortSignal.timeout(5e3)})).json();
  target=list.find(t=>t.type==='page'&&t.url.startsWith('https://localhost'));
  expect(target).toBeTruthy();
 }).toPass({timeout:6e4});
 const ws=new WebSocket(`ws://127.0.0.1:${port}/devtools/page/${target.id}`),waiting=new Map(),events={},errors=[];
 await new Promise((ok,no)=>{ws.onopen=ok;ws.onerror=()=>no(Error('Keine Verbindung zur App'))});
 let n=0,routes=[],sockets,live=new Map(),stop=false;
 ws.onmessage=({data})=>{
  const m=JSON.parse(data);
  if(m.id){const w=waiting.get(m.id);waiting.delete(m.id);if(w)m.error?w.no(Error(m.error.message)):w.ok(m.result);return}
  if(m.method==='Runtime.exceptionThrown'){const d=m.params.exceptionDetails,t=(d.exception&&d.exception.description)||d.text;errors.push(t);if(events.pageerror)events.pageerror({stack:t})}
 };
 const send=(method,params={})=>new Promise((ok,no)=>{
  const id=++n,t=setTimeout(()=>{waiting.delete(id);no(Error('Keine Antwort auf '+method))},2e4);
  waiting.set(id,{ok:r=>{clearTimeout(t);ok(r)},no:e=>{clearTimeout(t);no(e)}});
  ws.send(JSON.stringify({id,method,params}));
 });
 const run=async(f,...args)=>{
  const r=await send('Runtime.evaluate',{expression:`(${f})(${args.map(a=>JSON.stringify(a)).join()})`,awaitPromise:true,returnByValue:true});
  if(r.exceptionDetails)throw Error((r.exceptionDetails.exception&&r.exceptionDetails.exception.description)||r.exceptionDetails.text);
  return r.result.value;
 };
 const answer=(id,r)=>run((id,r)=>{const f=window.__open&&__open[id];if(f)f(r)},id,r).catch(()=>{});
 async function handle(q){
  if(q.socket){
   const s={};live.set(q.id,s);
   await answer(q.id,{open:true});
   return sockets({url:()=>q.socket,onMessage:f=>{s.message=f},send:data=>answer(q.id,{data}),close:()=>answer(q.id,{close:true})});
  }
  if(q.data!==undefined)return live.get(q.id).message(q.data);
  const hit=routes.find(([match])=>match(new URL(q.url)));
  if(!hit)return answer(q.id,null);
  await hit[1]({request:()=>({url:()=>q.url,method:()=>q.method,headers:()=>q.headers,postData:()=>q.body}),abort:()=>answer(q.id,null),fulfill:o=>answer(q.id,{status:o.status,body:JSON.stringify(o.json)})});
 }
 const p={
  errors,run,on:(e,f)=>{events[e]=f},
  context:{route:async(match,f)=>{routes.push([match,f])},routeWebSocket:async(_,f)=>{sockets=f}},
  // Ab dem nächsten Laden der Seite gehen alle Abrufe an die Nachbauten
  async intercept(){
   await send('Page.enable');
   await send('Page.addScriptToEvaluateOnNewDocument',{source:`(${bridge})()`});
   (async()=>{while(!stop){for(const q of await run(()=>window.__q?__q.splice(0):[]).catch(()=>[]))handle(q).catch(e=>errors.push('Nachbau: '+e.message));await sleep(100)}})();
  },
  async reload(){await run(()=>{window.__alt=true;setTimeout(()=>location.reload(),50)});await p.ready()},
  ready:()=>expect.poll(()=>run(()=>!window.__alt&&document.readyState==='complete'&&window.depotReady===true).catch(()=>false),{timeout:3e4,message:'App ist vollständig gestartet'}).toBe(true),
  text:sel=>run(s=>{const e=document.querySelector(s);return e?e.textContent:null},sel),
  visible:sel=>run(s=>{const e=document.querySelector(s);return!!e&&e.getClientRects().length>0},sel),
  see:(sel,want=true)=>expect.poll(()=>p.visible(sel),{timeout:15e3,message:sel+(want?' sichtbar':' verborgen')}).toBe(want),
  has:(sel,t)=>expect.poll(()=>p.text(sel),{timeout:2e4,message:sel}).toContain(t),
  local:key=>run(k=>JSON.parse(localStorage.getItem(k)),key),
  fill:(sel,v)=>run((s,v)=>{const e=document.querySelector(s);e.value=v;for(const t of['input','change'])e.dispatchEvent(new Event(t,{bubbles:true}))},sel,v),
  // Echter Fingertipp auf die Mitte. Ist die Tastatur offen oder das Element verdeckt, wird erst gerollt und gewartet
  async tap(sel){
   let at;
   // Die Tastatur fährt erst kurz nach dem Wählen oder Verlassen eines Felds ein oder aus. Bis dahin träfe der Finger sie statt der Seite
   const typing=await run(()=>/^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName));
   const settled=async()=>/mInputShown=true/.test(await sh('dumpsys input_method'))===typing;
   if(!await settled()){for(let i=0;i<15&&!await settled();i++)await sleep(200);await sleep(500)}
   await expect(async()=>{
    const spot=()=>run(s=>{
     const e=document.querySelector(s);
     if(!e||!e.getClientRects().length)return null;
     let r=e.getBoundingClientRect();
     if(r.top<60||r.bottom>innerHeight-90){e.scrollIntoView({block:'center'});r=e.getBoundingClientRect()}
     // So alte Fassungen melden screenY immer als 0, obwohl die Seite unter der 24 Punkte hohen Statusleiste beginnt
     const x=r.left+r.width/2,y=r.top+r.height/2,top=document.elementFromPoint(x,y);
     return{x:Math.round((x+screenX)*devicePixelRatio),y:Math.round((y+(screenY||24))*devicePixelRatio),free:!!top&&(e.contains(top)||top.contains(e))};
    },sel);
    const a=await spot();await sleep(250);at=await spot();
    expect(at,sel).toBeTruthy();expect(at.free,sel+' ist verdeckt').toBe(true);expect(at).toEqual(a);
   }).toPass({timeout:2e4});
   await run(()=>{window.hit=null;addEventListener('touchstart',e=>{window.hit=e.target},{capture:true,once:true})});
   await sh(`input tap ${at.x} ${at.y}`);
   // Trifft der Finger etwas anderes, hat sich die Seite dazwischen verschoben. Manche Knöpfe tauschen ihr Symbol beim Tippen aus
   const got=await run(s=>{const e=document.querySelector(s),h=window.hit;return!h||!e||!h.isConnected||e.contains(h)||h.contains(e)?'':`${h.tagName}#${h.id} statt ${s}, scrollY ${scrollY}, screenY ${screenY}, innerHeight ${innerHeight}`},sel);
   if(await run(()=>window.hit===null)){await sleep(1000);if(await run(()=>window.hit===null))throw Error('Fingertipp auf '+sel+' kam nicht auf der Seite an '+JSON.stringify(at))}
   if(got)throw Error('Fingertipp traf '+got+' '+JSON.stringify(at));
  },
  close(){stop=true;ws.close()}
 };
 await send('Runtime.enable');
 await p.ready();
 return p;
}
// Schließt das Anmelde-Fenster wie ein Nutzer ohne Konto
async function skip(p){if(await p.visible('#signin')){await p.tap('#signskip');await p.see('#signin',false)}}
async function open({signin}={}){
 if(page)page.close();
 page=null;
 await sh(`am force-stop ${PKG}`);
 // Direkt nach dem Hochfahren nimmt Android 9 den Startbefehl manchmal nicht an oder meldet „ok“, ohne die App zu starten. Dann noch einmal.
 // Ein Absturz der App zählt nicht dazu und lässt den Test sofort fehlschlagen
 const crashes=async()=>(await sh('logcat -d -b crash')).split('Process: '+PKG).length,before=await crashes();
 let runs=false;
 for(const end=Date.now()+6e4;!runs&&Date.now()<end;){
  if((await sh(`am start -W -n ${PKG}/.MainActivity`)).includes('Status: ok'))for(let i=0;i<10&&!runs;i++){await sleep(500);runs=/^\d+$/.test(await sh(`pidof ${PKG}`))}
  if(await crashes()>before)throw Error('Die App ist beim Start abgestürzt');
  if(!runs){console.log('Android hat die App nicht gestartet, neuer Versuch');await sleep(1000)}
 }
 expect(runs,'App läuft nach dem Start').toBe(true);
 page=await connect();
 if(!signin)await skip(page);
 return page;
}
const net=async on=>{for(const x of['wifi','data'])await sh(`svc ${x} ${on?'enable':'disable'}`)};
// Startet ohne Internet, bis die Dienste nachgebaut sind: Das echte Firebase würde das Testkonto abmelden
async function openSimulated(services,{signin}={}){
 await net(false);
 try{
  const p=await open({signin});
  await simulate(p.context,p,services);
  await p.intercept();
 }finally{await net(true)}
 await expect.poll(()=>page.run(()=>navigator.onLine),{timeout:3e4}).toBe(true);
 await page.reload();
 if(!signin)await skip(page);
 return page;
}
const back=()=>sh('input keyevent 4');
// Tippt in einem Dialog von Android auf das Element mit dieser Kennung. Die Hilfs-App von Playwright findet es auf Android 9 nicht zuverlässig
async function tapDialog(id,before){
 let m;
 await expect(async()=>{
  await sh('rm -f /sdcard/dialog.xml; uiautomator dump /sdcard/dialog.xml');
  m=(await sh('cat /sdcard/dialog.xml')).match(new RegExp('resource-id="'+id+'"[^>]*bounds="\\[(\\d+),(\\d+)\\]\\[(\\d+),(\\d+)\\]"'));
  expect(m,id+' im Dialog').toBeTruthy();
 }).toPass({timeout:6e4});
 if(before)await before();
 await sh(`input tap ${(+m[1]+ +m[3])>>1} ${(+m[2]+ +m[4])>>1}`);
}
const front=async()=>(await sh('dumpsys activity activities | grep -m1 mResumedActivity')).includes(PKG);

test.beforeAll(async()=>{
 [dev]=await _android.devices();
 if(!dev)throw Error('Kein Android-Gerät gefunden (adb devices)');
 dev.setDefaultTimeout(3e4);
 await sh(`pm uninstall ${PKG}`);
 await dev.installApk(APK);
 await expect.poll(()=>sh(`pm path ${PKG}`),{timeout:6e4,message:'App ist installiert'}).toContain('package:');
});
test.beforeEach(()=>sh(`pm clear ${PKG}`));
test.afterEach(async({},info)=>{
 if(info.status!==info.expectedStatus)await shot('fehler-'+info.title.slice(0,20).replace(/\W+/g,'-')).catch(()=>{});
 if(info.status!==info.expectedStatus)console.log(await sh(`logcat -d -v time | grep -iE "lh0lz|AndroidRuntime|webview|chromium|am_|ActivityManager" | grep -v ' at ' | tail -60`).catch(String));
 if(page)page.close();
 page=null;
});
test.afterAll(()=>dev&&dev.close());

test('startet vollständig, alle Hauptknöpfe reagieren auf Fingertipps',async()=>{
 const p=await open();
 const ua=await p.run(()=>navigator.userAgent);
 console.log('Android '+await sh('getprop ro.build.version.release')+', '+ua);
 // Läuft der Test einmal mit einem neueren Browser-Teil, prüft er nicht mehr, was er soll
 expect(+ua.match(/Chrome\/(\d+)/)[1]).toBeLessThan(80);
 expect(await p.run(()=>document.getElementById('startfail'))).toBeNull();
 await p.see('#settingsview');
 await shot('alt-start');
 await p.tap('#homebtn');await p.see('#homeview');
 await p.tap('#watchbtn');await p.see('#watchview');
 await shot('alt-watchlist');
 await p.tap('#setbtn');await p.see('#settingsview');
 await p.tap('#homebtn');await p.see('#homeview');
 await p.tap('#addbtn');await p.see('#modal');
 await sleep(1500);
 await shot('alt-position');
 await p.tap('#cancel');await p.see('#modal',false);
 // Zurück-Taste: erst zur Startseite, dann aus der App
 await p.tap('#setbtn');await p.see('#settingsview');
 await back();await p.see('#homeview');
 expect(await front()).toBe(true);
 await back();
 await expect.poll(front).toBe(false);
 expect(p.errors).toEqual([]);
});
test('Dunkel ohne eigene Wahl wie bisher, Hell lässt sich festlegen und bleibt nach dem Neustart',async()=>{
 let p=await open();
 const dark=()=>p.run(()=>document.documentElement.classList.contains('dark')+' '+getComputedStyle(document.body).backgroundColor);
 expect(await dark()).toBe('true rgb(0, 0, 0)');
 await p.tap('#farbe button:nth-child(2)');
 await expect.poll(dark).toBe('false rgb(237, 240, 243)');
 await sleep(6000);
 p=await open();
 expect(await dark()).toBe('false rgb(237, 240, 243)');
 await shot('alt-hell');
 expect(p.errors).toEqual([]);
});
test('Ganzer Ablauf: Zugang, Position, Konto, Neustart, Chart, Verkauf, Dividende, Watchlist, Sicherung',async()=>{
 const services={accounts:new Map(),problems:[]};
 let p=await openSimulated(services);
 await p.fill('#keys [name=key]',KEYS.key);
 await p.fill('#keys [name=secret]',KEYS.secret);
 await p.tap('#keys button');
 await p.see('#homeview');
 await p.tap('#addbtn');await p.see('#modal');
 await p.tap('#add [name=sym]');
 await sh('input text AAPL');
 await expect.poll(()=>p.run(()=>document.querySelector('#add [name=sym]').value)).toBe('AAPL');
 await p.tap('#add [name=qty]');
 await sh('input text 2,5');
 await expect.poll(()=>p.run(()=>document.querySelector('#add [name=qty]').value)).toBe('2,5');
 await p.fill('#add [name=buy]','80');
 await p.tap('#add button');
 await p.see('#modal',false);
 // 2,5 Stück zu 200 $ und Kurs 0,5 sind 250 €
 await p.has('#total','250,00');
 await p.tap('#setbtn');
 await p.fill('#login [name=email]','test@example.com');
 await p.fill('#login [name=pw]','geheim-123');
 await p.tap('#signup');
 await p.has('#acctstate','Abgeglichen um');
 const uid=(await p.local('acct')).uid,qty=async()=>(await stored(uid)).filter(x=>x.sym).map(x=>x.qty);
 expect(await qty()).toEqual([2.5]);
 await shot('alt-konto');
 // Android schreibt den Speicher verzögert auf die Platte
 await sleep(6000);
 expect(p.errors).toEqual([]);

 p=await openSimulated(services);
 await p.has('#total','250,00');
 await shot('alt-depot');
 await p.tap('#list .pick');
 await p.see('#chartview');
 await expect.poll(()=>p.run(()=>bars.length)).toBeGreaterThan(0);
 const count=await p.run(()=>document.querySelectorAll('#tfs button').length);
 for(let i=1;i<=count;i++){
  await p.tap(`#tfs button:nth-child(${i})`);
  await expect.poll(()=>p.run(i=>document.querySelector(`#tfs button:nth-child(${i})`).getAttribute('aria-pressed'),i)).toBe('true');
  await p.see('#cmsg',false);
 }
 const line=await p.run(()=>lineMode);
 await p.tap('#mode');
 await expect.poll(()=>p.run(()=>lineMode)).toBe(!line);
 await p.run(()=>scrollTo(0,0));
 await sleep(1000);
 await shot('alt-aktie');

 await p.tap('#actEdit');await p.see('#eform');
 await p.fill('#eform [name=qty]','3');
 await p.tap('#eform button');
 await expect.poll(qty).toEqual([3]);
 await p.tap('#actSell');await p.see('#sform');
 await p.fill('#sform [name=qty]','2');
 await p.fill('#sform [name=price]','100');
 await p.run(()=>scrollTo(0,0));await sleep(500);
 await shot('alt-verkauf');
 await p.tap('#sform>button');
 await expect.poll(qty).toEqual([1]);
 await p.tap('#actDiv');await p.see('#dform');
 await p.fill('#dform [name=amount]','5');
 await p.tap('#dform>button');
 await p.see('#dform',false);
 await p.tap('#actWatch');
 await expect.poll(async()=>(await p.local('watch')||[]).map(w=>w.sym)).toEqual(['AAPL']);
 await p.tap('#homebtn');await p.see('#homeview');
 await p.has('#total','100,00');
 await p.see('#salebox');
 await p.tap('#eyebtn');
 // Verborgene Beträge werden unscharf gezeichnet
 await p.see('#total .bl');
 await p.tap('#eyebtn');
 await p.see('#total .bl',false);
 await p.tap('#watchbtn');
 await p.has('#wlist','Apple');
 await p.tap('#wlist .pick');
 await p.see('#chartview');

 // Live-Kurs: 300 $ sind 150 €
 await p.tap('#homebtn');
 await p.see('#homeview');
 // Der regelmäßige Abruf alle 30 Sekunden liefert sonst mit neuerer Uhrzeit wieder 200 $ und überschreibt den Live-Kurs zu Recht
 p.market.stocks.AAPL.at=new Date(Date.now()-6e4).toISOString();
 p.push('AAPL',300);
 await p.has('#total','150,00');

 // Sicherung über den Speicherdialog von Android
 await p.tap('#setbtn');
 await p.tap('#bksave');
 await tapDialog('android:id/button1',()=>shot('alt-speicherdialog'));
 await p.has('#bkmsg','Sicherung gespeichert.');
 const file=await sh('find /sdcard/ -name "depot-sicherung-*.json" 2>/dev/null | head -1'),text=await sh(`cat "${file}"`);
 expect(JSON.parse(text).data.pos[0].sym).toBe('AAPL');
 // Einlesen mit derselben Datei; die Dateiauswahl von Android selbst prüft app.spec.js
 await p.run(t=>{restoreBackup(new File([t],'s.json')).catch(e=>{window.failed=String(e)})},text);
 await p.see('#ask');
 await p.tap('#aska');
 await p.has('#bkmsg','Wiederhergestellt: 1 Position');
 await shot('alt-wiederhergestellt');
 expect(p.errors).toEqual([]);
 expect(services.problems).toEqual([]);
});
test('Simulation rechnet im Hintergrund und zeigt den Fächer',async()=>{
 const w=world(),scale=a=>{const k=200/a[a.length-1][1];return a.map(([d,c])=>[d,c*k])},aapl={total:scale(w.total),price:scale(w.price)};
 const p=await openSimulated({market:{rate:.5,fx:w.fx,stocks:{AAPL:{name:'Apple Inc.',price:200,prev:190}},daily:{AAPL:aapl,SPY:{total:w.index,price:w.index}}}});
 await p.run((keys,pos)=>{localStorage.setItem('keys',JSON.stringify(keys));localStorage.setItem('pos',JSON.stringify(pos))},KEYS,[{sym:'AAPL',name:'Apple Inc.',qty:10,buy:80,target:120}]);
 await p.reload();await skip(p);
 await p.has('#total','000,00');
 // Marktvergleich: ohne Verlauf nur der Hinweis, die Kurse dafür sind aber geladen
 await p.tap('#hm button:nth-child(3)');await p.has('#hnote','mindestens zwei Börsentage');
 await p.tap('#toolbtn');await p.see('#toolsview');
 await p.has('#drout','Größter Rückgang');
 await shot('alt-risikoprofil');
 // Klumpenrisiko braucht zwei Positionen
 await p.run(()=>{price.SPY=100;pos=[pos[0],{sym:'SPY',name:'ETF auf den S&P 500',qty:5,buy:50}];render()});
 await p.see('#clout');await p.has('#clmain','Deine 2 Aktien streuen');
 // Stresstest mit eigenem Szenario, denn die nachgebauten Kurse reichen nicht sicher bis 2020 zurück
 await p.run(()=>[...document.querySelectorAll('#stpick button')].pop().click());
 await p.see('#stout');await p.has('#stres','S&P 500: −20 %');
 await p.run(()=>{pos=[pos[0]];render()});
 await p.tap('#toolsim summary');await p.tap('#toollist button');
 await p.see('#simout');
 await p.has('#siminfo','Kursziel');
 expect(await p.run(()=>!!simWorker)).toBe(true);
 await p.run(()=>{window.simStart=performance.now();window.simTook=0;new MutationObserver(()=>{if(!window.simTook&&!document.getElementById('simout').hidden)window.simTook=performance.now()-window.simStart}).observe(document.getElementById('simout'),{attributes:true});document.querySelector('#sims button:nth-child(1)').click()});
 await expect.poll(()=>p.run(()=>window.simTook)).toBeGreaterThan(0);
 console.log('Simulation auf Android 9: '+Math.round(await p.run(()=>window.simTook))+' ms');
 await shot('alt-simulation');
 await p.tap('#simbtn');await p.see('#wrap');
 await back();await p.see('#toolsview');
 await p.tap('#toolprogbtn');await p.see('#progout');
 await p.has('#proginfo','€');
 await shot('alt-prognose');
 await p.tap('#homebtn');await p.tap('#addbtn');await p.see('#modal');
 await p.fill('#add [name=sym]','AAPL');await p.fill('#add [name=qty]','5');
 await p.see('#buyout');
 await p.has('#buyinfo','%');
 await shot('alt-kaufvorschau');
 expect(p.errors).toEqual([]);
});

test('Ohne Internet: Daten bleiben und die App reagiert',async()=>{
 let p=await open();
 await p.run(()=>localStorage.setItem('pos',JSON.stringify([{sym:'AAPL',name:'Apple Inc.',qty:10,buy:80}])));
 await sleep(6000);
 await net(false);
 try{
  p=await open();
  await p.tap('#homebtn');
  await p.has('#list','Apple');
  await p.tap('#setbtn');await p.see('#settingsview');
  expect(p.errors).toEqual([]);
 }finally{await net(true)}
});
test('Anmelde-Fenster: anmelden mit Fingertipps, danach bleibt es weg; Zurück-Taste führt ohne Konto weiter',async()=>{
 const services={accounts:new Map(),problems:[]};
 let p=await openSimulated(services,{signin:true});
 await p.see('#signin');
 await sleep(1000);
 await shot('alt-anmeldung');
 await back();
 await p.see('#signin',false);
 expect(await front()).toBe(true);

 p=await openSimulated(services,{signin:true});
 await p.see('#signin');
 await p.tap('#login [name=email]');
 await sh('input text fenster@example.com');
 await expect.poll(()=>p.run(()=>document.querySelector('#login [name=email]').value)).toBe('fenster@example.com');
 await p.tap('#login [name=pw]');
 await sh('input text geheim-123');
 await expect.poll(()=>p.run(()=>document.querySelector('#login [name=pw]').value)).toBe('geheim-123');
 await shot('alt-anmeldung-tastatur');
 await p.tap('#signup');
 await p.see('#signin',false);
 await p.has('#acctstate','Abgeglichen um');
 await sleep(6000);

 p=await openSimulated(services,{signin:true});
 await p.has('#acctmail','fenster@example.com');
 expect(await p.visible('#signin')).toBe(false);
 expect(p.errors).toEqual([]);
 expect(services.problems).toEqual([]);
});
