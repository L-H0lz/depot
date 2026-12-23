// Überwachungsseite (monitor/) mit nachgebauter GitHub-Schnittstelle
const {test,expect}=require('@playwright/test');
const fs=require('fs'),path=require('path'),{createHash}=require('crypto');
const html=fs.readFileSync(path.join(__dirname,'..','index.html')),blob=createHash('sha1').update('blob '+html.length+'\0').update(html).digest('hex');
const ago=h=>new Date(Date.now()-h*36e5).toISOString();
const release=(n,h,count)=>({tag_name:'android-'+n,html_url:'https://github.com/x/'+n,published_at:ago(h),draft:false,assets:[{name:'depot.apk',size:3145728,download_count:count}]});
const run=(conclusion,h,status='completed')=>({status,conclusion,created_at:ago(h),html_url:'https://github.com/x/run',display_title:'Lauf'});
const world=()=>({
 '/releases':[release(20,10,4),release(14,30,6)],
 '/actions/workflows/android.yml/runs':{workflow_runs:[run('success',10.1),run('success',20),run('failure',21)]},
 '/actions/workflows/tests.yml/runs':{workflow_runs:[run('success',1),run('failure',5)]},
 '/actions/workflows/app-test.yml/runs':{workflow_runs:[run('cancelled',.5),run('success',1)]},
 '/git/trees/main':{tree:[{path:'index.html',sha:blob}]},
 '/commits':[{commit:{message:'Neues Design\n\nText',committer:{date:ago(2)}}}],
 '/compare/android-20...main':{ahead_by:0,files:[]},
 '/issues':[]
});
async function start(page,w,{down=[],date=ago(12).slice(0,10)}={}){
 const unknown=[];
 await page.route(u=>u.hostname!=='127.0.0.1',r=>{
  const u=new URL(r.request().url()),json=(body,status=200,headers={})=>r.fulfill({status,json:body,headers:{'access-control-allow-origin':'*','access-control-expose-headers':'*',...headers}});
  if(down.includes(u.hostname))return r.abort();
  if(u.hostname==='api.frankfurter.dev')return json({date,rates:{EUR:.9}});
  if(/^(data\.alpaca\.markets|(identitytoolkit|firestore)\.googleapis\.com|img\.logo\.dev)$/.test(u.hostname))return r.fulfill({status:404,body:''});
  const x=w[u.pathname.replace('/repos/L-H0lz/depot','')];
  if(u.hostname!=='api.github.com'||x===undefined){unknown.push(u.href);return r.abort()}
  return x==='limit'?json({},403,{'x-ratelimit-remaining':'0','x-ratelimit-reset':'1800000000'}):json(x);
 });
 await page.goto('/monitor/index.html');
 await expect(page.locator('#go')).toBeEnabled();
 expect(unknown).toEqual([]);
}

test('Alles in Ordnung: Downloads ohne automatische Tests, Versionen, Prüfungen, Dienste',async({page})=>{
 const w=world();
 await start(page,w);
 await expect(page.locator('#sum')).toHaveText('Alles in Ordnung');
 // 10 Abrufe; zwei erfolgreiche Läufe nach Version 14 haben sie je einmal geladen
 await expect(page.locator('#dl .big')).toHaveText('8');
 await expect(page.locator('#dl .bars')).toContainText('4 + 2');
 await expect(page.locator('#ver')).toContainText('Android 1.0.20');
 await expect(page.locator('#ver .st.good')).toHaveText(['aktuell','wie Web-App']);
 await expect(page.locator('#tests .st')).toHaveText(['bestanden','bestanden']);
 await expect(page.locator('#net .st.good')).toHaveCount(5);
 await expect(page.locator('#dl')).not.toContainText('letzter Besuch');
 w['/releases'][0].assets[0].download_count=7;
 await page.locator('#go').click();
 await expect(page.locator('#dl')).toContainText('+3 seit');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('Probleme stehen oben: Tests, veraltete Seite, Dienst, Wechselkurs',async({page})=>{
 const w=world();
 w['/actions/workflows/app-test.yml/runs'].workflow_runs=[run(null,.1,'in_progress'),run('failure',1),run('failure',2),run('success',3)];
 w['/git/trees/main'].tree[0].sha='anders';
 w['/compare/android-20...main']={ahead_by:3,files:[{filename:'index.html'},{filename:'tests/app.spec.js'}]};
 w['/issues']=[{title:'<b>Hallo</b>',number:7,html_url:'https://github.com/x/7',created_at:ago(3)}];
 await start(page,w,{down:['data.alpaca.markets'],date:ago(240).slice(0,10)});
 const sum=page.locator('#sum');
 await expect(sum).toContainText('4 Punkte brauchen Aufmerksamkeit');
 await expect(sum).toContainText('Tests der Android-App sind 2-mal in Folge fehlgeschlagen');
 await expect(sum).toContainText('nicht den neuesten Stand');
 await expect(sum).toContainText('Aktienkurse (Alpaca)');
 await expect(sum).toContainText('Der Wechselkurs ist vom');
 await expect(page.locator('#ver')).toContainText('3 Änderungen');
 await expect(page.locator('#open')).toContainText('<b>Hallo</b>');
});

test('Grenze von GitHub erreicht: verständliche Meldung, kein falsches „Alles in Ordnung“',async({page})=>{
 const w=world();
 for(const k in w)w[k]='limit';
 await start(page,w);
 await expect(page.locator('#sum')).toHaveText('Nicht alles konnte geprüft werden');
 await expect(page.locator('#dl')).toContainText('60 Abfragen pro Stunde');
 await expect(page.locator('#net .st.good')).toHaveCount(5);
});

test('Nur Änderungen an Tests: Android gilt nicht als älter',async({page})=>{
 const w=world();
 w['/compare/android-20...main']={ahead_by:2,files:[{filename:'tests/app.spec.js'},{filename:'monitor/index.html'},{filename:'sw.js'}]};
 await start(page,w);
 await expect(page.locator('#ver')).toContainText('wie Web-App');
});
