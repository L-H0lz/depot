// Nur lesende Abrufe, ohne Schlüssel und ohne Konto: Hier darf nichts angelegt oder verändert werden.
const {test,expect}=require('@playwright/test');
const {readFileSync}=require('fs'),path=require('path');
const read=f=>readFileSync(path.join(__dirname,'..',f),'utf8');

test('Die App startet schnell und ohne Fehler',async({page})=>{
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto('');
 await page.waitForFunction(()=>window.depotReady);
 await page.locator('#homebtn').click();
 await expect(page.locator('#homeview')).toBeVisible();
 await expect(page.locator('#list')).toContainText('Noch keine Positionen');
 const t=await page.evaluate(()=>{const n=performance.getEntriesByType('navigation')[0];return{antwort:Math.round(n.responseStart),bereit:Math.round(n.domContentLoadedEventEnd),kb:Math.round([n,...performance.getEntriesByType('resource')].reduce((s,x)=>s+(x.transferSize||0),0)/1024)}});
 console.log('Ladezeit: erste Antwort '+t.antwort+' ms, bedienbar '+t.bereit+' ms, übertragen '+t.kb+' KB');
 expect(errors).toEqual([]);
 expect(t.bereit,'bedienbar in ms').toBeLessThan(5000);
 expect(t.kb,'Datenmenge in KB').toBeLessThan(600);
});

test('Veröffentlicht ist der Stand aus main',async({request})=>{
 test.skip(process.env.GITHUB_REF!=='refs/heads/main','nur auf main');
 // GitHub Pages braucht nach einem Merge einige Minuten
 for(const f of ['index.html','sw.js'])await expect.poll(async()=>await (await request.get(f+'?'+Date.now())).text()===read(f),{message:f,timeout:5e4}).toBe(true);
});

test('Datenschutz, Fehlerseite, Vorschaubild und Android-Download sind erreichbar',async({request})=>{
 for(const f of ['datenschutz.html','vorschau.png','icon-192.png','manifest.webmanifest','app/'])expect((await request.get(f)).status(),f).toBe(200);
 const lost=await request.get('gibt-es-nicht/unterseite');
 expect(lost.status()).toBe(404);
 expect(await lost.text()).toContain('Diese Seite gibt es nicht');
 expect((await request.head('https://github.com/L-H0lz/depot/releases/latest/download/depot.apk')).status(),'APK').toBe(200);
});

test('Kontodaten sind ohne Anmeldung gesperrt',async({request})=>{
 const project=read('index.html').match(/projectId:'([^']+)'/)[1],base='https://firestore.googleapis.com/v1/projects/'+project+'/databases/(default)/documents/users';
 for(const p of ['','/pruefung','/pruefung/data/watch','/pruefung/data/hist'])expect((await request.get(base+p)).status(),'users'+p).toBe(403);
});

test('Alle Dienste antworten',async({request})=>{
 const fx=await request.get('https://api.frankfurter.dev/v1/latest?base=USD&symbols=EUR');
 expect((await fx.json()).rates.EUR,'Wechselkurs').toBeGreaterThan(0);
 // Ohne Schlüssel lehnt ein laufender Dienst mit 4xx ab
 for(const u of ['https://data.alpaca.markets/v2/stocks/snapshots?symbols=SPY','https://identitytoolkit.googleapis.com/v1/accounts:lookup']){
  const s=(await request.get(u)).status();
  expect(s,u).toBeGreaterThanOrEqual(200);expect(s,u).toBeLessThan(500);
 }
});
