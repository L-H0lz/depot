const {test,expect,local,addPosition,openPosition}=require('./helpers');
const AAPL={sym:'AAPL',name:'Apple Inc.',qty:10,buy:80};

test('Erster Start: Zugang eintragen führt zur Startseite',async({device})=>{
 const page=await device({keys:null});
 await expect(page.locator('#settingsview')).toBeVisible();
 await page.locator('#keys [name=key]').fill('TEST-KEY');
 await page.locator('#keys [name=secret]').fill('TEST-SECRET');
 await page.getByRole('button',{name:'Zugang speichern'}).click();
 await expect(page.locator('#homeview')).toBeVisible();
 await expect(page.locator('#status')).toHaveText('Live-Stream verbunden');
});

test('Falsche Schlüssel werden gemeldet',async({device})=>{
 const page=await device({keys:{key:'FALSCH',secret:'FALSCH'},storage:{pos:[AAPL]}});
 await expect(page.locator('#status')).toContainText('Zugang abgelehnt, Schlüssel prüfen');
 await openPosition(page,'AAPL');
 await expect(page.locator('#cmsg')).toHaveText('Zugang abgelehnt, Schlüssel prüfen');
});

test('Position anlegen zeigt Wert und Gewinn und übersteht einen Neustart',async({device})=>{
 const page=await device();
 await addPosition(page,'aapl','10','80');
 // 10 × 200 $ × 0,5 = 1.000 €, bezahlt 800 €
 for(let i=0;i<2;i++){
  await expect(page.locator('#total')).toHaveText('1.000,00 €');
  await expect(page.locator('#pl')).toContainText('Seit Kauf+200,00 €+25 %');
  await expect(page.locator('#pl')).toContainText('Heute+50,00 €+5,26 %');
  await expect(page.locator('#list .nm')).toHaveText('Apple Inc.');
  await page.reload();
 }
});

test('Fehlt ein Kurs, steht die Teilsumme beschriftet da',async({device})=>{
 const page=await device({storage:{pos:[AAPL,{sym:'ZZZ',name:'Ohne Kurs',qty:1,buy:10}]}});
 await expect(page.locator('#total')).toHaveText('1.000,00 €');
 await expect(page.locator('#tlabel')).toHaveText('Teilwert: 1 von 2 Positionen');
 await expect(page.locator('#pnote')).toContainText('ZZZ');
});

test('Unbekannter Ticker wird abgelehnt',async({device})=>{
 const page=await device();
 await addPosition(page,'XXXX','1','1');
 await expect.poll(()=>page.dialogs).toEqual(['Alpaca kennt den Ticker XXXX nicht.']);
 expect(await local(page,'pos')).toBeNull();
});

test('Nachkauf mittelt den Kaufkurs',async({device})=>{
 const page=await device({storage:{pos:[AAPL]}});
 await openPosition(page,'AAPL');
 await page.getByRole('button',{name:'Kauf erfassen',exact:true}).click();
 await page.locator('#qform [name=qty]').fill('30');
 await page.locator('#qform [name=buy]').fill('100');
 await page.locator('#qform button').click();
 await expect(page.locator('#qform')).toBeHidden();
 expect((await local(page,'pos'))[0]).toMatchObject({sym:'AAPL',qty:40,buy:95});
});

test('Position bearbeiten ersetzt Stückzahl und Kaufkurs',async({device})=>{
 const page=await device({storage:{pos:[{...AAPL,target:150}]}});
 await openPosition(page,'AAPL');
 await page.getByRole('button',{name:'Position bearbeiten'}).click();
 await page.locator('#eform [name=qty]').fill('12,5');
 await page.locator('#eform [name=buy]').fill('90');
 await page.locator('#eform button').click();
 await expect(page.locator('#eform')).toBeHidden();
 expect((await local(page,'pos'))[0]).toMatchObject({qty:12.5,buy:90,target:150});
});

async function sell(page,qty,price){
 await page.getByRole('button',{name:'Verkauf erfassen'}).click();
 await page.locator('#sform [name=qty]').fill(qty);
 await page.locator('#sform [name=price]').fill(price);
 await page.locator('#sform button').click();
}

