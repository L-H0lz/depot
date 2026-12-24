// Offline-Start (sw.js) und zuletzt gespeicherte Kurse
const {test:base,expect,local,NEU,FILE}=require('./helpers');
const http=require('http'),fs=require('fs'),path=require('path'),{createHash}=require('crypto');
const ROOT=path.join(__dirname,'..'),read=f=>fs.readFileSync(path.join(ROOT,f),'utf8');
const DIR=NEU?'neu/':'';
const LIB=read(FILE).match(/<script src="(?:\.\.\/)?(lightweight[^"]+)"/)[1];
const version=n=>read(FILE).replace('<title>Depot</title>',`<title>V${n}</title>`);
const TYPES={'.html':'text/html; charset=utf-8','.js':'text/javascript','.png':'image/png','.webmanifest':'application/manifest+json','.woff2':'font/woff2'};
const AAPL={sym:'AAPL',name:'Apple Inc.',qty:10,buy:80};

// Server wie GitHub Pages (Unterordner, 10 Minuten Browser-Cache, ETag), dessen Dateien sich im Test austauschen lassen
const test=base.extend({
 site:async({browser},use)=>{
  const site={files:{},delay:0,status:0,redirect:''};
  const server=http.createServer((req,res)=>setTimeout(()=>{
   const f=req.url.split('?')[0].replace('/depot/','').replace(/(^|\/)$/,'$1index.html'),file=path.join(ROOT,f);
   if(site.redirect){res.writeHead(301,{location:site.redirect});return res.end()}
   if(site.status){res.writeHead(site.status);return res.end()}
   const body=site.files[f]??(fs.existsSync(file)?fs.readFileSync(file):null);
   if(body===null){res.writeHead(404);return res.end()}
   const etag='"'+createHash('md5').update(body).digest('hex')+'"',head={etag,'cache-control':'max-age=600','content-type':TYPES[path.extname(f)]||'text/plain'};
   if(req.headers['if-none-match']===etag){res.writeHead(304,head);return res.end()}
   res.writeHead(200,head);res.end(body);
  },site.delay));
  const listen=port=>new Promise(ok=>server.listen(port,'127.0.0.1',ok));
  await listen(0);
  const port=server.address().port,context=await browser.newContext();
  site.url=`http://127.0.0.1:${port}/depot/${NEU?'neu/':''}`;
  site.stop=()=>new Promise(ok=>{server.close(ok);server.closeAllConnections()});
  site.start=()=>listen(port);
  // Kein context.route: Es schaltet den Browser-Cache ab, und genau der darf neue Versionen nicht aufhalten
  await context.addInitScript(()=>{
   localStorage.keys??='{"key":"GEHEIM","secret":"GEHEIM"}';
   const real=fetch;
   window.fetch=(u,o)=>new URL(u,location).origin===location.origin?real(u,o):Promise.reject(TypeError('gesperrt'));
   window.WebSocket=class{close(){}send(){}};
  });
  // Öffnet die App neu, prüft die angezeigte Version und schließt sie wieder
  site.expectVersion=async(v,then,missing)=>{
   const page=await context.newPage(),errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await page.goto(site.url);
   expect(await page.title()).toBe('V'+v);
   if(missing)expect(errors.join()).toContain(missing);else expect(errors).toEqual([]);
   await then?.(page);
   await page.close();
  };
  site.install=async v=>{site.files[FILE]=version(v);await site.expectVersion(v,p=>p.evaluate(()=>navigator.serviceWorker.ready.then(()=>{})))};
  await use(site);
  await context.close();
  if(server.listening)await site.stop();
 }
});
const cached=page=>page.evaluate(async()=>{
 const out={};
 for(const n of await caches.keys()){const c=await caches.open(n);for(const r of await c.keys())out[r.url]=await(await c.match(r)).text()}
 return out;
});
// Wartet, bis die neue Startseite für den Offline-Start gespeichert ist
const keeps=v=>page=>expect.poll(async()=>Object.values(await cached(page)).some(t=>t.includes(`<title>V${v}</title>`))).toBe(true);

test('Jede neue Version kommt sofort an und startet danach auch offline',async({site})=>{
 await site.install(1);
 for(const v of [2,3]){site.files[FILE]=version(v);await site.expectVersion(v,keeps(v))}
 await site.stop();
 await site.expectVersion(3);
});

test('Langsames Netz: erst die gespeicherte Version, beim nächsten Start die neue',async({site})=>{
 await site.install(1);
 site.files[FILE]=version(2);site.delay=6000;
 await site.expectVersion(1,keeps(2));
 site.delay=0;
 await site.stop();
 await site.expectVersion(2);
});

