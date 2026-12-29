// Gemeinsame Grundlage aller Tests: startet die App mit nachgebauten Diensten.
// Kein Test erreicht das Internet: unbekannte Adressen werden gesperrt und lassen den Test fehlschlagen.
const base=require('@playwright/test');
const {randomUUID}=require('crypto'),fs=require('fs'),path=require('path');
const {expect}=base;

const PROJECT='demo-depot';
const FIRESTORE=process.env.FIRESTORE_EMULATOR_HOST;
const KEYS={key:'TEST-KEY',secret:'TEST-SECRET'};
const CORS={'access-control-allow-origin':'*'};

// Wechselkurs 0,5: aus 200 $ werden glatte 100 €
const market=()=>({
 rate:.5,
 stocks:{
  AAPL:{name:'Apple Inc. Common Stock',price:200,prev:190},
  MSFT:{name:'Microsoft Corporation Common Stock',price:400,prev:410},
  TSLA:{name:'Tesla, Inc. Common Stock',price:300,prev:300}
 }
});

// Unsignierter Ausweis, den nur der Emulator annimmt
function tokenFor(uid){
 const enc=o=>Buffer.from(JSON.stringify(o)).toString('base64url'),now=Math.floor(Date.now()/1e3);
 return enc({alg:'none',typ:'JWT'})+'.'+enc({sub:uid,user_id:uid,aud:PROJECT,iss:'https://securetoken.google.com/'+PROJECT,iat:now,exp:now+3600})+'.';
}
const docPath=(uid,sub)=>'users/'+uid+(sub?'/data/'+sub:'');
// Direkter Zugriff auf den Emulator. who: Konto-Kennung, null = nicht angemeldet, 'admin' = an den Regeln vorbei
function firestore(who,method,path,{query='',body}={}){
 return fetch(`http://${FIRESTORE}/v1/projects/${PROJECT}/databases/(default)/documents/${path}${query}`,{
  method,
  headers:{...(who&&{Authorization:'Bearer '+(who==='admin'?'owner':tokenFor(who))}),...(body&&{'Content-Type':'application/json'})},
  body:body&&JSON.stringify(body)
 });
}
// Gespeicherter Inhalt eines Konto-Dokuments oder null
async function stored(uid,sub){
 const r=await firestore('admin','GET',docPath(uid,sub));
 if(r.status===404)return null;
 const f=(await r.json()).fields;
 return JSON.parse((sub?f.json:f.pos).stringValue);
}

function alpaca(url,headers,m){
 if(headers['apca-api-key-id']!==KEYS.key||headers['apca-api-secret-key']!==KEYS.secret)return[401,{message:'forbidden'}];
 const p=url.pathname,list=()=>url.searchParams.get('symbols').split(',');
 if(p==='/v2/clock')return[200,m.clock||{is_open:true,next_open:'2030-01-02T14:30:00Z',next_close:'2030-01-02T21:00:00Z'}];
 if(p==='/v2/assets')return[200,Object.entries(m.stocks).map(([symbol,s])=>({symbol,name:s.name,tradable:true,exchange:'NASDAQ'}))];
 if(p.startsWith('/v2/assets/')){const s=m.stocks[p.slice(11)];return s?[200,{name:s.name}]:[404,{message:'asset not found'}]}
 // Splits: market.splits=[{symbol,old_rate,new_rate,ex_date}], market.splitStatus=403 lehnt die Abfrage ab
 if(p==='/v1/corporate-actions'){
  if(m.splitStatus)return[m.splitStatus,{message:'forbidden'}];
  const of=f=>(m.splits||[]).filter(x=>list().includes(x.symbol)&&f(x));
  return[200,{corporate_actions:{forward_splits:of(x=>x.new_rate>x.old_rate),reverse_splits:of(x=>x.new_rate<x.old_rate)},next_page_token:null}];
 }
 if(p==='/v2/stocks/snapshots')return[200,Object.fromEntries(list().filter(s=>m.stocks[s]).map(s=>[s,{latestTrade:{p:m.stocks[s].price,t:m.stocks[s].at||new Date().toISOString()},prevDailyBar:{c:m.stocks[s].prev,t:m.stocks[s].prevAt||new Date().toISOString()}}]))];
 if(p==='/v2/stocks/bars'){
  // Tageskurse für die Simulation: market.daily={AAPL:{total:[[Tag,Kurs]],price:[…]}}, market.sipStatus=403 sperrt die Kurse aller Börsen
  if(url.searchParams.get('timeframe')==='1Day'&&m.daily){
   if(m.sipStatus&&url.searchParams.get('feed')==='sip')return[m.sipStatus,{message:'subscription does not permit querying recent SIP data'}];
   const kind=url.searchParams.get('adjustment')==='all'?'total':'price',from=url.searchParams.get('start');
   return[200,{bars:Object.fromEntries(list().filter(s=>m.daily[s]).map(s=>[s,m.daily[s][kind].filter(x=>x[0]>=from).map(([d,c])=>({t:d+'T05:00:00Z',o:c,h:c,l:c,c,v:100}))])),next_page_token:null}];
  }
  return[200,{bars:{},next_page_token:null}];
 }
 const bars=p.match(/^\/v2\/stocks\/([A-Z.]+)\/bars$/);
 if(bars){
  const s=m.stocks[bars[1]],t0=Math.floor(Date.now()/3e5)*3e5;
  return[200,{bars:s?Array.from({length:20},(_,i)=>({t:new Date(t0-i*3e5).toISOString(),o:s.price,h:s.price+1,l:s.price-1,c:s.price,v:100})):[]}];
 }
}