test('Teilverkauf bucht den Gewinn und lässt sich zurücknehmen',async({device})=>{
 const page=await device({storage:{pos:[AAPL]}});
 await openPosition(page,'AAPL');
 await sell(page,'4','100');
 await expect(page.locator('#sform')).toBeHidden();
 expect((await local(page,'pos'))[0]).toMatchObject({qty:6,buy:80});
 expect((await local(page,'sales'))[0]).toMatchObject({sym:'AAPL',qty:4,price:100,buy:80});
 await page.locator('#homebtn').click();
 await expect(page.locator('#rz')).toContainText('+80,00 € (25 %)');
 await page.locator('#salebox summary').click();
 await page.locator('#slist .del').click();
 await page.getByRole('button',{name:'Löschen und Stücke zurückbuchen'}).click();
 await expect(page.locator('#salebox')).toBeHidden();
 expect((await local(page,'pos'))[0]).toMatchObject({qty:10,buy:80});
 expect(await local(page,'sales')).toEqual([]);
});

test('Komplettverkauf fragt nach und löscht die Position',async({device})=>{
 const page=await device({storage:{pos:[AAPL]}});
 await openPosition(page,'AAPL');
 page.accept=false;
 await sell(page,'10','100');
 await expect.poll(()=>page.dialogs.length).toBe(1);
 expect(await local(page,'pos')).toHaveLength(1);
 page.accept=true;
 await page.locator('#sform button').click();
 await expect.poll(()=>local(page,'pos')).toEqual([]);
 expect(await local(page,'sales')).toHaveLength(1);
});

test('Mehr verkaufen als vorhanden geht nicht',async({device})=>{
 const page=await device({storage:{pos:[AAPL]}});
 await openPosition(page,'AAPL');
 await sell(page,'11','100');
 await expect.poll(()=>page.dialogs).toEqual(['So viele Stücke hast du nicht. Vorhanden: 10.']);
 expect((await local(page,'pos'))[0].qty).toBe(10);
});

test('Kursziel in Prozent zeigt den Zielkurs',async({device})=>{
 const page=await device({storage:{pos:[AAPL]}});
 await openPosition(page,'AAPL');
 await page.getByRole('button',{name:'Kursziel setzen'}).click();
 await page.locator('#goal [name=target]').fill('50');
 await page.locator('#goal [name=unit]').selectOption('pct');
 await page.locator('#goal button').click();
 await expect(page.locator('#posinfo')).toContainText('120,00 €');
 expect((await local(page,'pos'))[0].pct).toBe(50);
});

test('Löschen entfernt nur nach Bestätigung',async({device})=>{
 const page=await device({storage:{pos:[AAPL]}}),del=page.locator('#actDel');
 await openPosition(page,'AAPL');
 await page.locator('#actEdit').click();
 page.accept=false;
 await del.click();
 expect(await local(page,'pos')).toHaveLength(1);
 page.accept=true;
 await del.click();
 await expect(page.locator('#list')).toContainText('Noch keine Positionen');
 expect(await local(page,'pos')).toEqual([]);
});

test('Suche öffnet die Aktie und legt sie auf die Watchlist',async({device})=>{
 const page=await device();
 await page.locator('#searchbtn').click();
 await page.locator('#q').fill('micro');
 await page.locator('#results button',{hasText:'MSFT'}).click();
 await expect(page.locator('#title')).toHaveText('Microsoft Corporation (MSFT)');
 const star=page.locator('#actWatch');
 await page.getByRole('button',{name:'Zur Watchlist'}).click();
 await expect(star).toHaveAttribute('aria-pressed','true');
 await page.locator('#watchbtn').click();
 await expect(page.locator('#wlist')).toContainText('200,00 €');
});

test('Live-Kurs aktualisiert den Depotwert',async({device})=>{
 const page=await device({storage:{pos:[AAPL]}});
 await expect(page.locator('#total')).toHaveText('1.000,00 €');
 await expect(page.locator('#status')).toContainText('Live verbunden (IEX)');
 page.push('AAPL',220);
 await expect(page.locator('#total')).toHaveText('1.100,00 €');
});

test('Ausgeblendete Beträge sind unleserlich',async({device})=>{
 const page=await device({storage:{pos:[AAPL]}});
 await expect(page.locator('#total')).toHaveText('1.000,00 €');
 await page.locator('#eyebtn').click();
 await expect(page.locator('#total .bl')).toHaveCSS('filter',/blur/);
 await expect(page.locator('#pl')).toHaveText('Seit Kauf+25 %Eingezahlt800,00 €');
});
