// Barrierefreiheit: prüft jede Ansicht in Hell und Dunkel mit axe-core gegen die Regeln der WCAG 2.1, Stufe AA.
const {readFileSync}=require('fs');
const {test,expect,openPosition}=require('./helpers');
const axe=readFileSync(require.resolve('axe-core/axe.min.js'),'utf8');

const pos=[{sym:'AAPL',name:'Apple Inc.',qty:10,buy:80,target:150},{sym:'MSFT',name:'Microsoft Corporation',qty:2,buy:250}];
const storage={pos,sales:[{id:1,d:'2026-01-05',sym:'TSLA',name:'Tesla, Inc.',qty:1,price:120,buy:100}],watch:[{sym:'TSLA',name:'Tesla, Inc.'}]};
// Ausgenommen ist nur meta-viewport: Die Seite lässt sich absichtlich nicht mit zwei Fingern vergrößern, weil diese Geste den Diagrammen gehört.
async function check(page,where){
 // Laufende Übergänge zeigen Zwischenfarben, die nicht zählen
 await page.waitForTimeout(500);
 await page.evaluate(axe);
 const found=await page.evaluate(()=>axe.run(document,{runOnly:['wcag2a','wcag2aa','wcag21a','wcag21aa'],rules:{'meta-viewport':{enabled:false}}}).then(r=>r.violations.map(v=>v.id+': '+v.nodes.map(n=>n.target.join(' ')+' '+(n.any[0]?n.any[0].message:'')).join(' | '))));
 expect.soft(found,where).toEqual([]);
}
for(const farbe of ['hell','dunkel'])test('Alle Ansichten sind barrierefrei: '+farbe,async({device})=>{
 const page=await device({storage:{...storage,farbe}});
 await expect(page.locator('#list .row')).toHaveCount(2);
 await check(page,'Depot');
 await page.locator('#salebox summary').click();
 await check(page,'Verkäufe');
 await page.locator('#addbtn').click();
 await check(page,'Position hinzufügen');
 await page.locator('#cancel').click();
 for(const [b,name] of [['#watchbtn','Watchlist'],['#searchbtn','Suche'],['#toolbtn','Analysen'],['#setbtn','Einstellungen']]){
  await page.locator(b).click();
  await check(page,name);
 }
 await page.locator('#homebtn').click();
 await openPosition(page,'AAPL');
 await check(page,'Aktie');
 for(const b of ['#actPos','#actSell','#actDiv','#actEdit']){
  await page.locator(b).click();
  await check(page,'Fenster '+b);
  await page.locator('#sheetx').click();
 }
});

test('Datenschutzseite und Fehlerseite sind barrierefrei',async({page})=>{
 for(const colorScheme of ['light','dark'])for(const f of ['datenschutz.html','404.html']){
  await page.emulateMedia({colorScheme});
  await page.goto('/'+f);
  await check(page,f+' '+colorScheme);
 }
});
