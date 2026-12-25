// Kompakte Ansichten: Tabelle mit kleinen Kurven, Kennzahlen der Aktie, Weg zum Kursziel, Kurzfassungen in „Analysen“
const {test,expect,local,openPosition}=require('./helpers');
const {world}=require('./kurse');
const AAPL={sym:'AAPL',name:'Apple Inc.',qty:10,buy:80},MSFT={sym:'MSFT',name:'Microsoft Corporation',qty:5,buy:100};
const market=()=>{
 const w=world(),b=world({own:.02,seed:9,beta:.6}),x={total:w.total,price:w.price};
 return{rate:.5,fx:w.fx,stocks:{AAPL:{name:'Apple Inc.',price:200,prev:190},MSFT:{name:'Microsoft Corporation',price:400,prev:410}},daily:{AAPL:x,MSFT:{total:b.total,price:b.price},SPY:{total:w.index,price:w.index}}};
};
const ownBars=page=>{const got=[];page.on('request',r=>{const u=new URL(r.url());if(u.searchParams.get('timeframe')==='1Day'&&u.searchParams.get('adjustment')==='all')got.push(u.searchParams.get('symbols'))});return got};

test('Kleine Kurven: einmal am Tag geladen, auch nach einem Neustart da, Fehler stören nicht',async({device})=>{
 const page=await device({market:market(),storage:{pos:[AAPL,MSFT]}}),lines=page.locator('#list polyline');
 await expect(lines).toHaveCount(2);
 // 20 Schlusskurse und der aktuelle Kurs
 expect((await lines.first().getAttribute('points')).split(' ')).toHaveLength(21);
 const got=ownBars(page);
 await page.reload();
 await expect(lines).toHaveCount(2);
 await expect(page.locator('#stat')).toContainText('Kurse von');
 expect(got).toEqual([]);
 for(const bad of ['kaputt','{"AAPL":7}','{"AAPL":["2026-01-01",[null,5,["x"]]]}']){
  const p=await device({storage:{pos:[AAPL]}});
  await p.addInitScript(v=>{localStorage.spark=v},bad);
  await p.reload();
  await expect(p.locator('#total')).toHaveText('1.000,00 €');
  await expect(p.locator('#list polyline')).toHaveCount(0);
 }
});

test('Tabelle: Gewinn als Betrag, nach Gewinn sortiert in Prozent, ausgeblendet ohne Beträge',async({device})=>{
 const page=await device({storage:{pos:[AAPL]}}),last=page.locator('#list .rt');
 await expect(last).toHaveText('1.000,00 €+200,00 €');
 await expect(page.locator('#list .dy')).toHaveText('+5,26 %');
 await expect(page.locator('#list .sb')).toHaveText('10 Stück, 100 %');
 await page.locator('#sort [value=gewinn]').click();
 await expect(last).toHaveText('1.000,00 €+25 %');
 await page.locator('#sort [value=wert]').click();
 await page.locator('#eyebtn').click();
 await expect(last.locator('.bl')).toHaveCount(1);
 await expect(last).toContainText('+25 %');
});

test('Tippen auf den Gewinn wechselt alle Zeilen zwischen Prozent und Euro, in jeder Sortierung',async({device})=>{
 const page=await device({market:market(),storage:{pos:[AAPL,MSFT]}}),row=s=>page.locator(`#list .row[data-sym=${s}]`),won=s=>row(s).locator('.rt>span');
 // Tippt auf die Zahl selbst, wie mit dem Finger
 const tap=async s=>{await won(s).scrollIntoViewIfNeeded();const b=await won(s).boundingBox();await page.mouse.click(b.x+b.width/2,b.y+b.height/2)};
 await page.locator('#sort [value=gewinn]').click();
 await expect(won('AAPL')).toHaveText('+25 %');
 await tap('AAPL');
 await expect(won('AAPL')).toHaveText('+200,00 €');
 await expect(won('MSFT')).toHaveText('+500,00 €');
 // Die Reihenfolge bleibt, und die Aktie öffnet sich nicht
 await expect(page.locator('#list .nm')).toHaveText(['Microsoft Corporation','Apple Inc.']);
 await expect(page.locator('#chartview')).toBeHidden();
 await page.reload();
 await expect(won('MSFT')).toHaveText('+500,00 €');
 // Ausgeblendete Beträge bleiben ausgeblendet
 await page.locator('#eyebtn').click();
 await expect(won('MSFT')).toHaveText('+100 %');
 await expect(page.locator('#list .sw:visible')).toHaveCount(0);
 await page.locator('#eyebtn').click();
 await tap('MSFT');
 await expect(won('AAPL')).toHaveText('+25 %');
 await expect(won('MSFT')).toHaveText('+100 %');
 // Jede Sortierung lässt sich umschalten, und die Wahl gilt auch in den anderen
 let euro=false;
 for(const by of ['name','heute','wert','gewinn']){
  await page.locator(`#sort [value=${by}]`).click();
  await expect(won('AAPL')).toHaveText(euro?'+200,00 €':'+25 %');
  await tap('AAPL');
  euro=!euro;
  await expect(won('AAPL')).toHaveText(euro?'+200,00 €':'+25 %');
  await expect(won('MSFT')).toHaveText(euro?'+500,00 €':'+100 %');
  await expect(page.locator('#chartview')).toBeHidden();
 }
 // Der Rest der Zeile öffnet weiterhin die Aktie, auch der Wert darüber
 await row('AAPL').locator('.rt b').click();
 await expect(page.locator('#chartview')).toBeVisible();
});

