// Startet die gebaute App (Debug-APK) in einem Android-Emulator oder auf einem angeschlossenen Handy.
// Aufruf: npm run test:android -- mit laufendem Gerät und APK unter android/app/build/outputs/apk/debug/
const {test,expect,_android}=require('@playwright/test');
const fs=require('fs'),path=require('path');
const PKG='io.github.lh0lz.depot',APK=path.join(__dirname,'../android/app/build/outputs/apk/debug/app-debug.apk');
const SHOTS=path.join(__dirname,'../test-results/bilder');
let dev;
const sh=async c=>(await dev.shell(c)).toString().trim();
const shot=async name=>{fs.mkdirSync(SHOTS,{recursive:true});await dev.screenshot({path:path.join(SHOTS,name+'.png')})};
async function open(){
 await sh(`am force-stop ${PKG}`);
 await sh(`am start -W -n ${PKG}/.MainActivity`);
 const page=await (await dev.webView({pkg:PKG},{timeout:6e4})).page();
 await page.waitForLoadState();
 return page;
}
test.beforeAll(async()=>{
 [dev]=await _android.devices();
 if(!dev)throw Error('Kein Android-Gerät gefunden (adb devices)');
 dev.setDefaultTimeout(6e4);
 console.log('Android '+await sh('getprop ro.build.version.release')+', '+await sh('dumpsys webviewupdate | grep -m1 "Current WebView"'));
 await sh(`pm uninstall ${PKG}`);
 await dev.installApk(APK);
});
test.afterAll(()=>dev?.close());

