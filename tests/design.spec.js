// Design: Fenster zum Wegziehen, Diagrammränder, Hell und Dunkel, großer Bildschirm, Börsentage. Dazu die Weiterleitung von /neu/.
const {test,expect,local,openPosition,simulate,KEYS}=require('./helpers');
const AAPL={sym:'AAPL',name:'Apple Inc.',qty:10,buy:80},MSFT={sym:'MSFT',name:'Microsoft Corporation',qty:5,buy:90};
const top=page=>page.locator('#sheet .panel').evaluate(e=>Math.round(e.getBoundingClientRect().top));
// Steht das Fenster, setzt die Feder keine Verschiebung mehr
const rest=async page=>{await expect.poll(()=>page.locator('#sheet .panel').evaluate(e=>e.style.transform)).toBe('');return top(page)};
const pull=async(page,dy,ms,steps=10)=>{
 const g=await page.locator('#sheet .grab').boundingBox(),x=g.x+60,y=g.y+20;
 await page.mouse.move(x,y);await page.mouse.down();
 for(let i=1;i<=steps;i++){await page.mouse.move(x,y+dy*i/steps);await page.waitForTimeout(ms/steps)}
};

test('Fenster: folgt dem Finger, federt zurück, schließt bei weitem Zug und bei Schwung',async({device,phone})=>{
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
 // In der App mit einem echten Wisch: Die Mausbefehle kommen im Emulator zu langsam an, um Schwung zu ergeben
 if(phone){
  // Die Seite beginnt je nach Android unter der Statusleiste: Ein Tipp an den Rand des Fensters zeigt, wo die Finger ankommen
  const g=await page.locator('#sheet .grab').boundingBox(),dpr=await page.evaluate(()=>{window.at=null;addEventListener('touchstart',e=>{window.at=e.touches[0].clientY},{once:true,capture:true});return devicePixelRatio});
  await phone.shell(`input tap ${Math.round((g.x+8)*dpr)} ${Math.round((g.y+60)*dpr)}`);
  await expect.poll(()=>page.evaluate(()=>window.at)).not.toBe(null);
  const off=g.y+60-await page.evaluate(()=>window.at),wipe=(y1,y2,ms)=>phone.shell(['input swipe',g.x+60,y1+off,g.x+60,y2+off].map(v=>typeof v==='number'?Math.round(v*dpr):v).join(' ')+' '+ms);
  // Neben dem Fenster und an seinem Inhalt gewischt: Die Seite dahinter bleibt stehen
  const y0=await page.evaluate(()=>scrollY);
  await wipe(g.y-60,g.y-260,300);await wipe(g.y+160,g.y-60,300);
  await page.waitForTimeout(600);
  expect(await page.evaluate(()=>scrollY)).toBe(y0);
  await expect(form).toBeVisible();
  // Der Emulator hebt den Finger oft erst 80 bis 130 ms nach der letzten Bewegung. Das ist kein Schwung, und das Fenster federt zu Recht zurück.
  // Deshalb das wirkliche Tempo messen und nur dann wiederholen
  await page.evaluate(()=>{window.trail=[];for(const t of ['pointerdown','pointermove','pointerup'])document.querySelector('#sheet .grab').addEventListener(t,e=>trail.push([t,e.timeStamp,e.clientY]))});
  for(let n=1;n<=15;n++){
   await page.evaluate(()=>{trail.length=0});
   await wipe(g.y+20,g.y+110,80);
   await expect.poll(()=>page.evaluate(()=>trail.some(x=>x[0]==='pointerup'))).toBe(true);
   const t=await page.evaluate(()=>trail),up=t[t.length-1][1],moves=t.filter(x=>x[0]!=='pointerup'),last=moves[moves.length-1],old=moves.find(x=>last[1]-x[1]<=90);
   const speed=up-last[1]>80||last===old?0:(last[2]-old[2])/(last[1]-old[1])*1e3;
   console.log('Wisch '+n+': '+Math.round(speed)+' Punkte je Sekunde, '+JSON.stringify(t.map(x=>[x[0].slice(7),Math.round(x[1]-t[0][1]),Math.round(x[2]-t[0][2])])));
   if(speed>700)break;
   expect(await rest(page)).toBe(Math.round(g.y));await expect(form).toBeVisible();
  }
 }else{await pull(page,70,60,4);await page.mouse.up()}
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
 test.skip(!!process.env.ANDROID,'In der App meldet Android die Farbe, das prüft tests-android/app.spec.js');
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
 const empty=(c,s)=>page.evaluate(([c,s])=>{const C=c==='hchart'?hchart:chart,S=s==='hv'?hv:series,t=C.timeScale(),d=S.data(),r=t.getVisibleLogicalRange();if(!r)return[1e3];/* noch nicht gezeichnet */const step=t.width()/(r.to-r.from);return[Math.max(0,t.logicalToCoordinate(0))-step,Math.max(0,t.width()-t.logicalToCoordinate(d.length-1))-step]},[c,s]);
 const check=async(id,c,s)=>{
  const full=()=>expect.poll(async()=>Math.max(...await empty(c,s))).toBeLessThan(2),span=()=>page.evaluate(c=>{const r=(c==='hchart'?hchart:chart).timeScale().getVisibleLogicalRange();return r.to-r.from},c),b=await page.locator(id).boundingBox();
  const drag=async(a,z)=>{await page.mouse.move(b.x+b.width*a,b.y+60);await page.mouse.down();await page.mouse.move(b.x+b.width*z,b.y+60,{steps:8});await page.waitForTimeout(120);await page.mouse.up();await page.waitForTimeout(150)};
  await full();
  // Ganz herausgezoomt und in beide Richtungen gezogen
  await page.mouse.move(b.x+b.width*.4,b.y+60);for(let i=0;i<8;i++)await page.mouse.wheel(0,400);
  await full();await drag(.1,.7);await full();await drag(.7,.1);await full();
  // Hineingezoomt lässt sich weiter schieben, bis zum Rand
  await page.evaluate(c=>{const t=(c==='hchart'?hchart:chart).timeScale();t.setVisibleLogicalRange({from:8,to:14})},c);
  const from=()=>page.evaluate(c=>(c==='hchart'?hchart:chart).timeScale().getVisibleLogicalRange().from,c);
  // Der Ausschnitt gilt erst mit dem nächsten Zeichnen
  await expect.poll(from).toBeCloseTo(8,0);
  const at=await from(),wide=await span();
  await drag(.2,.4);
  await expect.poll(from).toBeLessThan(at-.5);await expect.poll(async()=>Math.abs(await span()-wide)).toBeLessThan(.1);
  for(let i=0;i<4;i++)await drag(.05,.75);
  await full();await expect.poll(async()=>Math.abs(await span()-wide)).toBeLessThan(.1);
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

test('Darstellung: Hell und Dunkel lassen sich festlegen und bleiben nach dem Neuladen',async({device})=>{
 test.skip(!!process.env.ANDROID,'In der App meldet Android die Farbe, das prüft tests-android/app.spec.js');
 const page=await device({storage:{pos:[AAPL]}});
 const look=()=>page.evaluate(()=>[getComputedStyle(document.body).backgroundColor,hchart.options().layout.background.color,document.querySelector('meta[name=theme-color]').content,getComputedStyle(document.documentElement).colorScheme]);
 const light=['rgb(237, 240, 243)','#fff','#edf0f3','light'],dark=['rgb(0, 0, 0)','#14171b','#000000','dark'],pick=t=>page.locator('#farbe').getByRole('button',{name:t}).click();
 await page.emulateMedia({colorScheme:'light'});
 await expect.poll(look).toEqual(light);
 await page.locator('#setbtn').click();
 await expect(page.locator('#farbe [aria-pressed=true]')).toHaveText('Wie das Gerät');
 await pick('Dunkel');
 expect(await look()).toEqual(dark);
 await expect(page.locator('#farbe [aria-pressed=true]')).toHaveText('Dunkel');
 await page.reload();
 await expect.poll(look).toEqual(dark);
 await page.locator('#setbtn').click();
 await pick('Hell');
 await page.emulateMedia({colorScheme:'dark'});
 expect(await look()).toEqual(light);
 await pick('Wie das Gerät');
 expect(await look()).toEqual(dark);
 // Die Wahl gilt je Gerät und steht nicht in der Sicherung
 expect(await page.evaluate(()=>makeBackup().text)).not.toContain('farbe');
});

test('In der Handy-App färben sich Leisten und Hintergrund mit',async({device})=>{
 test.skip(!!process.env.ANDROID,'Handy-Seite nachgebaut');
 const page=await device({native:true,storage:{pos:[AAPL]}});
 await page.locator('#setbtn').click();
 await page.locator('#farbe').getByRole('button',{name:'Hell'}).click();
 await expect.poll(()=>page.evaluate(()=>[phone.color,phone.calls.slice(-2)])).toEqual(['hell',['Farbe.set','SystemBars.setStyle']]);
 // Einen Wechsel bei laufender App meldet Android. Er zählt nur ohne eigene Wahl
 const dark=()=>page.evaluate(()=>document.documentElement.classList.contains('dark'));
 await page.evaluate(()=>phone.turn(true));expect(await dark()).toBe(false);
 await page.locator('#farbe').getByRole('button',{name:'Wie das Gerät'}).click();
 await expect.poll(dark).toBe(true);
 await page.evaluate(()=>phone.turn(false));expect(await dark()).toBe(false);
 await page.reload();
 await page.evaluate(()=>phone.turn(true));expect(await dark()).toBe(true);
});

test('Börsentage: Feiertage und verkürzte Tage stimmen mit dem Kalender der NYSE überein',async({device})=>{
 const page=await device({keys:null}),list=y=>page.evaluate(y=>{const h=holidays(y);return[Object.keys(h.off).sort(),Object.keys(h.early).sort()].map(l=>l.map(d=>d.slice(5)).join(' '))},y);
 // Quelle: Pressemitteilung der ICE zum Handelskalender 2026 bis 2028
 expect(await list(2026)).toEqual(['01-01 01-19 02-16 04-03 05-25 06-19 07-03 09-07 11-26 12-25','11-27 12-24']);
 expect(await list(2027)).toEqual(['01-01 01-18 02-15 03-26 05-31 06-18 07-05 09-06 11-25 12-24','11-26']);
 expect(await list(2028)).toEqual(['01-17 02-21 04-14 05-29 06-19 07-04 09-04 11-23 12-25','07-03 11-24']);
});

test('Hinweis an den Diagrammen, wenn die Börse ganztägig geschlossen ist oder früher schließt',async({device})=>{
 // Die Uhr des Tests steht, die Kursquelle meldet dazu passend offen oder geschlossen
 const at=async(time,clock,storage={})=>{
  const page=await device({storage:{pos:[AAPL],...storage},market:{rate:.5,stocks:{AAPL:{name:'Apple Inc.',price:200,prev:190}},clock}});
  await page.clock.setFixedTime(new Date(time));
  await page.reload();
  await expect(page.locator('#market')).toContainText('Börse');
  return page;
 };
 const shut=next=>({is_open:false,next_open:next,next_close:next}),days=p=>p.locator('#hdays');
 let p=await at('2026-12-24T15:00:00Z',{is_open:true,next_open:'2026-12-28T14:30:00Z',next_close:'2026-12-24T18:00:00Z'});
 await expect(days(p)).toHaveText('US-Börse heute verkürzt (Heiligabend), Schluss um 19:00 Uhr. US-Börse am Freitag, 25.12. ganztägig geschlossen: Weihnachten.');
 await expect(p.locator('#market')).toContainText('Börse offen bis 19:00');
 // Dasselbe am Chart der Aktie
 await openPosition(p,'AAPL');
 await expect(p.locator('#cdays')).toHaveText(/Schluss um 19:00 Uhr\. .*Weihnachten\.$/);

 p=await at('2026-12-25T15:00:00Z',shut('2026-12-28T14:30:00Z'));
 await expect(days(p)).toHaveText('US-Börse heute ganztägig geschlossen: Weihnachten. Nächster Handelstag: Montag, 28.12.');
 await expect(p.locator('#market')).toContainText('Börse geschlossen (Weihnachten)');
 await expect(p.locator('#market')).not.toContainText('Vorbörse');

 // Danach steht der Feiertag beim gezeigten Zeitraum, sofern es dort Werte gibt
 const T=Date.parse('2026-12-29T15:00:00Z'),hist=Array.from({length:12},(_,i)=>({t:T-(12-i)*12*36e5,v:900+i,c:800}));
 p=await at('2026-12-29T15:00:00Z',{is_open:true,next_open:'2026-12-30T14:30:00Z',next_close:'2026-12-29T21:00:00Z'},{hist,hrange:'1w'});
 await expect(days(p)).toHaveText('Im gezeigten Zeitraum ganztägig geschlossen: 25.12. (Weihnachten).');

 // Außerplanmäßig: nur die Kursquelle weiß davon
 p=await at('2027-03-10T16:00:00Z',shut('2027-03-11T14:30:00Z'));
 await expect(days(p)).toHaveText('US-Börse heute ganztägig geschlossen: außerplanmäßig. Nächster Handelstag: Donnerstag, 11.03.');

 // Gewöhnlicher Tag vor Öffnung: kein Hinweis
 p=await at('2027-03-10T13:00:00Z',shut('2027-03-10T14:30:00Z'));
 await expect(p.locator('#market')).toContainText('Vorbörse');
 await expect(days(p)).toBeHidden();
});

test('Die Adresse der Vergleichsfassung führt zur App, Daten bleiben, ihr Service Worker und Cache verschwinden',async({browser},info)=>{
 test.skip(!!process.env.ANDROID,'nur auf der Webseite');
 const context=await browser.newContext({baseURL:info.project.use.baseURL}),page=await context.newPage();
 await page.goto('/neu/manifest.webmanifest');
 await page.evaluate(async()=>{
  localStorage.setItem('probe','bleibt');
  await(await caches.open('depot-neu-1')).put('/neu/x',new Response('alt'));
  await caches.open('depot-app-1');
  await navigator.serviceWorker.register('/neu/sw.js',{scope:'/neu/'});
 });
 await page.goto('/neu/?a=1');
 await expect(page).toHaveURL(/^[^/]+\/\/[^/]+\/\?a=1$/);
 expect(await page.evaluate(()=>localStorage.getItem('probe'))).toBe('bleibt');
 await expect.poll(()=>page.evaluate(async()=>[(await navigator.serviceWorker.getRegistrations()).filter(r=>r.scope.endsWith('/neu/')).length,(await caches.keys()).filter(k=>k!=='depot-app-1').length])).toEqual([0,0]);
 await context.close();
});

test('Wischen auf oder neben einem Fenster rollt die Seite dahinter nicht',async({browser},info)=>{
 test.skip(!!process.env.ANDROID,'der Fenster-Test wischt dort mit dem Gerät');
 const context=await browser.newContext({baseURL:info.project.use.baseURL,hasTouch:true,isMobile:true,viewport:{width:390,height:800}}),page=await context.newPage();
 await simulate(context,page);
 await page.goto('/index.html');
 await page.evaluate(([k,p])=>{localStorage.setItem('keys',JSON.stringify(k));localStorage.setItem('pos',JSON.stringify([p]))},[KEYS,AAPL]);
 await page.reload();
 await openPosition(page,'AAPL');
 await page.evaluate(()=>{document.querySelector('main').style.paddingBottom='900px';scrollTo(0,300)});
 const cdp=await context.newCDPSession(page),y=()=>page.evaluate(()=>Math.round(scrollY));
 const wipe=async(y1,y2)=>{
  const send=(type,y)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x:100,y}]});
  await send('touchStart',y1);
  for(let i=1;i<=8;i++){await send('touchMove',y1+(y2-y1)*i/8);await page.waitForTimeout(10)}
  await send('touchEnd');await page.waitForTimeout(400);
 };
 await page.locator('#actSell').click();
 const g0=await rest(page),at=await y();
 for(const [a,z] of [[g0-60,g0-260],[g0-260,g0-60],[g0+200,g0-60]]){await wipe(a,z);expect(await y()).toBe(at)}
 await expect(page.locator('#sform')).toBeVisible();
 await wipe(g0+20,g0+110);
 await expect(page.locator('#sheet')).toBeHidden();
 // Ohne Fenster rollt die Seite wieder
 await wipe(500,300);
 expect(await y()).toBeGreaterThan(at+50);
 await context.close();
});
