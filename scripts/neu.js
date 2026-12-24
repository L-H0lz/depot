// Baut die neue Fassung der Web-App (neu/index.html und neu/sw.js), solange beide Fassungen zum Vergleich nebeneinander stehen.
// Die ganze Logik kommt unverändert aus index.html. Nur Aussehen, Aufbau der Seite und Bewegung sind eigen und liegen in scripts/neu/:
// stil.css, seite.html, bewegung.js. Eine Änderung an index.html kommt so mit „npm run neu“ auch in der neuen Fassung an.
// tests/neu.spec.js prüft, dass die gebauten Dateien aktuell sind und kein Element fehlt.
const fs=require('fs'),path=require('path');
const root=path.join(__dirname,'..'),read=f=>fs.readFileSync(path.join(root,f),'utf8');
// Ersetzt genau n Stellen. Passt eine nicht mehr, soll der Bau scheitern, statt still etwas wegzulassen
function patch(text,from,to,n=1){
 const parts=text.split(from);
 if(parts.length!==n+1)throw Error((parts.length-1)+' statt '+n+' Stellen: '+from.slice(0,120));
 return parts.join(to);
}
function buildPage(){
 const html=read('index.html'),page=read('scripts/neu/seite.html');
 const at=html.indexOf('<script id="quelle">'),old=html.slice(html.indexOf('<body>'),at);
 for(const [,id] of old.matchAll(/\sid="([^"]+)"/g))if(!page.includes(' id="'+id+'"'))throw Error('In scripts/neu/seite.html fehlt das Element '+id);
 let head=html.slice(0,html.indexOf('<style>')),js=html.slice(at);
 head=patch(head,'<meta name="theme-color" content="#000000">','<meta name="theme-color" content="#edf0f3" media="(prefers-color-scheme:light)">\n<meta name="theme-color" content="#000000" media="(prefers-color-scheme:dark)">');
 head=patch(head,'content="black-translucent"','content="default"');
 head=patch(head,'content="Depot"','content="Depot neu"');
 head=patch(head,'href="icon-180.png"','href="../icon-180.png"');
 head=head.replace(/(<script[^>]*\ssrc=")(?=[\w.-]+\.js")/g,'$1../');
 const p=(from,to,n)=>{js=patch(js,from,to,n)};
 // Farben wechseln mit dem System, auch während die App offen ist
 p("const UP=css('--up'),DOWN=css('--down'),MUTE=css('--mute');","let UP,DOWN,MUTE,LINE;\nconst plots=[],readColors=()=>{UP=css('--up');DOWN=css('--down');MUTE=css('--mute');LINE=css('--accent')};\nreadColors();");
 p('lineSeries.applyOptions({visible:lineMode,color:u});','lineSeries.applyOptions({visible:lineMode,color:LINE});');
 p("dot('#c98a12')","dot('var(--goal)')");
 p("'#c98a12'","css('--goal')",2);
 p("'rgba(53,194,163,.16)'","LINE+'2e'");p("'rgba(53,194,163,.04)'","LINE+'05'");
 p("lineColor:css('--up')",'lineColor:LINE');
 p("c.fillStyle=UP+'33'","c.fillStyle=LINE+'2e'");
 p('past=line({color:UP,lineWidth:2})','past=line({color:LINE,lineWidth:2})');
 p(" const v={\n  goal:null,chart:c,"," plots.push(()=>{\n  c.applyOptions({layout:{background:{color:css('--card')},textColor:MUTE},grid:{horzLines:{color:css('--line')}}});\n  past.applyOptions({color:LINE});low.applyOptions({color:MUTE});high.applyOptions({color:MUTE});mid.applyOptions({color:css('--ink')});\n  if(v.goal)v.goal.applyOptions({color:css('--goal')});\n });\n const v={\n  goal:null,chart:c,");
 p(`<polygon fill="'+UP+'" fill-opacity=".28"`,'<polygon style="fill:var(--accent)" fill-opacity=".2"');
 p(`stroke="'+css('--edge')+'"`,'style="stroke:var(--edge)"');p(`<polyline fill="none" stroke="'+css('--ink')+'"`,'<polyline fill="none" style="stroke:var(--ink)"');
 js=js.replace(/const SHADES=\[[^\]]*\];/,"const SHADES=[1,2,3,4,5,6].map(i=>'var(--s'+i+')');");
 p('depotReady=true;',`matchMedia('(prefers-color-scheme:dark)').addListener(()=>{
 readColors();theme();draw();
 hchart.applyOptions({layout:{background:{color:css('--card')},textColor:MUTE},grid:{horzLines:{color:css('--line')}}});
 hv.applyOptions({lineColor:LINE});styleHist();
 if(line)line.applyOptions({color:css('--goal')});if(buyLine)buyLine.applyOptions({color:MUTE});
 plots.forEach(f=>f());
});
depotReady=true;`);
 // Verschieben und Zoomen enden am ersten und letzten Wert
 p('timeScale:{timeVisible:true,borderVisible:false}','timeScale:{timeVisible:true,borderVisible:false,fixLeftEdge:true,fixRightEdge:true}');
 p('timeScale:{borderVisible:false}});','timeScale:{borderVisible:false,fixLeftEdge:true,fixRightEdge:true}});');
 // Positionen: Zeichen der Firma, darunter Anteil; Kurve und Tagesveränderung teilen sich eine Spalte
 p('<button class="pick"><span class="cells"><span class="lt"><b class="nm"></b><small class="sb"></small></span><span class="sp"></span><span class="dy"></span><span class="rt"></span></span></button>','<button class="pick"><span class="av" aria-hidden="true"></span><span class="lt"><b class="nm"></b><small class="sb"></small></span><span class="mid"><span class="sp"></span><span class="dy"></span></span><span class="rt"></span></button>');
 p('   if(day===undefined){\n   const av=','   {\n   const av=');
 p("   row.querySelector('.tk').textContent=","   if(day===undefined)row.querySelector('.tk').textContent=");
 // Die eigene Kurve ist blau statt grün, der Vergleichsindex je nach Farbschema schwarz oder weiß
 js=js.replace(/'Grün: /g,"'Blau: ");p('Weiß: S&P 500','Gegenlinie: S&P 500');
 // Kaufvorschau unter dem Formular, denn „Abbrechen“ steht jetzt oben im Fenster
 p("const above=f.id==='add'?$('cancel'):$('qform');","const above=$(f.id);");
 // Sortierung als Umschalter statt Spaltenköpfe
 p(" // Gewinn und Wert stehen in derselben Spalte\n if(v==='gewinn')$('sort').append(document.createElement('span'));\n (v==='gewinn'||v==='wert'?$('sort').lastChild:$('sort')).append(b);"," $('sort').append(b);");
 // Kauf, Verkauf, Dividende und Bearbeiten öffnen sich in einem Fenster
 p("function stickActs(){$('acts').classList.toggle('still',FORMS.some(f=>!$(f).hidden))}",`function stickActs(){$('acts').classList.toggle('still',FORMS.some(f=>!$(f).hidden));syncSheet()}
let sheetForm='';
function syncSheet(){
 const id=FORMS.find(f=>!$(f).hidden);
 if(id){
  $('sheett').textContent=id==='qform'?pos.some(p=>p.sym===sym)?'Kauf erfassen':'Position anlegen':{sform:'Verkauf erfassen',dform:'Dividende erfassen',editbox:'Position bearbeiten'}[id];
  sheetForm=id;
 }
 // Beim Schließen bleibt der Inhalt stehen, bis das Fenster weg ist
 for(const f of FORMS)$(f).classList.toggle('leaving',!id&&f===sheetForm);
 if($('sheet').hidden===!!id)$('sheet').hidden=!id;
}`);
 p("function setView(v){\n","function setView(v){\n const was=view;\n if(v!=='chart')showForm(null);\n");
 p(" try{scrollTo(0,0)}catch{}\n}"," try{scrollTo(0,0)}catch{}\n if(typeof moveView==='function')moveView(was,v);\n}");
 js=patch(js,'</body>','<script>\n'+read('scripts/neu/bewegung.js')+'</script>\n</body>');
 return head+'<!-- Gebaut mit „npm run neu“, nicht von Hand ändern. Quellen: index.html und scripts/neu/ -->\n<style>\n'+read('scripts/neu/stil.css')+'</style>\n</head>\n<body>\n'+page.trim()+'\n'+js;
}
// Eigener Service Worker mit eigenem Cache. Er liegt in neu/ und ist nur für diesen Ordner zuständig; der im Hauptordner fasst neu/ nicht an.
function buildWorker(){
 let sw=read('sw.js');
 const p=(from,to,n)=>{sw=patch(sw,from,to,n)};
 p("const CACHE='depot-app-1';","const CACHE='depot-neu-1';");
 p("k.startsWith('depot-app-')","k.startsWith('depot-neu-')");
 p("registration.scope).href;","registration.scope).href,ROOT=new URL('../',HOME).href;");
 p("['manifest.webmanifest','icon-180.png','icon-192.png','icon-512.png','inter-tight-5.woff2']","['manifest.webmanifest','../icon-180.png','../icon-192.png','../icon-512.png']");
 p("!url.startsWith(HOME)","!url.startsWith(ROOT)");
 p("url=>url.startsWith(HOME)&&/^[\\w.-]+\\.js$/.test(url.slice(HOME.length))&&url!==new URL('sw.js',HOME).href","url=>url.startsWith(ROOT)&&/^[\\w.-]+\\.js$/.test(url.slice(ROOT.length))&&url!==new URL('sw.js',ROOT).href");
 return '// Gebaut mit „npm run neu“ aus sw.js, nicht von Hand ändern.\n'+sw;
}
module.exports={buildPage,buildWorker};
if(require.main===module){
 fs.mkdirSync(path.join(root,'neu'),{recursive:true});
 fs.writeFileSync(path.join(root,'neu/index.html'),buildPage());
 fs.writeFileSync(path.join(root,'neu/sw.js'),buildWorker());
 console.log('neu/index.html, neu/sw.js');
}