test('Aktie: Kennzahlen, diese Woche, Weg zum Kursziel und Reiter',async({device})=>{
 const m=market(),page=await device({market:m,storage:{pos:[AAPL,MSFT]}});
 await openPosition(page,'AAPL');
 await expect(page.locator('#cday')).toContainText('Heute+5,00 €+5,26 %Seit Kauf+200,00 €+25 %');
 // Letzter Schlusskurs vor dem Montag dieser Handelswoche
 const monday=await page.evaluate(()=>{const d=new Date(sessionDay()+'T12:00:00Z');d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7);return d.toISOString().slice(0,10)});
 const ref=m.daily.AAPL.price.filter(x=>x[0]<monday).pop()[1],week=((200/ref-1)*100).toLocaleString('de-DE',{maximumFractionDigits:2});
 await expect(page.locator('#cday')).toContainText('Diese Woche'+(200<ref?'':'+')+week+' %');
 await expect(page.locator('#posinfo')).toContainText('Bezahlt800,00 €Anteil50 %Heute+50,00 €');
 await page.locator('#setgoal').click();
 await expect(page.locator('#goal [name=target]')).toBeFocused();
 await page.locator('#goal [name=target]').fill('120');
 await page.locator('#goal button').click();
 await expect(page.locator('#editbox')).toBeHidden();
 await expect(page.locator('#posinfo')).toContainText('noch 20 % bis zum Kursziel 120,00 €');
 // Von 80 über 100 bis 120 €: die Hälfte
 await expect(page.locator('.goalbar u')).toHaveAttribute('style','width:50%');
 await page.locator('#riskbtn').click();
 await expect(page.locator('#riskprof')).toBeVisible();await expect(page.locator('#wrap')).toBeHidden();
 await page.locator('#simbtn').click();
 await expect(page.locator('#simbox')).toBeVisible();await expect(page.locator('#riskprof')).toBeHidden();
 await page.locator('#kursbtn').click();
 await expect(page.locator('#wrap')).toBeVisible();await expect(page.locator('#simbox')).toBeHidden();
 // Ausgeblendete Beträge: nichts zu bearbeiten, löschen geht weiter
 await page.locator('#eyebtn2').click();await page.locator('#actEdit').click();
 await expect(page.locator('#eform')).toBeHidden();await expect(page.locator('#goal')).toBeHidden();await expect(page.locator('#actDel')).toBeVisible();
});

test('Knöpfe stehen über der Leiste, bei offenem Formular darunter im Text; der Stern schaltet um',async({device})=>{
 const page=await device({market:market(),storage:{pos:[AAPL]}});
 await page.setViewportSize({width:360,height:560});
 await openPosition(page,'AAPL');
 // Im echten Handy lässt sich das Fenster nicht verkleinern, darum die Seite künstlich verlängern
 await page.evaluate(()=>{$('riskprof').after(Object.assign(document.createElement('div'),{style:'height:600px'}))});
 const gap=()=>page.evaluate(()=>Math.round($('nav').getBoundingClientRect().top-$('acts').getBoundingClientRect().bottom));
 await expect.poll(gap).toBe(10);
 await page.locator('#actSell').click();
 await expect(page.locator('#acts')).toHaveCSS('position','static');
 await page.locator('#sheetx').click();
 await expect.poll(gap).toBeGreaterThanOrEqual(0);
 await page.locator('#actWatch').click();
 await expect.poll(async()=>(await local(page,'watch')||[]).map(w=>w.sym)).toEqual(['AAPL']);
 await page.locator('#actWatch').click();
 await expect.poll(()=>local(page,'watch')).toEqual([]);
 await expect(page.locator('#title')).toHaveText('Apple Inc. (AAPL)');
});

test('Analysen: Ergebnisse stehen offen da, Szenario antippen zeigt Einzelheiten',async({device})=>{
 const page=await device({market:market(),storage:{pos:[AAPL,MSFT],progh:0}});
 await page.locator('#toolbtn').click();
 await expect(page.locator('#tptitle')).toHaveText('Prognose, 1 Monat');
 await expect(page.locator('#tphead')).toHaveText(/^[\d.]+ bis [\d.]+\s€$/);
 await expect(page.locator('#tpfoot')).toContainText(/Verlust in \d+ % der Fälle/);
 await expect(page.locator('#drbars .hb')).toHaveCount(2);
 await expect(page.locator('#clbar i')).toHaveCount(2);
 await expect(page.locator('#cllegend')).toContainText('Apple Inc. 50 %');
 await expect(page.locator('#stout')).toBeHidden();
 await page.locator('#stpick button').nth(2).click();
 await expect(page.locator('#stown')).toBeVisible();
 await page.locator('#stpick button').nth(2).click();
 await expect(page.locator('#stout')).toBeHidden();
 await page.locator('#eyebtn3').click();
 await expect(page.locator('#tphead')).toContainText('%');
 expect(await page.locator('#toolsview').innerText()).not.toContain('€');
 // Die Prognose der Startseite zeigt denselben mittleren Wert
 await page.locator('#eyebtn3').click();
 const mid=(await page.locator('#tpfoot span').first().textContent()).replace(/\D/g,'');
 await page.locator('#toolprogbtn').click();
 await expect(page.locator('#proginfo b').nth(1)).toBeVisible();
 expect(Math.round(parseFloat((await page.locator('#proginfo b').nth(1).textContent()).split('€')[0].replace(/\./g,'').replace(',','.')))).toBe(+mid);
});
