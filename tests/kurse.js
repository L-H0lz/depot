// Erfundene, immer gleiche Tageskurse für die Simulation
const Simulation=require('../simulation-4.js'),{random}=Simulation;
// Formeln der Analysen aus index.html
const html=require('fs').readFileSync(require('path').join(__dirname,'..','index.html'),'utf8'),scope={exports:{}};
new Function('module','Simulation',html.match(/<script id="kennzahlen">([\s\S]*?)<\/script>/)[1])(scope,Simulation);
const DAY=864e5,iso=t=>new Date(t).toISOString().slice(0,10);
// n Handelstage (Montag bis Freitag) bis vorgestern, aufsteigend. Gestern kann in New York noch heute sein und zählt dann nicht mit.
function tradingDays(n,end=Date.now()-2*DAY){
 const out=[];
 for(let t=end;out.length<n;t-=DAY)if(![0,6].includes(new Date(t).getUTCDay()))out.unshift(iso(t));
 return out;
}
// Normalverteilter Zufall mit festem Startwert
function normal(seed){const r=random(seed);return()=>Math.sqrt(-2*Math.log(1-r()))*Math.cos(2*Math.PI*r())}
// Markt und eine Aktie mit vorgegebenem Beta, eigener Schwankung und Dividendenrendite (total enthält Dividenden, price nicht)
function world({n=1260,beta=1.5,own=.015,vol=.01,dividend=0,seed=1,days=tradingDays(n)}={}){
 const a=normal(seed),b=normal(seed+1),c=normal(seed+2);
 let i=100,s=100,x=.9,p=100;
 const index=[],total=[],price=[],fx=[];
 for(const d of days){
  const m=vol*a()+.0003,r=beta*m+own*b();
  i*=1+m;s*=1+r;p*=(1+r)/Math.pow(1+dividend,1/252);x*=1+.004*c();
  index.push([d,i]);total.push([d,s]);price.push([d,p]);fx.push([d,x]);
 }
 return{index,total,price,fx,days};
}
module.exports={tradingDays,world,normal,Kennzahlen:scope.exports};
