// Bewegung der neuen Fassung: Fenster von unten, gleitende Felder in Umschaltern und Leiste, Übergänge zwischen den Ansichten.
// Regeln: Jede Bewegung startet beim Wert, der gerade zu sehen ist, lässt sich jederzeit umkehren und sperrt nie die Bedienung.
// Die App selbst (index.html) setzt weiterhin nur hidden, aria-pressed und aria-current. Hier wird darauf reagiert; fehlt dieses Skript, bleibt alles bedienbar.
const calm=matchMedia('(prefers-reduced-motion:reduce)'),big=matchMedia('(min-width:900px)');
// Feder mit Startgeschwindigkeit. damp 1 = kein Nachschwingen, resp = ungefähre Dauer in Sekunden
function spring({from,to,v=0,damp=1,resp=.34,step,done}){
 const w=2*Math.PI/resp;
 let x=from,last=performance.now(),id=requestAnimationFrame(function tick(now){
  for(let t=Math.min(.064,Math.max(0,now-last)/1000);t>0;t-=.004){const h=Math.min(t,.004);v+=(-w*w*(x-to)-2*damp*w*v)*h;x+=v*h}
  last=now;
  if(Math.abs(x-to)<.001&&Math.abs(v)<.01){step(to);id=0;if(done)done();return}
  step(x);id=requestAnimationFrame(tick);
 });
 return{stop(){cancelAnimationFrame(id)}};
}

// ---------- Fenster ----------
// q: 0 = zu, 1 = offen, über 1 = beim Ziehen über den Rand hinaus
const DISMISS={sheet:()=>showForm(null),modal:closeAdd},overs=['sheet','modal','ask'].map(id=>({id,el:$(id),panel:$(id).querySelector('.panel'),q:0,open:false,run:null,v:0}));
const slides=o=>o.id!=='ask'&&!big.matches;
function place(o,q){
 o.q=q;
 o.el.style.setProperty('--dim',Math.max(0,Math.min(1,q)));
 if(calm.matches){o.panel.style.transform='';o.panel.style.opacity=q;return}
 o.panel.style.opacity=slides(o)?'':Math.min(1,q*1.4);
 o.panel.style.transform=slides(o)?q===1?'':'translateY('+(1-q)*o.panel.offsetHeight+'px)':q===1?'':'scale('+(.94+.06*q)+')';
}
function move(o,to,v,damp){
 if(o.run)o.run.stop();
 o.run=spring({from:o.q,to,v,damp,resp:slides(o)?.38:.3,step:q=>place(o,q),done(){o.run=null;if(!to){o.el.classList.remove('leaving');if(o.id==='sheet'){sheetForm='';for(const f of FORMS)$(f).classList.remove('leaving')}}}});
}
let from=null;
addEventListener('focusin',e=>{if(document.querySelector('main').contains(e.target))from=e.target});
function follow(o){
 const open=!o.el.hidden;
 if(open===o.open)return;
 o.open=open;
 if(open){
  o.el.classList.remove('leaving');
  place(o,o.q);move(o,1,0);
  if(!o.el.contains(document.activeElement)&&o.id==='sheet')$('sheetx').focus();
 }else{
  o.el.classList.add('leaving');
  move(o,0,o.v);o.v=0;
 }
 // Was unter einem Fenster liegt, ist für Tastatur und Vorlesen nicht erreichbar
 const top=overs.filter(x=>x.open).pop();
 for(const e of [document.querySelector('main'),$('nav')])e.inert=!!top;
 for(const x of overs)x.el.inert=x.open&&x!==top;
 if(!top&&from&&from.tagName==='BUTTON'&&from.offsetWidth&&(document.activeElement===document.body||o.el.contains(document.activeElement)))from.focus({preventScroll:true});
}
{
 const seen=new MutationObserver(()=>{syncSheet();overs.forEach(follow)});
 for(const id of [...FORMS,'sheet','modal','ask'])seen.observe($(id),{attributes:true,attributeFilter:['hidden']});
}
overs.forEach(follow);
$('sheetx').onclick=()=>showForm(null);
$('sheet').addEventListener('click',e=>{if(e.target===$('sheet'))showForm(null)});
addEventListener('keydown',e=>{
 if(e.key==='Tab')document.documentElement.classList.add('keys');
 if(e.key!=='Escape')return;
 const top=overs.filter(x=>x.open).pop();
 if(!top)return;
 if(DISMISS[top.id])DISMISS[top.id]();
 else if(!$('askc').hidden&&$('askc').textContent==='Abbrechen')$('askc').click();
});
addEventListener('pointerdown',()=>document.documentElement.classList.remove('keys'),true);
// Am Kopf oder, wenn der Inhalt ganz oben steht, auch am Inhalt nach unten wegziehen
for(const o of overs.filter(x=>DISMISS[x.id])){
 const grab=o.el.querySelector('.grab'),inner=o.el.querySelector('.inner');
 let h=1,start=0,q0=0,trail=null;
 const begin=y=>{if(o.run)o.run.stop();o.run=null;h=o.panel.offsetHeight;start=y;q0=o.q;trail=[[performance.now(),y]]};
 const drag=y=>{
  const now=performance.now(),d=(1-q0)*h+y-start;
  trail.push([now,y]);while(trail.length>2&&now-trail[0][0]>90)trail.shift();
  // Nach oben gibt das Fenster nur zunehmend schwerer nach
  place(o,1-(d<0?d*h*.55/(h-.55*d)*.35:d)/h);
 };
 const drop=()=>{
  if(!trail)return;
  const a=trail[0],b=trail[trail.length-1],late=performance.now()-b[0]>80,v=late||b[0]===a[0]?0:(b[1]-a[1])/(b[0]-a[0])*1000;
  trail=null;
  // Wohin würde der Schwung das Fenster tragen? Das entscheidet, nicht der Ort des Loslassens
  if((1-o.q)*h+v*.499>h/2){o.v=-v/h;DISMISS[o.id]()}else move(o,1,-v/h,Math.abs(v)>200?.8:1);
 };
 grab.addEventListener('pointerdown',e=>{if(e.button||!slides(o)||!o.open||e.target.closest('button'))return;grab.setPointerCapture(e.pointerId);begin(e.clientY)});
 grab.addEventListener('pointermove',e=>{if(trail)drag(e.clientY)});
 for(const t of ['pointerup','pointercancel'])grab.addEventListener(t,drop);
 let y0=null;
 inner.addEventListener('touchstart',e=>{y0=slides(o)&&e.touches.length===1&&inner.scrollTop<=0?e.touches[0].clientY:null},{passive:true});
 inner.addEventListener('touchmove',e=>{
  if(y0===null)return;
  const y=e.touches[0].clientY;
  if(!trail){if(y<=y0||!e.cancelable){y0=null;return}if(y-y0<6)return e.preventDefault();begin(y)}
  e.preventDefault();drag(y);
 },{passive:false});
 for(const t of ['touchend','touchcancel'])inner.addEventListener(t,()=>{if(y0!==null)drop();y0=null});
}
// Der Browser rollt beim Tippen manchmal auch die feste Fläche hinter dem Fenster; sie gehört immer an den Anfang
for(const o of overs)o.el.addEventListener('scroll',()=>{o.el.scrollTop=0});
// Fenster steht über der Bildschirmtastatur
if(window.visualViewport)for(const t of ['resize','scroll'])visualViewport.addEventListener(t,()=>{
 const k=innerHeight-visualViewport.height-visualViewport.offsetTop;
 document.documentElement.style.setProperty('--kb',(k>80&&visualViewport.scale<1.05?Math.round(k):0)+'px');
});

