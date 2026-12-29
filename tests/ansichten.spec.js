// Ansichten und Einstellungen: Sortierung, Kurs- und Verlaufschart, Watchlist, Firmenlogos, Passwort vergessen, Abmelden
const {logout,test,expect,FIRESTORE,local,openPosition}=require('./helpers');
const AAPL={sym:'AAPL',name:'Apple Inc.',qty:10,buy:80},MSFT={sym:'MSFT',name:'Microsoft Corporation',qty:2,buy:190},TSLA={sym:'TSLA',name:'Tesla, Inc.',qty:4,buy:200};
const DAY=864e5;
const pressed=(page,box)=>page.locator(box+' [aria-pressed=true]').allTextContents();
const order=(page,list)=>page.locator(list+' .row').evaluateAll(r=>r.map(x=>['Apple','Microsoft','Tesla'].find(n=>x.textContent.includes(n))));

test('Depot sortieren, auch nach einem Neustart',async({device})=>{
 const page=await device({storage:{pos:[TSLA,AAPL,MSFT]}});
 // Wert 1000/400/600 €, Gewinn +25/+5/-25 %, heute +5,3/-2,4/0 %
 await expect(page.locator('#total')).toHaveText('2.000,00 €');
 for(const [by,want] of [['wert',['Apple','Tesla','Microsoft']],['gewinn',['Apple','Microsoft','Tesla']],['heute',['Apple','Tesla','Microsoft']],['name',['Apple','Microsoft','Tesla']]]){
  await page.locator(`#sort [value=${by}]`).click();
  await expect.poll(()=>order(page,'#list')).toEqual(want);
 }
 await page.reload();
 await expect(page.locator('#sort [aria-pressed=true]')).toHaveText('A–Z');
 await expect.poll(()=>order(page,'#list')).toEqual(['Apple','Microsoft','Tesla']);
});

test('Watchlist sortieren und Aktie entfernen',async({device})=>{
 const page=await device({storage:{watch:[TSLA,AAPL,MSFT].map(({sym,name})=>({sym,name}))}});
 await page.locator('#watchbtn').click();
 await expect(page.locator('#wlist')).toContainText('200,00 €');
 for(const [by,want] of [['abc',['Apple','Microsoft','Tesla']],['wert_ab',['Microsoft','Tesla','Apple']],['wert_auf',['Apple','Tesla','Microsoft']],['aenderung',['Apple','Microsoft','Tesla']]]){
  await page.locator('#wsort').selectOption(by);
  await expect.poll(()=>order(page,'#wlist')).toEqual(want);
 }
 await page.locator('#wlist .row',{hasText:'Tesla'}).locator('.del').click();
 await expect.poll(()=>order(page,'#wlist')).toEqual(['Apple','Microsoft']);
 expect((await local(page,'watch')).map(w=>w.sym)).toEqual(['AAPL','MSFT']);
});

test('Kurschart: Zeiträume, Kerzen oder Linie und Zoom',async({device})=>{
 const page=await device({storage:{pos:[AAPL]}});
 await openPosition(page,'AAPL');
 const span=()=>page.evaluate(()=>{const r=chart.timeScale().getVisibleLogicalRange();return r.to-r.from});
 for(const b of await page.locator('#tfs button').all()){
  await b.click();
  await expect(b).toHaveAttribute('aria-pressed','true');
  expect((await pressed(page,'#tfs')).length).toBe(1);
  await expect.poll(()=>page.evaluate(()=>bars.length)).toBeGreaterThan(0);
  await expect(page.locator('#cmsg')).toBeHidden();
 }
 await page.locator('#tfs button').nth(1).click();
 await page.locator('#reset').click();
 await expect.poll(span).toBeGreaterThan(15);
 const full=await span();
 await page.locator('#zin').click();
 await expect.poll(span).toBeLessThan(full*.8);
 await page.locator('#zout').click();
 await expect.poll(span).toBeGreaterThan(full*.9);

 const line=await page.evaluate(()=>lineMode),mode=page.locator('#mode'),label=await mode.getAttribute('aria-label');
 await mode.click();
 expect(await page.evaluate(()=>lineMode)).toBe(!line);
 await expect(mode).not.toHaveAttribute('aria-label',label);
 await page.reload();
 expect(await page.evaluate(()=>lineMode)).toBe(!line);
});

