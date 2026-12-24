// Neue Fassung unter /neu/ (scripts/neu.js): Bau, Nebeneinander mit der jetzigen App, Fenster, Farben und großer Bildschirm.
// Alle übrigen Tests prüfen mit FASSUNG=neu dieselben Funktionen in der neuen Fassung.
const fs=require('fs'),path=require('path');
const {test,expect,local,NEU,openPosition,simulate,KEYS}=require('./helpers');
const {buildPage,buildWorker}=require('../scripts/neu');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const AAPL={sym:'AAPL',name:'Apple Inc.',qty:10,buy:80},MSFT={sym:'MSFT',name:'Microsoft Corporation',qty:5,buy:90};

test('neu/ ist aus dem aktuellen Stand gebaut',()=>{
 expect(read('neu/index.html')===buildPage(),'Bitte „npm run neu“ ausführen').toBe(true);
 expect(read('neu/sw.js')===buildWorker(),'Bitte „npm run neu“ ausführen').toBe(true);
});

test('Beide Fassungen nebeneinander: dieselben Daten, jede startet offline',async({browser},info)=>{
 test.skip(!!process.env.ANDROID,'Die Handy-App enthält nur eine Fassung');
 const context=await browser.newContext({baseURL:info.project.use.baseURL}),old=await context.newPage(),problems=await simulate(context,old);
 await old.goto('/index.html');
 await old.evaluate(s=>{for(const k in s)localStorage.setItem(k,JSON.stringify(s[k]))},{keys:KEYS,pos:[AAPL]});
 await old.reload();
 await expect(old.locator('#total')).toHaveText('1.000,00 €');
 const neu=await context.newPage();
 await neu.goto('/neu/index.html');
 await expect(neu.locator('#total')).toHaveText('1.000,00 €');
 // Änderungen gehen in beide Richtungen, ohne neu zu laden
 const edit=async(page,qty)=>{await openPosition(page,'AAPL');await page.locator('#actEdit').click();await page.locator('#eform [name=qty]').fill(qty);await page.locator('#eform button').click();await expect(page.locator('#editbox')).toBeHidden();await page.locator('#homebtn').click()};
 await edit(neu,'20');
 await expect(old.locator('#total')).toHaveText('2.000,00 €');
 await edit(old,'30');
 await expect(neu.locator('#total')).toHaveText('3.000,00 €');
 // Zwei Service Worker mit je eigenem Bereich und Cache
 for(const p of [old,neu])await p.evaluate(()=>navigator.serviceWorker.ready.then(()=>{}));
 await expect.poll(()=>old.evaluate(async()=>(await navigator.serviceWorker.getRegistrations()).map(r=>new URL(r.scope).pathname).sort())).toEqual(['/','/neu/']);
 await expect.poll(()=>old.evaluate(async()=>{const out={};for(const n of await caches.keys())out[n]=(await(await caches.open(n)).keys()).length;return out})).toEqual({'depot-app-1':10,'depot-neu-1':9});
 await context.setOffline(true);
 for(const p of [old,neu]){await p.reload();await expect(p.locator('#total')).toHaveText('3.000,00 €')}
 await expect(neu).toHaveURL(/\/neu\/index\.html$/);
 expect((await neu.locator('#sort').getAttribute('class'))).toContain('seg');
 expect(await old.locator('#sheet').count()).toBe(0);
 await context.close();
 expect(problems.filter(p=>!/ERR_INTERNET|Nicht nachgebaute/.test(p))).toEqual([]);
});

