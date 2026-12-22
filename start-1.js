// Läuft als Erstes und darf nur ES5 benutzen, damit es auch auf sehr alten Browsern startet.
// Unterstützt wird ab Chromium 66 (Android 9 ohne Updates). Deshalb in allen App-Dateien kein ?., ??, ||= und kein CSS inset;
// flex mit gap braucht einen Ersatz (siehe @supports in index.html). tests/alte-browser.spec.js prüft das.
// Bei jeder Änderung einen neuen Dateinamen vergeben (start-2.js, …) und in index.html anpassen: sw.js liefert Skripte zuerst aus dem Cache.

// f(o), wenn o vorhanden ist, sonst undefined. Ersetzt o?.x, wenn o nur einmal ausgewertet werden darf
function opt(o,f){return o==null?undefined:f(o)}
// Ersetzt a??b
function nn(a,b){return a==null?b:a}

(function(){
 // Fehlende Funktionen älterer Browser
 function add(o,name,f){if(o&&!o[name])Object.defineProperty(o,name,{value:f,writable:true,configurable:true})}
 add(Object,'hasOwn',function(o,k){return Object.prototype.hasOwnProperty.call(o,k)});
 add(Object,'fromEntries',function(list){var o={};Array.from(list).forEach(function(e){o[e[0]]=e[1]});return o});
 add(Array.prototype,'flat',function(){return Array.prototype.concat.apply([],this)});
 add(Promise,'allSettled',function(list){return Promise.all(Array.from(list).map(function(p){
  return Promise.resolve(p).then(function(v){return{status:'fulfilled',value:v}},function(e){return{status:'rejected',reason:e}});
 }))});
 if(window.AbortSignal)add(AbortSignal,'timeout',function(ms){var c=new AbortController();setTimeout(function(){c.abort()},ms);return c.signal});
 add(window.Blob&&Blob.prototype,'text',function(){return new Response(this).text()});

 // Bricht die App beim Start ab, bleibt sonst eine Seite ohne Funktion stehen. index.html setzt depotReady ganz am Ende.
 var first='';
 addEventListener('error',function(e){if(!first&&e.message)first=e.message});
 addEventListener('load',function(){
  if(window.depotReady)return;
  var ua=navigator.userAgent,v=(ua.match(/Chrome\/(\d+)/)||[])[1],os=(ua.match(/Android [\d.]+/)||[])[0],android=!!os;
  var box=document.createElement('div');
  box.id='startfail';
  box.setAttribute('role','alert');
  box.style.cssText='position:fixed;top:0;right:0;bottom:0;left:0;z-index:99;overflow:auto;background:#000;color:#e8eff4;padding:48px 20px';
  function line(tag,t){var e=document.createElement(tag);e.textContent=t;box.appendChild(e);return e}
  line('h2','Depot konnte nicht starten');
  line('p',android?'Meist ist der Browser-Teil des Handys zu alt. Aktualisiere im Play Store „Google Chrome“ und „Android System WebView“ und öffne Depot danach neu.':'Meist ist der Browser zu alt. Bitte aktualisiere ihn und lade die Seite neu.');
  line('p','Deine gespeicherten Daten bleiben erhalten.');
  if(android)[['Google Chrome öffnen','com.android.chrome'],['Android System WebView öffnen','com.google.android.webview']].forEach(function(x){
   var a=line('a',x[0]);a.href='https://play.google.com/store/apps/details?id='+x[1];a.target='_blank';
   a.style.cssText='display:block;color:#35c2a3;padding:12px 0';
  });
  line('small','Für die Fehlersuche: '+[os,v&&'Chromium '+v,first||'unbekannter Fehler'].filter(Boolean).join(', '));
  document.body.appendChild(box);
 });
})();
