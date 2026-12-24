// Gebaut mit „npm run neu“ aus sw.js, nicht von Hand ändern.
// Service Worker: startet die App auch ohne Internet.
// Grundsatz: Mit Internet gilt immer der Stand vom Server, die Kopie im Cache ist nur der Ersatz bei Ausfall oder sehr langsamem Netz.
// Deshalb muss bei einem Release hier nichts hochgezählt werden.
// Im Cache liegen nur die unten genannten Dateien der App. Anfragen an Alpaca, Firebase, Wechselkurs und Logos laufen am Service Worker vorbei.
// Zum Abschalten sw.js nicht löschen (Geräte behielten die alte Fassung), sondern durch eine ersetzen, die registration.unregister() aufruft.
const CACHE='depot-neu-1';
const HOME=new URL('./',self.registration.scope).href,ROOT=new URL('../',HOME).href;
const EXTRAS=['manifest.webmanifest','../icon-180.png','../icon-192.png','../icon-512.png'].map(f=>new URL(f,HOME).href);
const WAIT=4000;
// no-cache: beim Server nachfragen, statt die bis zu 10 Minuten alte Kopie aus dem Browser-Cache zu nehmen
const fresh=url=>fetch(url,{cache:'no-cache',redirect:'manual'});
const isLib=url=>url.startsWith(ROOT)&&/^[\w.-]+\.js$/.test(url.slice(ROOT.length))&&url!==new URL('sw.js',ROOT).href;

// Eine neue Startseite ersetzt die alte erst, wenn auch ihre Skripte im Cache liegen. So passen beide offline immer zusammen.
async function keepHome(res){
 const html=await res.clone().text(),c=await caches.open(CACHE);
 const libs=[...html.matchAll(/<script[^>]*\ssrc="([^"]+)"/g)].map(m=>new URL(m[1],HOME).href).filter(isLib);
 for(const u of libs)if(!await c.match(u)){
  const r=await fresh(u);
  if(!r.ok)throw Error(u+': '+r.status);
  await c.put(u,r);
 }
 await c.put(HOME,res);
 for(const k of await c.keys())if(isLib(k.url)&&!libs.includes(k.url))await c.delete(k);
}
async function install(){
 const r=await fresh(HOME);
 if(!r.ok)throw Error('Startseite: '+r.status);
 await keepHome(r);
 const c=await caches.open(CACHE);
 await Promise.all(EXTRAS.map(async u=>{const x=await fresh(u);if(x.ok)await c.put(u,x)}));
}
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(install())});
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 for(const k of await caches.keys())if(k.startsWith('depot-neu-')&&k!==CACHE)await caches.delete(k);
 await self.clients.claim();
})()));

// Erst der Server, sonst die Kopie. Kommt die Antwort zu spät, liegt sie trotzdem für den nächsten Start bereit.
function serverFirst(e,key,keep){
 const net=fresh(key),copy=caches.match(key,{cacheName:CACHE});
 e.waitUntil(net.then(r=>r.ok?keep(r.clone()):0).catch(()=>{}));
 const late=new Promise(ok=>setTimeout(ok,WAIT));
 return(async()=>{
  const old=await copy;
  if(!old)return net;
  const r=await Promise.race([net.catch(()=>null),late]);
  return r&&r.status<500?r:old;
 })();
}
self.addEventListener('fetch',e=>{
 const url=e.request.url.split(/[?#]/)[0];
 if(e.request.method!=='GET'||!url.startsWith(ROOT))return;
 if(e.request.mode==='navigate'){
  if(url===HOME||url===HOME+'index.html')e.respondWith(serverFirst(e,HOME,keepHome));
 }else if(isLib(url)){
  // Der Dateiname enthält die Version der Bibliothek, der Inhalt ändert sich also nicht
  e.respondWith(caches.match(url,{cacheName:CACHE}).then(r=>r||fetch(e.request)));
 }else if(EXTRAS.includes(url)){
  e.respondWith(serverFirst(e,url,async r=>(await caches.open(CACHE)).put(url,r)));
 }
});