// Startseite mit einer anderen Kursquelle: Nur der Skriptblock „quelle“ wird ersetzt, alles andere bleibt die echte App.
const SOURCE=/<script id="quelle">[\s\S]*?<\/script>/;
const appHtml=()=>fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
function withSource(createSource){
 const html=appHtml();
 if(!SOURCE.test(html))throw Error('Skriptblock „quelle“ fehlt in index.html');
 return html.replace(SOURCE,()=>'<script>const createSource='+createSource+';</script>');
}

// Reicht einen Abruf der App unverändert an den Emulator weiter
async function forward(url,req){
 const path=url.pathname.replace(/projects\/[^/]+/,'projects/'+PROJECT),at=url.searchParams.get('currentDocument.updateTime');
 const send=async(p,method,body)=>{
  const r=await fetch('http://'+FIRESTORE+p,{method,headers:{Authorization:req.headers().authorization||'','Content-Type':'application/json'},body:body||undefined});
  return[r.status,await r.json()];
 };
 if(req.method()!=='PATCH'||!at)return send(path+url.search,req.method(),req.postData());
 // Der Emulator versteht updateTime in der Adresse nicht (er vergleicht immer mit 0), anders als das echte Firestore.
 // Darum dieselbe Bedingung über den gleichwertigen Aufruf commit prüfen.
 const name=decodeURIComponent(path.slice(4)),fields=JSON.parse(req.postData()).fields;
 const [status,j]=await send(path.replace(/\/documents\/.*/,'/documents:commit'),'POST',JSON.stringify({writes:[{update:{name,fields},currentDocument:{updateTime:at}}]}));
 return[status,status===200?{name,fields,updateTime:j.writeResults[0].updateTime}:j];
}

// Konten: gelten für alle Geräte eines Tests
function identity(url,body,accounts){
 const session=(email,a)=>({localId:a.uid,email,idToken:tokenFor(a.uid),refreshToken:'refresh-'+a.uid,expiresIn:'3600'});
 const fail=message=>[400,{error:{code:400,message}}];
 if(url.hostname==='securetoken.googleapis.com'){
  const uid=new URLSearchParams(body).get('refresh_token').slice(8);
  return[...accounts.values()].some(a=>a.uid===uid)?[200,{id_token:tokenFor(uid),refresh_token:'refresh-'+uid,expires_in:'3600'}]:fail('USER_NOT_FOUND');
 }
 const j=JSON.parse(body),a=accounts.get(j.email),mine=()=>{const {sub}=JSON.parse(Buffer.from(j.idToken.split('.')[1],'base64url'));return[...accounts].find(x=>x[1].uid===sub)};
 switch(url.pathname.split(':')[1]){
  case 'signUp':
   if(a)return fail('EMAIL_EXISTS');
   // Wie Firebase mit Passwortrichtlinie, nur auf Wunsch des Tests
   if(accounts.strict&&!/^(?=.*[A-Z])(?=.*[a-z])(?=.*\d)(?=.*[!?._-]).{8,}$/.test(j.password))return fail('PASSWORD_DOES_NOT_MEET_REQUIREMENTS : Missing password requirements: [Password must contain an upper case character]');
   accounts.set(j.email,{uid:'u'+randomUUID(),password:j.password});
   return[200,session(j.email,accounts.get(j.email))];
  case 'signInWithPassword':return a&&a.password===j.password?[200,session(j.email,a)]:fail('INVALID_LOGIN_CREDENTIALS');
  case 'sendOobCode':
   if(j.requestType==='VERIFY_EMAIL'){const m=mine();accounts.checks=[...(accounts.checks||[]),m[0]];return[200,{email:m[0]}]}
   accounts.resets=[...(accounts.resets||[]),j.email];return[200,{email:j.email}];
  // Bestätigt ist eine Adresse, sobald der Test accounts.get(mail).verified setzt
  case 'lookup':{const m=mine();return m?[200,{users:[{email:m[0],emailVerified:!!m[1].verified}]}]:fail('USER_NOT_FOUND')}
  case 'delete':
   {const m=mine();if(m)accounts.delete(m[0])}
   return[200,{}];
 }
}