test.describe('Nur neue Fassung',()=>{
 test.skip(!NEU,'läuft mit FASSUNG=neu');
 const top=page=>page.locator('#sheet .panel').evaluate(e=>Math.round(e.getBoundingClientRect().top));
 // Steht das Fenster, setzt die Feder keine Verschiebung mehr
 const rest=async page=>{await expect.poll(()=>page.locator('#sheet .panel').evaluate(e=>e.style.transform)).toBe('');return top(page)};
 const pull=async(page,dy,ms,steps=10)=>{
  const g=await page.locator('#sheet .grab').boundingBox(),x=g.x+60,y=g.y+20;
  await page.mouse.move(x,y);await page.mouse.down();
  for(let i=1;i<=steps;i++){await page.mouse.move(x,y+dy*i/steps);await page.waitForTimeout(ms/steps)}
 };

 test('Fenster: folgt dem Finger, federt zurück, schließt bei weitem Zug und bei Schwung',async({device})=>{
  const page=await device({storage:{pos:[AAPL]}}),form=page.locator('#sform');
  await openPosition(page,'AAPL');
  await page.locator('#actSell').click();
  await expect(page.locator('#sheett')).toHaveText('Verkauf erfassen');
  await expect(form.locator('[name=qty]')).toBeFocused();
  const y=await rest(page);
  await pull(page,60,200);
  expect(Math.abs(await top(page)-y-60)).toBeLessThanOrEqual(2);
  // Kurz stehen bleiben: kein Schwung, also zurück
  await page.waitForTimeout(150);await page.mouse.up();
  expect(await rest(page)).toBe(y);
  await expect(form).toBeVisible();
  // Nach oben nur schwer
  await pull(page,-120,200);
  expect(y-await top(page)).toBeLessThan(40);
  await page.waitForTimeout(150);await page.mouse.up();
  expect(await rest(page)).toBe(y);
  await pull(page,280,300);await page.waitForTimeout(150);await page.mouse.up();
  await expect(form).toBeHidden();
  await page.locator('#actSell').click();await rest(page);
  await pull(page,70,60,4);await page.mouse.up();
  await expect(form).toBeHidden();await expect(page.locator('#sheet')).toBeHidden();
 });

 test('Fenster: Escape, Schließen und Tippen daneben; beim Schließen sofort wieder zu öffnen',async({device})=>{
  const page=await device({storage:{pos:[AAPL]}});
  await openPosition(page,'AAPL');
  for(const [btn,id,title] of [['actPos','qform','Kauf erfassen'],['actDiv','dform','Dividende erfassen'],['actEdit','editbox','Position bearbeiten']]){
   await page.locator('#'+btn).click();
   await expect(page.locator('#sheett')).toHaveText(title);await expect(page.locator('#'+id)).toBeVisible();
   if(id==='qform')await page.keyboard.press('Escape');
   else if(id==='dform')await page.locator('#sheetx').click();
   else await page.mouse.click(180,20);
   await expect(page.locator('#sheet')).toBeHidden();
  }
  // Während des Schließens ist die Seite schon bedienbar
  await page.evaluate(()=>{$('actSell').click();showForm(null);$('actPos').click()});
  await expect(page.locator('#qform')).toBeVisible();await expect(page.locator('#sform')).toBeHidden();
  await expect(page.locator('#sheett')).toHaveText('Kauf erfassen');
  expect(await page.evaluate(()=>document.querySelector('main').inert)).toBe(true);
  await page.keyboard.press('Escape');
  await expect(page.locator('#sheet')).toBeHidden();
  expect(await page.evaluate(()=>document.querySelector('main').inert)).toBe(false);
  // Position hinzufügen und eine Rückfrage darüber: Escape schließt immer nur das Oberste
  await page.locator('#homebtn').click();await page.locator('#addbtn').click();
  const f=page.locator('#add');
  await f.locator('[name=sym]').fill('MSFT');await f.locator('[name=qty]').fill('1.250');await f.locator('[name=buy]').fill('1');
  // Steht das Fenster, gibt es dahinter nichts zu rollen
  await expect.poll(()=>page.locator('#modal').evaluate(e=>[e.scrollTop,e.scrollHeight-e.clientHeight])).toEqual([0,0]);
  await f.getByRole('button',{name:'Position speichern'}).click();
  await expect(page.locator('#ask')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#ask')).toBeHidden();await expect(page.locator('#modal')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#modal')).toBeHidden();
 });

 test('Farben folgen dem System, auch in den Diagrammen und während die App offen ist',async({device})=>{
  const page=await device({storage:{pos:[AAPL]}});
  const look=()=>page.evaluate(()=>[getComputedStyle(document.body).backgroundColor,hchart.options().layout.background.color,chart.options().layout.background.color,hv.options().lineColor]);
  await page.emulateMedia({colorScheme:'light'});
  await expect.poll(look).toEqual(['rgb(237, 240, 243)','#fff','#fff','#1f55e0']);
  await page.emulateMedia({colorScheme:'dark'});
  await expect.poll(look).toEqual(['rgb(0, 0, 0)','#14171b','#14171b','#83a2ff']);
 });

 test('Verlauf und Aktienchart lassen sich nicht über den ersten und letzten Wert hinaus schieben',async({device})=>{
  test.skip(!!process.env.ANDROID,'zieht mit der Maus');
  const T=Date.now(),hist=Array.from({length:120},(_,i)=>({t:T-(120-i)*36e5,v:900+i,c:800}));
  // Auch ein früher gespeicherter Ausschnitt im Leeren wird zurechtgerückt
  const page=await device({storage:{pos:[AAPL],hist,hrange:'1m',hviews:{'1m€':{from:-60,to:60,price:null}}}});
  // Leerer Platz links und rechts in Pixeln, von der Mitte des ersten und letzten Werts
  const empty=(c,s)=>page.evaluate(([c,s])=>{const C=c==='hchart'?hchart:chart,S=s==='hv'?hv:series,t=C.timeScale(),d=S.data(),r=t.getVisibleLogicalRange(),step=t.width()/(r.to-r.from);return[Math.max(0,t.logicalToCoordinate(0))-step,Math.max(0,t.width()-t.logicalToCoordinate(d.length-1))-step]},[c,s]);
  const check=async(id,c,s)=>{
   const full=async()=>{for(const x of await empty(c,s))expect(x).toBeLessThan(2)},span=()=>page.evaluate(c=>{const r=(c==='hchart'?hchart:chart).timeScale().getVisibleLogicalRange();return r.to-r.from},c),b=await page.locator(id).boundingBox();
   const drag=async(a,z)=>{await page.mouse.move(b.x+b.width*a,b.y+60);await page.mouse.down();await page.mouse.move(b.x+b.width*z,b.y+60,{steps:8});await page.waitForTimeout(120);await page.mouse.up();await page.waitForTimeout(150)};
   await full();
   // Ganz herausgezoomt und in beide Richtungen gezogen
   await page.mouse.move(b.x+b.width*.4,b.y+60);for(let i=0;i<8;i++)await page.mouse.wheel(0,400);
   await full();await drag(.1,.7);await full();await drag(.7,.1);await full();
   // Hineingezoomt lässt sich weiter schieben, bis zum Rand
   await page.evaluate(c=>{const t=(c==='hchart'?hchart:chart).timeScale();t.setVisibleLogicalRange({from:8,to:14})},c);
   const from=()=>page.evaluate(c=>(c==='hchart'?hchart:chart).timeScale().getVisibleLogicalRange().from,c),at=await from(),wide=await span();
   await drag(.2,.4);
   expect(await from()).toBeLessThan(at-.5);expect(Math.abs(await span()-wide)).toBeLessThan(.1);
   for(let i=0;i<4;i++)await drag(.05,.75);
   await full();expect(Math.abs(await span()-wide)).toBeLessThan(.1);
  };
  await expect.poll(()=>page.evaluate(()=>hv.data().length)).toBeGreaterThan(100);
  await check('#hchart','hchart','hv');
  await openPosition(page,'AAPL');
  await expect.poll(()=>page.evaluate(()=>series.data().length)).toBeGreaterThan(10);
  await check('#chart','chart','series');
 });

 test('Weniger Bewegung: Fenster blenden nur ein und aus',async({device})=>{
  const page=await device({storage:{pos:[AAPL]}});
  await page.emulateMedia({reducedMotion:'reduce'});
  await openPosition(page,'AAPL');
  await page.locator('#actSell').click();
  const seen=await page.evaluate(()=>new Promise(ok=>{const s=new Set(),t0=performance.now();(function f(){s.add(document.querySelector('#sheet .panel').style.transform);performance.now()-t0<300?requestAnimationFrame(f):ok([...s])})()}));
  expect(seen).toEqual(['']);
  await page.keyboard.press('Escape');
  await expect(page.locator('#sheet')).toBeHidden();
 });

 test('Beim Rollen stehen Titel und Wert oben, Antippen führt nach oben',async({device})=>{
  const page=await device({storage:{pos:[AAPL,MSFT]}}),bar=page.locator('#topbar');
  await expect(bar).toBeHidden();
  await page.evaluate(()=>{document.querySelector('main').style.paddingBottom='900px';scrollTo(0,400)});
  await expect(bar).toBeVisible();
  await expect(bar).toHaveAttribute('data-v',await page.locator('#total').innerText());
  await bar.click();
  await expect.poll(()=>page.evaluate(()=>scrollY)).toBe(0);
  await expect(bar).toBeHidden();
  // Ausgeblendete Beträge stehen auch oben nicht
  await page.locator('#eyebtn').click();
  await page.evaluate(()=>scrollTo(0,400));
  await expect(bar).toBeVisible();await expect(bar).toHaveAttribute('data-v','');
 });

 test('Großer Bildschirm: Leiste links, zwei Spalten, nichts ragt heraus',async({device})=>{
  test.skip(!!process.env.ANDROID,'nur am Rechner');
  const page=await device({storage:{pos:[AAPL,MSFT],watch:[{sym:'TSLA',name:'Tesla, Inc.'}]}}),box=id=>page.locator(id).boundingBox();
  for(const [w,h] of [[900,700],[1100,800],[1440,900],[1920,1080]]){
   await page.setViewportSize({width:w,height:h});
   for(const id of ['watchbtn','searchbtn','toolbtn','setbtn','homebtn']){
    await page.locator('#'+id).click();
    await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(0);
   }
   const nav=await box('#nav'),hist=await box('#histbox'),list=await box('#list');
   expect(nav.x).toBe(0);expect(nav.height).toBe(h);expect(hist.x).toBeGreaterThanOrEqual(nav.width);
   if(w>=1100)expect(list.x).toBeGreaterThan(hist.x+hist.width);
  }
  await openPosition(page,'AAPL');
  await page.locator('#actSell').click();
  await expect.poll(async()=>{const p=await box('#sheet .panel');return Math.abs(p.x+p.width/2-960)<2&&Math.abs(p.y+p.height/2-540)<2}).toBe(true);
 });
});