// ---------- Gleitende Felder ----------
{
 const bar=$('nav').firstElementChild,groups=[...document.querySelectorAll('.seg'),bar],todo=new Set();
 const fit=(g,glide)=>{
  const on=g===bar?bar.querySelector('[aria-current]'):[...g.querySelectorAll('[aria-pressed=true]')].find(b=>b.offsetWidth);
  if(!on||!on.offsetWidth){g.classList.remove('live','moving');return}
  g.classList.toggle('moving',!!glide&&g.classList.contains('live'));
  for(const [k,v] of [['--x',on.offsetLeft],['--y',on.offsetTop],['--w',on.offsetWidth],['--h',on.offsetHeight]])g.style.setProperty(k,v+'px');
  g.classList.add('live');
 };
 new MutationObserver(l=>{
  if(!todo.size)requestAnimationFrame(()=>{todo.forEach(g=>fit(g,true));todo.clear()});
  for(const m of l){const g=m.target.closest('.seg')||(bar.contains(m.target)?bar:null);if(g)todo.add(g)}
 }).observe(document.body,{subtree:true,attributes:true,attributeFilter:['aria-pressed','aria-current']});
 groups.forEach(g=>fit(g));
 if(window.ResizeObserver){const r=new ResizeObserver(l=>l.forEach(e=>{if(!todo.has(e.target))fit(e.target)}));groups.forEach(g=>r.observe(g))}
}

// ---------- Ansichten ----------
// Tiefer hinein kommt von rechts, zurück von links; nebeneinander liegende Bereiche in der Richtung, in der sie in der Leiste stehen
function moveView(was,v){
 topbar();
 const el=$(v+'view'),order=Object.keys(NAV);
 if(was===v||!el.animate)return;
 const deep=v==='chart'||was==='chart',dir=v==='chart'?1:was==='chart'?-1:Math.sign(order.indexOf(v)-order.indexOf(was));
 el.animate([{opacity:0,transform:calm.matches?'none':'translateX('+dir*(deep&&!big.matches?44:10)+'px)'},{opacity:1,transform:'none'}],{duration:calm.matches?160:deep?340:220,easing:'cubic-bezier(.32,.72,0,1)'});
}
// Beim Rollen wandern Titel und Wert in eine schmale Leiste oben
function topbar(){
 const bar=$('topbar'),chart=view==='chart',big=chart?$('cprice'):view==='home'?$('total'):$(view+'view').querySelector('h2'),gone=scrollY>8&&big.getBoundingClientRect().bottom<48;
 $('titlerow').classList.toggle('stuck',chart&&scrollY>4);
 if(chart&&gone&&!big.hidden)$('title').setAttribute('data-v',big.textContent);else $('title').removeAttribute('data-v');
 bar.classList.toggle('on',!chart&&gone);
 if(chart||!gone)return;
 bar.setAttribute('data-t',view==='home'?'Depot':big.textContent);
 bar.setAttribute('data-v',view==='home'&&!hide?big.textContent:'');
}
{
 let due=0;
 const soon=()=>{due=due||requestAnimationFrame(()=>{due=0;topbar()})};
 addEventListener('scroll',soon,{passive:true});
 const watch=new MutationObserver(soon);
 for(const id of ['total','cprice'])watch.observe($(id),{childList:true,subtree:true,characterData:true});
 $('topbar').onclick=()=>scrollTo({top:0,behavior:calm.matches?'auto':'smooth'});
}
// Erst damit zeigt Safari auf dem iPhone gedrückte Knöpfe sofort an
document.addEventListener('touchstart',()=>{},{passive:true});