test('Depotverlauf: Zeiträume, Wert oder Gewinn',async({device})=>{
 const T=Math.floor(Date.now()/6e5)*6e5,hist=[200,40,10,2].map(d=>({t:T-d*DAY,v:900,c:800}));
 const page=await device({storage:{pos:[AAPL],hist}});
 await expect(page.locator('#total')).toHaveText('1.000,00 €');
 // „Vergleich“ braucht Tageskurse und wird in vergleich.spec.js geprüft
 for(const box of ['#hr','#hm'])for(const b of await page.locator(box+' button',{hasNotText:'Vergleich'}).all()){
  await b.click();
  await expect(b).toHaveAttribute('aria-pressed','true');
  expect((await pressed(page,box)).length).toBe(1);
  await expect.poll(()=>page.evaluate(()=>hv.data().length)).toBeGreaterThan(0);
 }
 // „Gewinn“ bleibt gewählt: Wert minus eingesetztes Geld
 await page.locator('#hr button',{hasText:'Alles'}).click();
 await expect.poll(()=>page.evaluate(()=>hv.data()[0].value)).toBe(100);
 await page.locator('#hm button',{hasText:'Wert'}).click();
 await expect.poll(()=>page.evaluate(()=>hv.data()[0].value)).toBe(900);
});

test('Firmenlogos erscheinen mit öffentlichem Schlüssel, ein geheimer wird abgelehnt',async({device})=>{
 const page=await device({storage:{pos:[AAPL]}});
 await page.locator('#setbtn').click();
 const f=page.locator('#lform');
 await f.locator('[name=lkey]').fill('sk_geheim');
 await f.locator('button').click();
 await expect.poll(()=>page.dialogs.join()).toContain('geheimer Schlüssel');
 expect(await local(page,'logokey')).toBeFalsy();
 await f.locator('[name=lkey]').fill('pk_test');
 await f.locator('button').click();
 await page.locator('#homebtn').click();
 await openPosition(page,'AAPL');
 await expect.poll(()=>page.locator('#title img').first().evaluate(i=>i.naturalWidth)).toBe(180);
});

test('Passwort vergessen: erst E-Mail verlangen, dann bestätigen',async({device})=>{
 const page=await device();
 await page.locator('#setbtn').click();
 await page.locator('#pwreset').click();
 await expect(page.locator('#acctmsg')).toContainText('E-Mail-Adresse eintragen');
 await page.locator('#login [name=email]').fill('test@example.com');
 await page.locator('#pwreset').click();
 await expect(page.locator('#acctmsg')).toContainText('E-Mail zum Zurücksetzen unterwegs');
});

test('Neues Konto: Vorgaben für das Passwort stehen da, werden abgehakt und bei Ablehnung genannt',async({device})=>{
 const page=await device(),rules=page.locator('#pwrules'),pw=page.locator('#login [name=pw]');
 page.accounts.strict=true;
 await page.locator('#setbtn').click();
 await expect(rules.locator('span')).toHaveText(['○ mindestens 8 Zeichen','○ ein Großbuchstabe','○ ein Kleinbuchstabe','○ eine Ziffer','○ ein Sonderzeichen wie ! ? . - _']);
 await page.locator('#login [name=email]').fill('test@example.com');
 await pw.fill('äpfel+birne1');
 await expect(rules).toContainText('✓ mindestens 8 Zeichen');
 // Ein + zählt bei Firebase nicht als Sonderzeichen
 await expect(rules).toContainText('○ ein Sonderzeichen');
 await page.locator('#signup').click();
 await expect(page.locator('#acctmsg')).toHaveText('Dem Passwort fehlt noch: ein Großbuchstabe, ein Sonderzeichen wie ! ? . - _.');
 // Die Eingabe bleibt zum Ergänzen stehen
 await expect(pw).toHaveValue('äpfel+birne1');
 await pw.fill('Test-'+Date.now());
 await expect(rules).not.toContainText('○');
});

