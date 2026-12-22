const {test,expect,local,addPosition}=require('./helpers');

test('Zahlen werden in deutscher Schreibweise gelesen',async({device})=>{
 const page=await device();
 const cases={
  '12':[12],'12,5':[12.5],'12.5':[12.5],',5':[.5],' 7 ':[7],
  '1250,50':[1250.5],'1.250,50':[1250.5],'1.234.567':[1234567],
  // mehrdeutig: Tausenderpunkt oder Dezimalpunkt
  '1.250':[1250,1.25],
  '0.125':[.125],
  '':[],'abc':[],'-5':[],'1,2,3':[],'1e5':[],'12.34.56':[],'5 €':[]
 };
 for(const [raw,want] of Object.entries(cases))expect(await page.evaluate(r=>readNum(r),raw),`Eingabe „${raw}“`).toEqual(want);
});

for(const [choice,button,qty] of [['Tausender','#aska',1250],['Komma','#askb',1.25]]){
 test('Mehrdeutige Stückzahl fragt nach: '+choice,async({device})=>{
  const page=await device();
  await addPosition(page,'AAPL','1.250','80');
  await expect(page.locator('#askx')).toContainText('1.250');
  await page.locator(button).click();
  await expect(page.locator('#modal')).toBeHidden();
  expect((await local(page,'pos'))[0].qty).toBe(qty);
 });
}

test('Abbrechen der Rückfrage speichert nichts',async({device})=>{
 const page=await device();
 await addPosition(page,'AAPL','1.250','80');
 await page.locator('#askc').click();
 await expect(page.locator('#ask')).toBeHidden();
 await expect(page.locator('#modal')).toBeVisible();
 expect(await local(page,'pos')).toBeNull();
});

test('Ungültige Eingaben werden abgelehnt',async({device})=>{
 const page=await device();
 await addPosition(page,'AAPL','0','80');
 await expect.poll(()=>page.dialogs.length).toBe(1);
 expect(page.dialogs[0]).toContain('positive Zahlen');
 expect(await local(page,'pos')).toBeNull();
});
