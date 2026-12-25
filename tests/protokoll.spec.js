// Fehlerprotokoll, Bestätigung der E-Mail-Adresse, Hinweise zum Datenschutz
const {test,expect,FIRESTORE,local,download}=require('./helpers');
const log=page=>page.locator('#loglist li');
const open=async page=>{await page.locator('#setbtn').click();await page.locator('#logbox summary').click()};

test('Fehlerprotokoll: Störung erscheint einmal mit Anzahl, lässt sich sichern und leeren',async({device})=>{
 const page=await device();
 await open(page);
 await expect(page.locator('#logempty')).toBeVisible();
 await expect(page.locator('#logsave')).toBeHidden();
 await page.evaluate(()=>{protokoll.add('Kurse: Alpaca nicht erreichbar');protokoll.add('Anderes');protokoll.add('Kurse: Alpaca nicht erreichbar');showLog()});
 await expect(log(page)).toHaveCount(2);
 await expect(log(page).first()).toContainText('2-mal seit');
 await expect(log(page).first()).toContainText('Alpaca nicht erreichbar');
 const f=await download(page,page.locator('#logsave'));
 expect(f.name).toBe('depot-fehlerprotokoll.txt');
 expect(f.text).toContain('Kurse: Alpaca nicht erreichbar');
 await page.locator('#logclear').click();
 await expect(log(page)).toHaveCount(0);
 await expect(page.locator('#logempty')).toBeVisible();
});

test('Fehlerprotokoll: keine Zugangsdaten, höchstens 50 Einträge, abgelehnter Zugang steht darin',async({device})=>{
 const page=await device({keys:{key:'FALSCH',secret:'GANZ-GEHEIM'},storage:{pos:[{sym:'AAPL',name:'Apple Inc.',qty:10,buy:80}]}});
 await expect.poll(async()=>JSON.stringify(await local(page,'protokoll'))).toContain('Zugang abgelehnt');
 expect(JSON.stringify(await local(page,'protokoll'))).not.toMatch(/FALSCH|GEHEIM/);
 await page.evaluate(()=>{for(let i=0;i<60;i++)protokoll.add('Nr. '+i);protokoll.add('GET https://x.test/a?key=abc123 max@example.com AIzaSyApr0X1deq5GLHs4P30-nwXjwgkGE5mNdM')});
 const l=await local(page,'protokoll');
 expect(l).toHaveLength(50);
 expect(l[49][3]).toBe('GET https://x.test/a?… (E-Mail) (entfernt)');
});

test('Ein kaputtes Protokoll hält die App nicht auf',async({device})=>{
 const page=await device({storage:{protokoll:{a:1}}});
 await open(page);
 await expect(page.locator('#logempty')).toBeVisible();
});

test('E-Mail-Adresse bestätigen: Nachricht beim Anlegen, Hinweis bis zur Bestätigung',async({device})=>{
 test.skip(!FIRESTORE,'braucht den Firestore-Emulator (npm test)');
 const page=await device(),mail='neu@example.com';
 await page.locator('#setbtn').click();
 await page.locator('#login [name=email]').fill(mail);
 await page.locator('#login [name=pw]').fill('geheim-123');
 await page.locator('#signup').click();
 await expect(page.locator('#acctmsg')).toContainText('bestätige noch deine Adresse');
 expect(page.accounts.checks).toEqual([mail]);
 await expect(page.locator('#verify')).toBeVisible();
 // Ohne Bestätigung funktioniert das Konto trotzdem
 await expect(page.locator('#acctstate')).toContainText('Abgeglichen um');
 await page.locator('#verifybtn').click();
 await expect(page.locator('#acctmsg')).toContainText('unterwegs');
 expect(page.accounts.checks).toEqual([mail,mail]);
 page.accounts.get(mail).verified=true;
 await page.locator('#homebtn').click();
 await page.locator('#setbtn').click();
 await expect(page.locator('#verify')).toBeHidden();
 expect((await local(page,'acct')).ok).toBe(true);
});

test('Datenschutz und Nutzung sind aus den Einstellungen erreichbar',async({device,request})=>{
 const page=await device();
 await page.locator('#setbtn').click();
 const links=page.locator('#settingsview a[href$="datenschutz.html"]');
 await expect(links).toHaveCount(2);
 await expect(links.last()).toBeVisible();
 const text=await (await request.get('/datenschutz.html')).text();
 // Jeder Dienst, den die App aufruft, muss dort genannt sein
 for(const s of ['Alpaca','Frankfurter','Firebase','Logo.dev','GitHub'])expect(text).toContain(s);
});