test('Abmelden behält die Daten auf dem Gerät und fragt bei offenen Änderungen',async({device})=>{
 test.skip(!FIRESTORE,'Firestore-Emulator läuft nicht: bitte mit „npm test“ starten');
 const page=await device({storage:{pos:[AAPL]}});
 await page.locator('#setbtn').click();
 await page.locator('#login [name=email]').fill('test@example.com');
 await page.locator('#login [name=pw]').fill('geheim-123');
 await page.getByRole('button',{name:'Neues Konto anlegen'}).click();
 await expect(page.locator('#acctstate')).toContainText('Abgeglichen um');
 page.net.offline=true;
 await page.evaluate(()=>{pos[0].qty=11;savePos()});
 page.accept=false;
 await page.locator('#logout').click();
 await expect.poll(()=>page.dialogs.join()).toContain('Trotzdem abmelden?');
 await expect(page.locator('#acct')).toBeVisible();
 page.net.offline=false;page.accept=true;
 await logout(page);
 await expect(page.locator('#login')).toBeVisible();
 expect((await local(page,'pos'))[0].qty).toBe(11);
 expect(await local(page,'acct')).toBeFalsy();
});

test('Leiste unten: jeder Bereich ist erreichbar und markiert, nichts ragt seitlich heraus',async({device})=>{
 const page=await device({storage:{pos:[AAPL,MSFT],watch:[{sym:'TSLA',name:'Tesla, Inc.'}]}}),nav=page.locator('#nav [aria-current]');
 const fits=async()=>expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.setViewportSize({width:320,height:568});
 await expect(nav).toHaveText('Depot');
 for(const [id,box,name] of [['watchbtn','watchview','Watchlist'],['searchbtn','searchview','Suche'],['toolbtn','toolsview','Analysen'],['setbtn','settingsview','Mehr'],['homebtn','homeview','Depot']]){
  await page.locator('#'+id).click();
  await expect(page.locator('#'+box)).toBeVisible();
  await expect(nav).toHaveText(name);
  await fits();
 }
 // Eine Aktie aus der Watchlist gehört weiter zur Watchlist, der Pfeil führt dorthin zurück
 await page.locator('#watchbtn').click();
 await page.locator('#wlist .pick').click();
 await expect(page.locator('#cprice')).toHaveText('150,00 €');
 await expect(nav).toHaveText('Watchlist');
 await fits();
 await page.locator('#backbtn').click();
 await expect(page.locator('#watchview')).toBeVisible();
});

test('Statuszeile: im Normalfall kurz, eine Störung steht offen da',async({device})=>{
 const page=await device({storage:{pos:[AAPL]}});
 await expect(page.locator('#stat')).toContainText('Kurse von');
 await expect(page.locator('#stwarn')).toBeHidden();
 await page.evaluate(()=>{priceErr='Test';showStatus()});
 await expect(page.locator('#stwarn')).toContainText('Kursabruf gestört: Test');
});

test('Leiste unten verschwindet bei offener Tastatur und kommt danach wieder',async({device})=>{
 test.skip(!!process.env.ANDROID,'Die Tastatur ist hier nachgestellt, die echte prüft tests-android/app.spec.js');
 const page=await device({storage:{pos:[AAPL]}}),nav=page.locator('#nav'),height=h=>page.setViewportSize({width:390,height:h});
 await page.evaluate(()=>{window.ontouchstart=null});
 await page.locator('#searchbtn').click();
 await height(500);
 await expect(nav).toBeHidden();
 await height(844);
 await expect(nav).toBeVisible();
 // Geteilter Bildschirm: Ohne gewähltes Feld bleibt die Leiste erreichbar
 await height(500);
 await expect(nav).toBeHidden();
 await page.locator('#q').blur();
 await expect(nav).toBeVisible();
 // Fenster kleiner, ohne dass getippt wird
 await height(844);await height(500);
 await expect(nav).toBeVisible();
});

test('Ein Ausschnitt aus dem fast leeren Verlauf gilt nicht mehr, wenn mehr Punkte da sind',async({device})=>{
 const now=Date.now(),hist=Array.from({length:14},(_,i)=>({t:now-(14-i)*DAY/2,v:900+i*5,c:800}));
 // So stand es gespeichert, als es nur einen Punkt gab
 const page=await device({storage:{pos:[AAPL],hist,hrange:'1w',hviews:{'1w€':{from:-65,to:-1,price:null}}}});
 await expect.poll(()=>page.evaluate(()=>hchart.timeScale().getVisibleLogicalRange().from)).toBeGreaterThan(-3);
});
