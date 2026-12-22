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