// Nachgebaute Handy-Seite: läuft in der Seite vor den Skripten der App und stellt bereit, was Capacitor dort einsetzt.
// phone.calls = Aufrufe an das Handy, phone.back() = Zurück-Taste, phone.pick/phone.fail steuern den Speicherdialog
function fakePhone(opt){
 const on={},phone=window.phone={calls:[],files:{},pick:true,fail:false,back:()=>on['App.backButton']({canGoBack:false}),pause:()=>on['App.pause'](),resume:()=>on['App.resume'](),night:false,turn:dark=>{phone.night=dark;on['Farbe.changed']({dark})},...opt};
 let name;
 window.Capacitor={
  isNativePlatform:()=>true,getPlatform:()=>'android',Plugins:{},
  addListener:(p,e,f)=>{on[p+'.'+e]=f;return{remove(){}}},
  nativePromise:async(p,m,a)=>{
   phone.calls.push(p+'.'+m);
   switch(p+'.'+m){
    case 'Datei.pick':name=a.name;return{picked:phone.pick};
    case 'Datei.write':if(phone.fail)throw Error('Speicher voll');phone.files[name]=a.text;return;
    case 'App.minimizeApp':case 'SystemBars.setStyle':return;
    case 'Farbe.set':phone.color=a.mode;return{dark:phone.night};
   }
   throw Error('Unbekannter Aufruf an das Handy: '+p+'.'+m);
  }
 };
}

// Baut für eine Seite alle Dienste nach. Auch für die echte App im Emulator (tests-android), dort danach neu laden.
async function simulate(context,page,{accounts=new Map(),problems=[],source,market:m=market()}={}){
 const net={offline:false};
 await context.route(u=>u.hostname!=='127.0.0.1'&&u.hostname!=='localhost',async route=>{
  const req=route.request(),url=new URL(req.url()),h=url.hostname;
  let res;
  if(net.offline)return route.abort('internetdisconnected');
  if(h==='img.logo.dev')return route.fulfill({path:path.join(__dirname,'..','icon-180.png'),headers:CORS});
  if(!source&&(h==='data.alpaca.markets'||h==='paper-api.alpaca.markets'))res=alpaca(url,req.headers(),m);
  else if(h==='api.frankfurter.dev'&&url.pathname.includes('..'))res=[200,{rates:Object.fromEntries((m.fx||[]).map(([d,r])=>[d,{EUR:r}]))}];
  else if(h==='api.frankfurter.dev')res=[200,{date:new Date().toISOString().slice(0,10),rates:{EUR:m.rate}}];
  else if(h==='identitytoolkit.googleapis.com'||h==='securetoken.googleapis.com')res=identity(url,req.postData(),accounts);
  else if(h==='firestore.googleapis.com'){
   if(!FIRESTORE)throw Error('Firestore-Emulator läuft nicht: bitte mit „npm test“ starten');
   res=await forward(url,req);
  }
  if(!res){problems.push('Nicht nachgebauter Abruf: '+req.method()+' '+url.origin+url.pathname);return route.abort()}
  return route.fulfill({status:res[0],json:res[1],headers:CORS});
 });
 if(source)await context.route(u=>u.hostname==='127.0.0.1'&&u.pathname==='/index.html',route=>route.fulfill({contentType:'text/html; charset=utf-8',body:withSource(source)}));
 // Live-Kurse: bestätigt Anmeldung und Aktien und bleibt danach still. page.push(kurs) schickt einen Kurs.
 let socket,trades=new Set();
 await context.routeWebSocket(/.*/,ws=>{
  if(source||new URL(ws.url()).hostname!=='stream.data.alpaca.markets'){problems.push('Nicht nachgebaute Live-Verbindung: '+ws.url());return ws.close()}
  socket=ws;
  trades=new Set();
  ws.onMessage(t=>{
   const j=JSON.parse(t);
   if(j.action==='auth')return ws.send(JSON.stringify([{T:'success',msg:'authenticated'}]));
   for(const s of j.trades||[])j.action==='subscribe'?trades.add(s):trades.delete(s);
   ws.send(JSON.stringify([{T:'subscription',trades:[...trades]}]));
  });
 });
 // WebKit meldet jeden Abruf, den ein Neuladen der Seite abbricht, zusätzlich als Seitenfehler, auch wenn die App ihn abfängt.
 // Playwright trennt den Text am Doppelpunkt der Adresse, vollständig steht er nur in stack.
 // Ein wirklich unerlaubter Abruf fällt trotzdem auf: Er steht oben als „Nicht nachgebauter Abruf“.
 page.on('pageerror',e=>{if(!/^Fetch API cannot load \S+ due to access control checks\.?$/.test(String(e.stack||e).split('\n')[0]))problems.push('Fehler in der App: '+(e.stack||e))});
 // Ruft die App eine Adresse auf, die in ihrer Content-Security-Policy fehlt, sperrt sie der Browser und meldet es nur in der Konsole
 // Browser vor Chromium 75 kennen script-src-attr nicht und melden das; der Rest der Regel gilt dort trotzdem
 page.on('console',m=>{if(m.type()==='error'&&/Content.Security.Policy/i.test(m.text())&&!/^Unrecognized Content-Security-Policy directive/.test(m.text()))problems.push('Vom Browser gesperrt: '+m.text())});
 // Meldungen (alert, confirm) landen in page.dialogs und werden bestätigt, solange page.accept true ist
 page.dialogs=[];page.accept=true;
 page.on('dialog',d=>{page.dialogs.push(d.message());return page.accept?d.accept():d.dismiss()});
 page.net=net;page.accounts=accounts;
 page.market=m;
 page.push=(sym,price)=>socket.send(JSON.stringify([{T:'t',S:sym,p:price,s:100,t:new Date().toISOString()}]));
 return problems;
}

