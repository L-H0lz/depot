// Prüfung der Simulation an alten Kursen: Wie oft lag der echte Kurs in der vorhergesagten 90-%-Spanne?
// Jede Vorhersage bekommt nur Kurse, Wechselkurse, Zins und Risikoprämie, die am Stichtag schon bekannt waren.
// Läuft hinter dem Rechenkern (simulation-N.js) im Worker, in der Seite und in Node. Bei Änderungen neuen Dateinamen vergeben.
const Pruefung=(()=>{
 const STEP=21,START=750,TARGET=1.1;
 // Rendite zehnjähriger Bundesanleihen am Jahresende (Bundesbank, Renditen der jeweils jüngsten Bundeswertpapiere; 2025: Durchschnitt im Dezember)
 // und Risikoprämie zum selben Zeitpunkt (Damodaran, Implied ERP FCFE). Sie gelten für das ganze folgende Jahr.
 const KNOWN={2018:[.23,5.96],2019:[-.21,5.20],2020:[-.56,4.72],2021:[-.21,4.24],2022:[2.51,5.94],2023:[2.02,4.60],2024:[2.39,4.33],2025:[2.81,4.23]};
 const knownAt=day=>{const y=Math.max(2018,Math.min(2025,+day.slice(0,4)-1));return KNOWN[y]};
 const back=(day,years)=>(+day.slice(0,4)-years)+(day.slice(4)==='-02-29'?'-02-28':day.slice(4));
 // Zeilen mit from <= Tag <= to
 const between=(rows,from,to)=>rows.filter(x=>x[0]>=from&&x[0]<=to);
 // Stichtage: alle 21 Handelstage, sobald drei Jahre Kurse vorliegen. index gibt die Handelstage vor
 function dates(index){
  const out=[];
  for(let i=START;i+STEP<index.length;i+=STEP)out.push(i);
  return out;
 }
 // Alle Vorhersagen für eine Aktie oder ein Depot. assets: [{sym,weight,total,price}], weight = Anteil am Stichtag; danach wird nichts gekauft
 // oder verkauft. Ergebnis je Zeitraum: [Stichtag-Nummer, Zeitraum, unten, Mitte, oben, wirklich, Verlust vorhergesagt, Ziel vorhergesagt, Ziel wirklich]
 function forecast(sim,{assets,index,fx,paths=5000}){
  const days=index.map(x=>x[0]),out=[],all=assets.reduce((s,a)=>s+a.weight,0);
  // Kurse je Aktie in Euro
  const each=assets.map(a=>{
   const p=new Map(a.price);
   let r=-1;
   return days.map(d=>{while(r+1<fx.length&&fx[r+1][0]<=d)r++;return r>=0&&p.has(d)?p.get(d)*fx[r][1]:null});
  });
  dates(index).forEach((i,no)=>{
   const day=days[i],from=back(day,5),now=assets.map(a=>({sym:a.sym,weight:a.weight,total:between(a.total,from,day),price:between(a.price,from,day)}));
   if(now.some(a=>a.total.length<=sim.FEW_DAYS)||each.some(e=>!e[i]))return;
   // Wert des Depots als Vielfaches des Stichtags, null = an diesem Tag fehlt ein Kurs
   const value=k=>each.some(e=>!e[k])?null:each.reduce((s,e,n)=>s+assets[n].weight/all*e[k]/e[i],0);
   const [rf,erp]=knownAt(day);
   let res;
   try{res=sim.run({assets:now,index:between(index,from,day),fx:between(fx,back(day,6),day),rf:rf/100,erp:erp/100,scenario:'mid',paths,seed:no+1})}
   catch(e){if(e.code)return;throw e}
   res.ends.forEach((e,h)=>{
    const end=i+e.days;
    const last=end<days.length?value(end):null;
    if(last===null)return;
    let top=0;
    for(let k=i+1;k<=end;k++)top=Math.max(top,value(k)||0);
    out.push([no,h,e.low,e.mid,e.high,last,e.loss,sim.reach(e,TARGET),top>=TARGET?1:0]);
   });
  });
  return out;
 }
 const share=(rows,f)=>rows.length?rows.reduce((s,x)=>s+(f(x)?1:0),0)/rows.length:NaN,avg=(rows,f)=>rows.length?rows.reduce((s,x)=>s+f(x),0)/rows.length:NaN;
 const inside=x=>x[5]>=x[2]&&x[5]<=x[4];
 // Unsicherheit der Trefferquote. Aktien bewegen sich gemeinsam, und Vorhersagen für 12 Monate überlappen sich: Beides sind keine unabhängigen Tests.
 // Darum werden ganze Zeitblöcke von der Länge des Zeitraums mit allen Aktien zusammen neu gezogen.
 function interval(rows,months,random){
  const by=new Map();
  for(const x of rows){const g=by.get(x[0])||[0,0];g[0]+=inside(x)?1:0;g[1]++;by.set(x[0],g)}
  const g=[...by.keys()].sort((a,b)=>a-b).map(k=>by.get(k)),n=g.length,v=[];
  if(!n)return[NaN,NaN];
  for(let b=0;b<1000;b++){
   let hit=0,all=0;
   for(let k=0;k<n;k+=months){const s=Math.floor(random()*n);for(let j=0;j<months&&k+j<n;j++){const x=g[(s+j)%n];hit+=x[0];all+=x[1]}}
   v.push(hit/all);
  }
  v.sort((a,b)=>a-b);
  return[v[50],v[949]];
 }
 // data: {AAPL:[Vorhersagen]}, dayOf(no) = Datum des Stichtags
 function summary(data,sim,dayOf){
  const all=Object.values(data).reduce((a,x)=>a.concat(x),[]),random=sim.random(7);
  const one=(rows,h)=>{
   const months=sim.HORIZONS[h]/STEP,x=rows.filter(r=>r[1]===h),dates=new Set(x.map(r=>r[0])).size;
   // Wertung nach Winkler: Breite der Spanne plus Strafe für Verfehlen, kleiner ist besser
   return{n:x.length,periods:Math.floor(dates/months),hit:share(x,inside),range:interval(x,months,random),below:share(x,r=>r[5]<r[2]),above:share(x,r=>r[5]>r[4]),aboveMid:share(x,r=>r[5]>r[3]),
    width:avg(x,r=>r[4]-r[2]),score:avg(x,r=>r[4]-r[2]+20*Math.max(0,r[2]-r[5])+20*Math.max(0,r[5]-r[4])),
    loss:[avg(x,r=>r[6]),share(x,r=>r[5]<1)],target:[avg(x,r=>r[7]),avg(x,r=>r[8])]};
  };
  const each=f=>sim.HORIZONS.map((_,h)=>f(h)),years=[...new Set(all.map(r=>dayOf(r[0]).slice(0,4)))].sort();
  return{
   total:each(h=>one(all,h)),
   stocks:Object.keys(data).map(s=>[s,...each(h=>share(data[s].filter(r=>r[1]===h),inside))]),
   years:years.map(y=>[y,...each(h=>share(all.filter(r=>r[1]===h&&dayOf(r[0]).slice(0,4)===y),inside))])
  };
 }
 // Zufällig zusammengestellte Depots mit 3 bis 10 Aktien und ungleichen Anteilen, bei jedem Aufruf dieselben
 function mixes(syms,n,random){
  return Array.from({length:n},()=>{
   const left=[...syms],count=Math.min(syms.length,3+Math.floor(random()*8));
   return Array.from({length:count},()=>({sym:left.splice(Math.floor(random()*left.length),1)[0],weight:.2+random()}));
  });
 }
 const stock=(sim,{sym,total,price,...rest})=>forecast(sim,{assets:[{sym,weight:1,total,price}],...rest});
 return{stock,forecast,mixes,summary,dates,knownAt};
})();
if(typeof module==='object'&&module.exports)module.exports=Pruefung;
