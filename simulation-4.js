// Rechenkern der Monte-Carlo-Simulation. Kennt weder Oberfläche noch Kursquelle: Zahlen hinein, Zahlen heraus.
// Läuft als normales Skript, als Web Worker (Berechnung im Hintergrund) und in Node (Tests).
// Bei jeder Änderung einen neuen Dateinamen vergeben (simulation-5.js, …) und in index.html anpassen: sw.js liefert Skripte zuerst aus dem Cache.
// Nur Schreibweisen bis Chromium 66, siehe start-1.js. Im Worker fehlen die Ergänzungen aus start-1.js.
//
// Methode (angelehnt an die gefilterte historische Simulation):
// 1. Tagesrenditen in Euro = Rendite in Dollar × Veränderung des Dollarkurses am selben Tag.
// 2. Volatilität: EWMA (λ 0,94) für heute, Durchschnitt der ganzen Historie (bis 5 Jahre) für später. Gemischt werden Varianzen;
//    der Abstand der heutigen Varianz zum Durchschnitt halbiert sich alle HALF Handelstage.
// 3. Erwartete Rendite: CAPM mit geglättetem Beta gegen den S&P-500-ETF, je Szenario verändert.
// 4. Je Schritt wird ein echter Handelstag gezogen, im Depot für alle Aktien derselbe. Er liefert die Form der Bewegung; Durchschnitt und
//    Streuung kommen aus 2 und 3. Der Zuschlag für die Umrechnung zwischen einfacher und logarithmischer Rendite wird aus genau diesen
//    Tagen berechnet, darum trifft der Mittelwert der Endkurse die angenommene Rendite auch bei dicken Rändern.
const Simulation=(()=>{
 const YEAR=252,HORIZONS=[21,63,126,252],LAMBDA=.94,HALF=42,MIN_DAYS=250,FEW_DAYS=750,PATHS=10000,OPTIMISM=.05;
 const mean=a=>{let s=0;for(const x of a)s+=x;return s/a.length};
 const variance=a=>{const m=mean(a);let s=0;for(const x of a)s+=(x-m)*(x-m);return s/(a.length-1)};
 const fail=(code,sym)=>Object.assign(Error(code),{code,sym});

 // Reproduzierbarer Zufall: gleiche Eingaben ergeben immer dasselbe Ergebnis (mulberry32)
 function random(seed){
  let a=seed>>>0;
  return()=>{
   a=(a+0x6D2B79F5)>>>0;
   let t=Math.imul(a^a>>>15,1|a);
   t=t+Math.imul(t^t>>>7,61|t)^t;
   return((t^t>>>14)>>>0)/4294967296;
  };
 }
 // Wechselkurs je Handelstag: der letzte bekannte Kurs, denn EZB und US-Börse haben verschiedene Feiertage. null = noch keiner bekannt
 function fxAt(fx){
  let i=-1;
  return day=>{while(i+1<fx.length&&fx[i+1][0]<=day)i++;return i<0?null:fx[i][1]};
 }
 // [[Tag, Kurs], …] aufsteigend -> Map Tag -> logarithmische Rendite seit dem Handelstag davor. fx leer: in Dollar
 function returns(rows,fx){
  const out=new Map(),rate=fx?fxAt(fx):()=>1;
  let last=null;
  for(const [day,close] of rows){
   const r=rate(day),v=close>0&&r>0?Math.log(close*r):null;
   if(v!==null&&isFinite(v)){if(last!==null)out.set(day,v-last);last=v}
  }
  return out;
 }
 // Varianz für den nächsten Handelstag, jüngere Tage zählen mehr
 function ewma(a){
  const m=mean(a);
  let v=variance(a);
  for(const x of a)v=LAMBDA*v+(1-LAMBDA)*(x-m)*(x-m);
  return v;
 }
 // Beta aus gemeinsamen Tagen. null = weniger als min Tage
 function betaOf(stock,index,min=MIN_DAYS){
  const x=[],y=[];
  for(const [d,r] of stock)if(index.has(d)){x.push(index.get(d));y.push(r)}
  if(x.length<min)return null;
  const mx=mean(x),my=mean(y);
  let c=0,v=0;
  for(let i=0;i<x.length;i++){c+=(x[i]-mx)*(y[i]-my);v+=(x[i]-mx)*(x[i]-mx)}
  return v>0?c/v:null;
 }
 // Varianz am d-ten Tag der Zukunft und im Mittel der ersten n Tage
 const varianceAt=(now,long,d)=>long+(now-long)*Math.pow(.5,(d-1)/HALF);
 const varianceOver=(now,long,n)=>{let s=0;for(let d=1;d<=n;d++)s+=varianceAt(now,long,d);return s/n};

 // Dividendenrendite des letzten Jahres: Abstand zwischen Kurs mit und ohne Dividenden
 function dividendYield(total,price){
  const p=new Map(price),both=total.filter(x=>p.has(x[0])&&x[1]>0&&p.get(x[0])>0).slice(-YEAR-1);
  if(both.length<2)return 0;
  const a=both[0],b=both[both.length-1],y=Math.pow(b[1]/a[1]/(p.get(b[0])/p.get(a[0])),YEAR/(both.length-1))-1;
  return isFinite(y)?Math.max(0,y):0;
 }

 // Kennzahlen einer Aktie. total = Schlusskurse mit wieder angelegten Dividenden, price = nur um Splits und Abspaltungen bereinigt, beide in Dollar
 function analyse({sym,total,price},index,{fx,rf,erp,scenario}){
  const r=returns(total,fx),a=[...r.values()];
  if(a.length<MIN_DAYS)throw fail('SHORT',sym);
  const long=variance(a),now=ewma(a);
  if(!(long>0))throw fail('FLAT',sym);
  const measured=betaOf(returns(total),returns(index));
  if(measured===null)throw fail('INDEX',sym);
  const beta=.67*measured+.33,yieldNow=dividendYield(total,price),capm=rf+beta*erp;
  // Vorsichtig: Der Kurs selbst bleibt im Mittel stehen. Sonst zieht die Dividende vom Kurs ab, was sie zur Rendite beiträgt.
  const expected=scenario==='low'?0:scenario==='high'?capm+OPTIMISM:capm;
  const growth=scenario==='low'?0:Math.max(-.99,(1+expected)/(1+yieldNow)-1);
  return{sym,r,now,long,measured,beta,dividend:yieldNow,expected,growth,days:a.length};
 }

 // Risikobeitrag je Aktie: Anteil × Kovarianz(Aktie, Depot) ÷ Varianz(Depot), aus gemeinsamen Tagesrenditen in Euro mit den heutigen Anteilen.
 // Zusammen immer 1. rows: je Aktie die Renditen derselben Tage. vol: Schwankung des Depots im Jahr
 function riskShares(rows,weight){
  const D=rows[0].length,dev=rows.map(a=>{const m=mean(a);return a.map(v=>v-m)}),all=new Float64Array(D);
  dev.forEach((a,k)=>{for(let j=0;j<D;j++)all[j]+=weight[k]*a[j]});
  let v=0;for(const x of all)v+=x*x;
  return{share:dev.map((a,k)=>{let c=0;for(let j=0;j<D;j++)c+=a[j]*all[j];return weight[k]*c/v}),vol:Math.sqrt(v/(D-1)*YEAR)};
 }
 // assets: [{sym,weight,total,price}], eine einzelne Aktie ist ein Depot mit einer Position. weight 0: zählt nur bei den gemeinsamen Tagen mit. index: Schlusskurse des S&P-500-ETF mit Dividenden.
 // fx: [[Tag, Euro je Dollar]]. rf und erp als Bruchteil (0,032). scenario: low, mid, high.
 // Alle Kurse im Ergebnis sind Vielfache des heutigen Werts (1 = unverändert).
 function run({assets,index,fx,rf,erp,scenario='mid',paths=PATHS,seed=20261223}){
  const info=assets.map(a=>analyse(a,index,{fx,rf,erp,scenario})),K=info.length;
  const own=a=>a.weight===undefined?1:a.weight,all=assets.reduce((s,a)=>s+own(a),0),weight=assets.map(a=>own(a)/all);
  // Nur Tage, an denen es für alle Aktien eine Rendite gibt: So bleiben die Zusammenhänge erhalten
  const days=[...info[0].r.keys()].filter(d=>info.every(x=>x.r.has(d))).sort(),D=days.length;
  if(D<MIN_DAYS)throw fail('COMMON');
  const daily=info.map(x=>days.map(d=>x.r.get(d))),risk=riskShares(daily,weight);
  const shape=info.map((x,k)=>{
   const a=daily[k],m=mean(a),s=Math.sqrt(mean(a.map(v=>(v-m)*(v-m))));
   if(!(s>0))throw fail('FLAT',x.sym);
   return Float64Array.from(a,v=>(v-m)/s);
  });
  const next=random(seed),pick=new Uint16Array(paths),value=info.map((_,k)=>new Float64Array(paths).fill(weight[k])),sum=new Float64Array(paths),top=new Float64Array(paths).fill(1);
  const H=HORIZONS[HORIZONS.length-1],low=[1],mid=[1],high=[1],at=[0],ends=[];
  const factor=new Float64Array(D);
  for(let d=1;d<=H;d++){
   for(let i=0;i<paths;i++){pick[i]=next()*D;sum[i]=0}
   for(let k=0;k<K;k++){
    const x=info[k],s=Math.sqrt(varianceAt(x.now,x.long,d)),z=shape[k],v=value[k];
    let m=0;
    for(let j=0;j<D;j++)m+=factor[j]=Math.exp(s*z[j]);
    const f=Math.pow(1+x.growth,1/YEAR)*D/m;
    for(let j=0;j<D;j++)factor[j]*=f;
    for(let i=0;i<paths;i++)sum[i]+=v[i]*=factor[pick[i]];
   }
   for(let i=0;i<paths;i++)if(sum[i]>top[i])top[i]=sum[i];
   const end=HORIZONS.includes(d);
   // Sortieren ist der teuerste Teil: am Anfang täglich, dann jeden fünften Tag, dazwischen wird geradlinig verbunden
   if(!end&&d>5&&d%5)continue;
   const o=Float64Array.from(sum).sort(),q=p=>{const x=p*(paths-1),i=Math.floor(x);return o[i]+(x-i)*(o[Math.min(i+1,paths-1)]-o[i])};
   const from=at[at.length-1],point=[q(.05),q(.5),q(.95)];
   [low,mid,high].forEach((a,n)=>{const y=a[from];for(let e=from+1;e<=d;e++)a[e]=y+(point[n]-y)*(e-from)/(d-from)});
   at.push(d);
   if(end){
    let loss=0;
    for(let i=0;i<paths;i++)if(sum[i]<1)loss++;
    // top: höchster Tagesschluss jedes Laufs bis hierhin, sortiert. Damit lässt sich jedes Kursziel ohne neue Simulation beantworten.
    ends.push({days:d,low:point[0],mid:point[1],high:point[2],mean:mean(sum),loss:loss/paths,top:Float32Array.from(top).sort()});
   }
  }
  return{
   low,mid,high,ends,paths,days:D,from:days[0],to:days[D-1],few:D<FEW_DAYS,vol:risk.vol,growth:info.reduce((s,x,k)=>s+weight[k]*x.growth,0),
   assets:info.map((x,k)=>({sym:x.sym,weight:weight[k],risk:risk.share[k],days:x.days,measured:x.measured,beta:x.beta,expected:x.expected,growth:x.growth,dividend:x.dividend,
    now:Math.sqrt(x.now*YEAR),long:Math.sqrt(x.long*YEAR),over:HORIZONS.map(n=>Math.sqrt(varianceOver(x.now,x.long,n)*YEAR))}))
  };
 }
 // Anteil der Läufe, die das Ziel (als Vielfaches des heutigen Werts) an mindestens einem Handelstag erreichen
 function reach(end,goal){
  let a=0,b=end.top.length;
  while(a<b){const m=(a+b)>>1;if(end.top[m]<goal)a=m+1;else b=m}
  return 1-a/end.top.length;
 }
 // Reicht die Historie einer Aktie für die Simulation?
 const enough=(total,fx)=>returns(total,fx).size>=MIN_DAYS;
 // returns, variance, betaOf und riskShares benutzen auch die Analysen in index.html
 return{run,reach,enough,returns,variance,betaOf,riskShares,YEAR,HORIZONS,MIN_DAYS,FEW_DAYS,PATHS,varianceOver,random};
})();
if(typeof module==='object'&&module.exports)module.exports=Simulation;
else if(typeof document==='undefined'&&typeof importScripts==='function')onmessage=e=>{
 const {id,input}=e.data;
 let out;
 try{out={id,result:Simulation.run(input)}}catch(x){out={id,error:{code:x.code||'ERROR',sym:x.sym,text:String(x&&x.message)}}}
 postMessage(out);
};