// Mit ANDROID=1 laufen dieselben Tests in der gebauten App auf einem Android-Gerät (tests-android/alle.config.js).
// Das erste device() eines Tests ist dann das Handy, jedes weitere ein Browser.
const PKG='io.github.lh0lz.depot';
async function openPhone(phone){
 await phone.shell('am force-stop '+PKG);
 await phone.shell('pm clear '+PKG);
 await phone.shell('am start -W -n '+PKG+'/.MainActivity');
 const page=await (await phone.webView({pkg:PKG},{timeout:6e4})).page();
 await page.waitForLoadState();
 return page;
}
// Schreibt in der App mit, was bei einem Klick geschieht. Bleibt einer ohne Wirkung, zeigt das Protokoll, ob er ankam oder die Seite verrutschte
function recordClicks(){
 const log=window.__clicks=[],add=t=>{log.push(Math.round(performance.now())+' '+t);if(log.length>60)log.shift()};
 const name=e=>e.nodeType===1?e.tagName+'#'+e.id+(e.name?'['+e.name+']':''):'Seite';
 for(const k of['touchstart','mousedown','mouseup','click','submit','invalid','focusout'])addEventListener(k,e=>add(k+' '+name(e.target)+('clientY' in e?' y='+Math.round(e.clientY):'')),true);
 addEventListener('resize',()=>add('Fenster '+innerWidth+'x'+innerHeight));
 addEventListener('scroll',()=>add('gerollt '+Math.round(scrollY)),true);
 new PerformanceObserver(l=>l.getEntries().forEach(e=>add('verrutscht seit '+Math.round(e.startTime)+': '+e.sources.map(s=>(s.node?name(s.node):'?')+' '+Math.round(s.previousRect.y)+'>'+Math.round(s.currentRect.y)).join(', ')))).observe({type:'layout-shift',buffered:true});
}
// Diese Tests klicken mit der Maus: Schon beim Drücken verliert ein Feld den Fokus, die Bildschirmtastatur schließt sich, die Seite
// verrutscht, und das Loslassen trifft etwas anderes. Deshalb öffnen die Felder hier keine Tastatur. Die prüfen app.spec.js und alt.spec.js
// in tests-android/ mit echten Fingertipps. Abschalten im System hält nicht: Android schaltet sie von selbst wieder ein
function noKeyboard(){
 const quiet=()=>document.querySelectorAll('input:not([inputmode=none]),textarea:not([inputmode=none])').forEach(e=>e.setAttribute('inputmode','none'));
 new MutationObserver(quiet).observe(document,{childList:true,subtree:true});
}
// Eine offene Rückfrage liegt über dem Anmelde-Fenster und muss zuerst beantwortet werden
const skipSignin=page=>page.addLocatorHandler(page.locator('body:not(:has(#ask:not([hidden]))) #signskip'),b=>b.click());
const test=base.test.extend({
 phone:[async({},use)=>{
  if(!process.env.ANDROID)return use(null);
  const [d]=await base._android.devices();
  if(!d)throw Error('Kein Android-Gerät gefunden (adb devices)');
  await use(d);
  await d.close();
 },{scope:'worker'}],
 // Öffnet die App auf einem neuen „Gerät“ (eigener Browserspeicher).
 // serviceWorkers:'allow' nur für Tests, die den Offline-Start selbst prüfen.
 // native:true öffnet sie wie in der Handy-App, siehe fakePhone.
 // signin:true lässt dort das Anmelde-Fenster stehen, sonst tippt der Test auf „Ohne Konto weiter“, sobald es im Weg ist.
 // source: Funktion createSource einer anderen Kursquelle. Alpaca ist dann gesperrt: Jeder Abruf dorthin lässt den Test fehlschlagen.
 // storage: Anfangsbestand im localStorage, z. B. {pos:[…]}; keys:null = noch kein Alpaca-Zugang
 device:async({browser,phone},use,info)=>{
  const accounts=new Map(),contexts=[],problems=[];
  let free=!!phone,inApp;
  await use(async({storage={},source,keys=source?null:KEYS,market:m=market(),serviceWorkers='block',native,signin}={})=>{
   // Eine andere Kursquelle lässt sich nur auf der Webseite einsetzen, nicht in der fertig gebauten App: dann ein Browser
   const app=free&&!source&&await openPhone(phone);if(app)free=false;
   const context=app?app.context():await browser.newContext({serviceWorkers});
   if(!app)contexts.push(context);
   if(native)await context.addInitScript(fakePhone,native===true?{}:native);
   const page=app||await context.newPage();
   if(app){inApp=app;await app.addInitScript(recordClicks);await app.addInitScript(noKeyboard)}
   if(!signin)await skipSignin(page);
   await simulate(context,page,{accounts,problems,source,market:m});
   await(app?page.reload():page.goto('/index.html'));
   if(keys||Object.keys(storage).length){
    await page.evaluate(s=>{for(const k in s)localStorage.setItem(k,JSON.stringify(s[k]))},{...(keys&&{keys}),...storage});
    await page.reload();
   }
   return page;
  });
  if(inApp&&info.status!==info.expectedStatus)console.log('Meldungen: '+JSON.stringify(inApp.dialogs)+'\nKlicks:\n '+await inApp.evaluate(()=>__clicks.join('\n ')).catch(String));
  for(const c of contexts)await c.close();
  expect(problems).toEqual([]);
 }
});