test('Serverfehler: die gespeicherte Version startet',async({site})=>{
 await site.install(1);
 site.status=503;
 await site.expectVersion(1);
});

test('Startseite und Chart-Bibliothek wechseln nur gemeinsam',async({site})=>{
 await site.install(1);
 site.files[FILE]=version(2).replace(LIB,'neue-bibliothek.js');
 // Die neue Bibliothek fehlt noch auf dem Server: offline bleibt der alte, vollständige Stand
 await site.expectVersion(2,null,'LightweightCharts');
 await site.stop();await site.expectVersion(1);await site.start();
 site.files['neue-bibliothek.js']=read(LIB);
 await site.expectVersion(2,keeps(2));
 await site.stop();await site.expectVersion(2);
});

test('Im Cache liegen nur Dateien der App und keine Schlüssel',async({site})=>{
 await site.install(1);
 await site.expectVersion(1,async page=>{
  const c=await cached(page);
  expect(Object.keys(c).map(u=>u.split('/depot/')[1]).sort()).toEqual([DIR,LIB,'start-1.js','handy-2.js','simulation-4.js','icon-180.png','icon-192.png','icon-512.png',DIR+'manifest.webmanifest',...(NEU?[]:['inter-tight-5.woff2'])].sort());
  expect(JSON.stringify(c)).not.toContain('GEHEIM');
 });
});

test('Ein geänderter Service Worker löst den alten ab',async({site})=>{
 await site.install(1);
 const next=read(DIR+'sw.js').replace(/depot-(app|neu)-\d+/,'depot-$1-neu');
 site.files[DIR+'sw.js']=next;
 await site.expectVersion(1,page=>expect.poll(()=>page.evaluate(()=>caches.keys())).toEqual([NEU?'depot-neu-neu':'depot-app-neu']));
});

test('Eine Weiterleitung auf eine andere Domain wird befolgt',async({site})=>{
 await site.install(1);
 const other=http.createServer((q,r)=>{r.setHeader('content-type','text/html');r.end('<title>Vneu</title>')});
 await new Promise(ok=>other.listen(0,'127.0.0.1',ok));
 site.redirect=`http://127.0.0.1:${other.address().port}/`;
 await site.expectVersion('neu');
 other.close();other.closeAllConnections();
});

test('Offline: letzte Kurse mit Uhrzeit, danach sofort wieder aktuelle',async({device})=>{
 const page=await device({serviceWorkers:'allow',storage:{pos:[AAPL]}}),total=page.locator('#total'),status=page.locator('#status');
 await expect(total).toHaveText('1.000,00 €');
 await page.evaluate(()=>navigator.serviceWorker.ready.then(()=>{}));
 await expect.poll(()=>local(page,'prices')).toMatchObject({AAPL:[200,190,expect.any(Number),expect.any(String)]});
 const hist=await local(page,'hist');
 page.net.offline=true;await page.context().setOffline(true);
 await page.reload();
 await expect(total).toHaveText('1.000,00 €');
 await expect(status).toHaveText(/^Keine Internetverbindung\. Letzter Kurs: .*\d\d:\d\d Uhr$/);
 // Gespeicherte Kurse sind keine neue Messung
 expect(await local(page,'hist')).toEqual(hist);
 page.market.stocks.AAPL.price=220;
 page.net.offline=false;await page.context().setOffline(false);
 await expect(total).toHaveText('1.100,00 €');
 await expect(status).not.toContainText('Keine Internetverbindung');
});

test('Ein gespeicherter Kurs von einem früheren Tag zeigt sein Datum statt „Heute“',async({device})=>{
 const page=await device({storage:{pos:[AAPL],rate:.5}});
 await expect(page.locator('#total')).toHaveText('1.000,00 €');
 page.net.offline=true;
 await page.addInitScript(()=>{localStorage.prices=JSON.stringify({AAPL:[180,170,Date.parse('2026-01-05T17:00:00Z')]})});
 await page.reload();
 await expect(page.locator('#total')).toHaveText('900,00 €');
 await expect(page.locator('#list')).toContainText('Kurs vom 05.01.');
 await expect(page.locator('#list')).not.toContainText('Heute');
});

for(const bad of ['kaputt','null','5','{"AAPL":7}','{"AAPL":["x",1,2]}'])test('Beschädigter Kursspeicher stört den Start nicht: '+bad,async({device})=>{
 const page=await device({storage:{pos:[AAPL]}});
 await page.addInitScript(v=>{localStorage.prices=v},bad);
 await page.reload();
 await expect(page.locator('#total')).toHaveText('1.000,00 €');
});
