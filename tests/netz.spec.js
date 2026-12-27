// Langsames und abgebrochenes Netz beim ersten Besuch, wenn noch nichts gespeichert ist. Den späteren Start prüft offline.spec.js.
const {test,expect}=require('./helpers');
const AAPL={sym:'AAPL',name:'Apple Inc.',qty:10,buy:80};

test('Langsames Netz: erst die Oberfläche, die Kurse kommen nach',async({device})=>{
 const page=await device({storage:{pos:[AAPL]}});
 let free;const gate=new Promise(ok=>{free=ok});
 await page.route(u=>u.hostname.endsWith('alpaca.markets'),async r=>{await gate;await r.fallback()});
 // Erst beim Neuladen löschen: Vorher könnte die noch offene App die Kurse gleich wieder speichern
 await page.addInitScript(()=>localStorage.removeItem('prices'));
 await page.reload();
 // Ohne Kurse steht nie ein falscher Wert da, und alles lässt sich schon bedienen
 await expect(page.locator('#list .row')).toHaveCount(1);
 await expect(page.locator('#total')).toHaveText('–');
 await page.locator('#watchbtn').click();
 await expect(page.locator('#watchview')).toBeVisible();
 await page.locator('#homebtn').click();
 free();
 await expect(page.locator('#total')).toHaveText('1.000,00 €');
});

test('Erster Besuch über ein langsames Mobilnetz: nach höchstens 10 Sekunden bedienbar',async({browser,browserName})=>{
 test.skip(browserName!=='chromium','Drosseln kann nur Chromium');
 const context=await browser.newContext({serviceWorkers:'block'}),page=await context.newPage();
 await context.route(u=>u.hostname!=='127.0.0.1',r=>r.abort());
 const cdp=await context.newCDPSession(page);
 // Etwa 3G: 750 kbit/s, 200 ms Verzögerung. Der Testserver komprimiert nicht, GitHub Pages schon; dort geht es schneller.
 await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:200,downloadThroughput:750*128,uploadThroughput:250*128});
 const t0=Date.now();
 await page.goto('/index.html',{waitUntil:'commit'});
 await page.waitForFunction(()=>window.depotReady);
 console.log('Bedienbar nach '+(Date.now()-t0)+' ms');
 expect(Date.now()-t0).toBeLessThan(1e4);
 await context.close();
});