test('startet mit den Dateien aus der App',async()=>{
 const page=await open();
 await expect(page).toHaveTitle('Depot');
 await expect(page.getByRole('heading',{name:'Einstellungen'})).toBeVisible();
 expect(await page.evaluate(()=>location.origin)).toBe('https://localhost');
 expect(await page.evaluate(()=>typeof window.Capacitor)).toBe('object');
 expect(await page.evaluate(async()=>(await navigator.serviceWorker?.getRegistrations())?.length||0)).toBe(0);
 await shot('start');
});
test('startet ohne Internet und behält gespeicherte Daten',async()=>{
 let page=await open();
 await page.evaluate(()=>localStorage.setItem('probe','bleibt'));
 // Android schreibt den Speicher verzögert auf die Platte
 await page.waitForTimeout(6000);
 await sh('svc wifi disable');await sh('svc data disable');
 try{
  page=await open();
  await expect(page.getByRole('heading',{name:'Einstellungen'})).toBeVisible();
  expect(await page.evaluate(()=>localStorage.getItem('probe'))).toBe('bleibt');
  await shot('ohne-internet');
 }finally{await sh('svc wifi enable');await sh('svc data enable')}
});
const back=()=>sh('input keyevent 4');
const front=async()=>(await sh('dumpsys activity activities | grep -m1 topResumedActivity')).includes(PKG);
test('Zurück-Taste führt durch die App und verlässt sie erst auf der Startseite',async()=>{
 const page=await open();
 await page.locator('#homebtn').click();
 await page.locator('#addbtn').click();
 await expect(page.locator('#modal')).toBeVisible();
 await shot('tastatur');
 // Bei offener Tastatur schließt die erste Zurück-Taste nur diese
 await expect.poll(async()=>{if(await page.locator('#modal').isVisible())await back();return page.locator('#modal').isVisible()}).toBe(false);
 await expect(page.locator('#homeview')).toBeVisible();
 expect(await front()).toBe(true);
 await page.locator('#setbtn').click();
 await back();
 await expect(page.locator('#homeview')).toBeVisible();
 expect(await front()).toBe(true);
 await shot('startseite');
 await back();
 await expect.poll(front).toBe(false);
});
test('Inhalt liegt nicht unter Statusleiste oder Navigationsleiste',async()=>{
 const page=await open();
 // Entweder hält die App Abstand über das CSS oder Android rückt die ganze Ansicht ein
 const m=await page.evaluate(()=>({top:document.getElementById('top').getBoundingClientRect().top,pad:parseFloat(getComputedStyle(document.body).paddingTop),h:innerHeight*devicePixelRatio,screen:screen.height*devicePixelRatio}));
 console.log('Ränder '+JSON.stringify(m));
 expect(m.pad>0||m.h<m.screen-50).toBe(true);
});
test('Sicherung speichern und wieder einlesen',async()=>{
 let page=await open();
 await page.evaluate(()=>localStorage.setItem('pos',JSON.stringify([{sym:'AAPL',name:'Apple Inc.',qty:10,buy:80}])));
 await page.reload();
 if(await page.locator('#settingsview').isHidden())await page.locator('#setbtn').click();
 // Abbrechen darf keinen Erfolg melden
 await page.locator('#bksave').click();
 await dev.wait({res:'android:id/button1'});
 // Die erste Zurück-Taste schließt im Dialog nur die Tastatur
 await expect(async()=>{if(!await front())await back();await page.waitForTimeout(1500);expect(await front()).toBe(true)}).toPass({timeout:4e4});
 await expect(page.locator('#bkmsg')).toHaveText('Sichern abgebrochen.');

 await page.locator('#bksave').click();
 await page.waitForTimeout(3000);
 await shot('speicherdialog');
 console.log('Speicherdialog: '+await page.locator('#bkmsg').textContent()+' | '+await sh('dumpsys activity activities | grep -m1 topResumedActivity'));
 await dev.wait({res:'android:id/button1'});
 const save=await dev.info({res:'android:id/button1'}),{x,y,width,height}=save.bounds;
 console.log('Speichern-Knopf '+JSON.stringify(save));
 await sh(`input tap ${Math.round(x+width/2)} ${Math.round(y+height/2)}`);
 await page.waitForTimeout(3000);
 await shot('nach-speichern');
 console.log('Nach dem Tippen: '+await page.locator('#bkmsg').textContent()+' | im Vordergrund: '+await front()+' | '+await sh('logcat -d -t 400 | grep -iE "Capacitor|DocumentsUI|AndroidRuntime" | tail -15'));
 await expect(page.locator('#bkmsg')).toHaveText('Sicherung gespeichert.',{timeout:2e4});
 const name=await page.evaluate(()=>'depot-sicherung-'+today()+'.json');
 const file=await sh(`find /sdcard/ -name "${name}" 2>/dev/null | head -1`);
 expect(JSON.parse(await sh(`cat "${file}"`)).data.pos[0].sym).toBe('AAPL');

 await page.evaluate(()=>localStorage.setItem('pos','[]'));
 await page.reload();
 if(await page.locator('#settingsview').isHidden())await page.locator('#setbtn').click();
 await page.locator('#bkload').click();
 await page.waitForTimeout(4000);
 await shot('datei-waehlen');
 console.log('Dateiauswahl: '+await sh('dumpsys activity activities | grep -m1 topResumedActivity')+' | '+await sh('logcat -d -t 300 | grep -iE "Capacitor|AndroidRuntime|chooser" | tail -12'));
 // Je nach Android-Fassung öffnet sich „Zuletzt verwendet“ statt des Ordners, in dem die Sicherung liegt
 if(!await dev.wait({text:name},{timeout:8e3}).then(()=>true,()=>false)){
  await dev.tap({desc:'Show roots'});
  await page.waitForTimeout(1500);
  await shot('datei-ordner');
  await dev.tap({text:'Downloads'});
  await page.waitForTimeout(2000);
  await shot('datei-downloads');
  await dev.wait({text:name});
 }
 await dev.tap({text:name});
 await expect(page.locator('#askx')).toContainText('1 Position (AAPL)');
 await page.locator('#aska').click();
 await expect(page.locator('#bkmsg')).toContainText('Wiederhergestellt: 1 Position');
 await shot('wiederhergestellt');
});
test('Links nach außen öffnen sich nicht in der App',async()=>{
 const page=await open();
 await page.evaluate(()=>{const a=document.createElement('a');a.href='https://www.tradingview.com/';a.target='_blank';document.body.append(a);a.click()});
 await expect.poll(front).toBe(false);
 expect(await page.evaluate(()=>location.href)).toContain('https://localhost');
});
test('Eingaben bleiben bei offener Tastatur erreichbar, Komma lässt sich tippen',async()=>{
 await sh('settings put secure show_ime_with_hard_keyboard 1');
 const page=await open(),keyboard=async()=>(await sh('dumpsys input_method | grep -m1 mInputShown')).includes('mInputShown=true');
 await page.locator('#homebtn').click();
 await page.locator('#addbtn').click();
 const qty=page.locator('#add [name=qty]');
 await qty.click();
 await page.waitForTimeout(3000);
 if(!await keyboard()){
  // Echter Fingertipp; screenY = Lage der Ansicht auf dem Bildschirm
  const p=await qty.evaluate(e=>{const r=e.getBoundingClientRect();return{x:Math.round((r.x+r.width/2)*devicePixelRatio),y:Math.round((r.y+r.height/2+screenY)*devicePixelRatio),screenY}});
  console.log('Fingertipp '+JSON.stringify(p));
  await sh(`input tap ${p.x} ${p.y}`);
 }
 await expect.poll(keyboard,{timeout:2e4}).toBe(true);
 await sh('input text 2,5');
 await expect(qty).toHaveValue('2,5');
 await shot('eingabe-mit-tastatur');
 const cancel=page.locator('#cancel');
 await cancel.scrollIntoViewIfNeeded();
 const m=await cancel.evaluate(e=>({bottom:e.getBoundingClientRect().bottom,view:visualViewport.height,offset:visualViewport.offsetTop}));
 console.log('Tastatur '+JSON.stringify(m));
 expect(m.bottom).toBeLessThanOrEqual(m.view+m.offset+1);
 await cancel.click();
 await expect(page.locator('#modal')).toBeHidden();
});
test('Rückkehr aus dem Hintergrund: Stand bleibt, Live-Verbindung wird nach einer Minute erneuert',async()=>{
 const page=await open();
 await page.evaluate(()=>{window.count=0;connect=()=>{count++};stream={alive:()=>true,close(){},update(){}};setView('watch')});
 const away=async minutes=>{
  await sh('input keyevent 3');
  await expect.poll(()=>page.evaluate(()=>awayAt>0),{timeout:2e4}).toBe(true);
  if(minutes)await page.evaluate(m=>{awayAt-=m*6e4},minutes);
  console.log('Im Hintergrund: document.hidden='+await page.evaluate(()=>document.hidden));
  await sh(`am start -W -n ${PKG}/.MainActivity`);
  await expect.poll(()=>page.evaluate(()=>awayAt>0),{timeout:2e4}).toBe(false);
  return page.evaluate(()=>count);
 };
 expect(await away(0)).toBe(0);
 expect(await away(2)).toBe(1);
 await expect(page.locator('#watchview')).toBeVisible();
});
test('Querformat: nichts wird abgeschnitten, Eingaben bleiben erhalten',async()=>{
 const page=await open();
 await page.locator('#q').fill('Probe');
 await sh('settings put system accelerometer_rotation 0');
 await sh('settings put system user_rotation 1');
 try{
  await expect.poll(()=>page.evaluate(()=>innerWidth>innerHeight),{timeout:2e4}).toBe(true);
  await page.waitForTimeout(1000);
  await shot('querformat');
  await expect(page.locator('#q')).toHaveValue('Probe');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }finally{await sh('settings put system user_rotation 0')}
});
