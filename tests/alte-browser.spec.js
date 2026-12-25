// Die App muss ab Chromium 66 laufen (Android 9, dessen Browser nie aktualisiert wurde). Version 1.0.14 startete dort wegen eines einzigen ||= nicht.
const fs=require('fs'),path=require('path'),acorn=require('acorn');
const {test,expect,appHtml,openPosition}=require('./helpers');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const html=appHtml(),files=[...html.matchAll(/<script[^>]*\ssrc="([^"]+)"/g)].map(m=>m[1]);
const inline=[...html.matchAll(/<script(?![^>]*\s(?:src=|type="application\/ld))[^>]*>([\s\S]*?)<\/script>/g)].map(m=>m[1]);

test('Alle Skripte sind für alte Browser lesbar',()=>{
 const check=(name,code,ecmaVersion)=>{
  try{acorn.parse(code,{ecmaVersion})}catch(e){throw Error(name+': zu neue Schreibweise bei „'+code.slice(Math.max(0,e.pos-60),e.pos+20)+'“ ('+e.message+')')}
 };
 // start-N.js zeigt die Meldung für noch ältere Browser und muss selbst überall laufen
 expect(files[0]).toMatch(/^start-\d+\.js$/);
 check(files[0],read(files[0]),5);
 for(const f of files.slice(1))check(f,read(f),2019);
 inline.forEach((code,i)=>check('index.html, Skript '+(i+1),code,2019));
});

test('Keine Funktionen, die alte Browser nicht kennen und start-N.js nicht nachrüstet',()=>{
 const code=[...inline,...files.filter(f=>/^(handy|simulation)/.test(f)).map(read)].join('\n');
 for(const re of [/\.replaceAll\(/,/\.at\(/,/\.flatMap\(/,/\.findLast/,/\.toSorted\(/,/\.toReversed\(/,/\.matchAll\(/,/structuredClone/,/randomUUID/,/Promise\.any\(/,/replaceChildren/,/globalThis/,/groupBy/,/queueMicrotask/,/hourCycle/,/\.showModal\(/])expect(code).not.toMatch(re);
 const css=html.match(/<style>([\s\S]*?)<\/style>/)[1];
 expect(css.replace(/@supports not \(inset:0\)/,'')).not.toMatch(/inset:|aspect-ratio|:is\(|:where\(|:has\(|:focus-visible|dvh|clamp\(/);
});

test('Läuft auch ohne die Funktionen, die in Chromium 66 fehlen',async({device})=>{
 const page=await device({storage:{pos:[{sym:'AAPL',name:'Apple Inc.',qty:10,buy:80}]}});
 await page.addInitScript(()=>{
  delete Object.hasOwn;delete Object.fromEntries;delete Array.prototype.flat;delete Promise.allSettled;delete AbortSignal.timeout;delete Blob.prototype.text;
  Object.defineProperty(Navigator.prototype,'locks',{configurable:true,get:()=>undefined});
 });
 await page.reload();
 await expect(page.locator('#total')).toHaveText('1.000,00 €');
 // Knöpfe als Raster kennt Chromium erst ab 83: das Symbol säße links statt in der Mitte
 expect(await page.evaluate(()=>[...document.querySelectorAll('button')].filter(b=>getComputedStyle(b).display.includes('grid')).map(b=>b.id))).toEqual([]);
 await openPosition(page,'AAPL');
 await expect(page.locator('#chartview')).toBeVisible();
 await page.locator('#setbtn').click();
 const text=await page.evaluate(()=>makeBackup().text);
 await page.locator('#bkfile').setInputFiles({name:'s.json',mimeType:'application/json',buffer:Buffer.from(text)});
 await page.locator('#aska').click();
 await expect(page.locator('#bkmsg')).toContainText('Wiederhergestellt: 1 Position');
});

test('Scheitert der Start, erscheint eine Erklärung statt einer Seite ohne Funktion',async({browser})=>{
 for(const [userAgent,want] of [['Mozilla/5.0 (Linux; Android 9; SM-G950F) AppleWebKit/537.36 Chrome/60.0.3112.107 Mobile Safari/537.36','Android 9, Chromium 60'],[undefined,'Browser zu alt']]){
  const context=await browser.newContext({userAgent,serviceWorkers:'block'}),page=await context.newPage();
  await page.route('**/*',r=>new URL(r.request().url()).pathname==='/index.html'?r.fulfill({contentType:'text/html; charset=utf-8',body:html.replace('let pos=read(','let pos=@read(')}):new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
  await page.goto('/index.html');
  await expect(page.locator('#startfail')).toContainText('Depot konnte nicht starten');
  await expect(page.locator('#startfail')).toContainText(want);
  await expect(page.locator('#startfail a')).toHaveCount(userAgent?2:0);
  await context.close();
 }
});