const local=(page,key)=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
async function addPosition(page,sym,qty,buy){
 await page.locator('#addbtn').click();
 const f=page.locator('#add');
 await f.locator('[name=sym]').fill(sym);
 await f.locator('[name=qty]').fill(qty);
 await f.locator('[name=buy]').fill(buy);
 await f.getByRole('button',{name:'Position speichern'}).click();
}
// sym: Kürzel oder Anfang des Namens
const openPosition=(page,sym)=>page.locator(`#list [data-sym="${sym}"]`).or(page.locator('#list .row',{hasText:sym})).locator('.pick').click();
async function deletePosition(page,sym){await openPosition(page,sym);await page.locator('#actEdit').click();await page.locator('#actDel').click();await expect(page.locator('#homeview')).toBeVisible()}
// Meldet das Konto ab, die Daten bleiben auf dem Gerät
async function logout(page){
 await page.locator('#logout').click();
 await page.locator('#ask').getByRole('button',{name:'Abmelden, Daten behalten',exact:true}).click();
}
// Klickt button und liefert die Datei, die dabei gespeichert wird. In der echten App ersetzt dies den Speicherdialog von Android,
// den tests-android/app.spec.js mit dem Gerät prüft.
async function download(page,button){
 if(await page.evaluate(()=>!!window.Capacitor)){
  await page.evaluate(()=>{window.saved=null;handy.saveFile=async(name,text)=>{saved={name,text};return'gespeichert'}});
  await button.click();
  await expect.poll(()=>page.evaluate(()=>!!saved)).toBe(true);
  return page.evaluate(()=>saved);
 }
 const [d]=await Promise.all([page.waitForEvent('download'),button.click()]);
 return{name:d.suggestedFilename(),text:fs.readFileSync(await d.path(),'utf8')};
}

module.exports={logout,skipSignin,download,test,expect,simulate,KEYS,FIRESTORE,firestore,stored,docPath,local,appHtml,SOURCE,addPosition,openPosition,deletePosition};
