// Prüft die signierte APK vor der Veröffentlichung: Neuinstallation und Update über die vorige Version, die Daten müssen bleiben.
// Aufruf mit laufendem Emulator (System-Image ohne Play Store, sonst ist die WebView der fertigen App nicht erreichbar):
//   APK_NEU=depot.apk APK_ALT=alt.apk APK_FREMD=fremd.apk npx playwright test -c tests-apk/playwright.config.js
// APK_ALT: vorige Version (fehlt vor der ersten Veröffentlichung), APK_FREMD: mit einem anderen Schlüssel signiert
const {test,expect,_android}=require('@playwright/test');
const {spawnSync}=require('child_process'),fs=require('fs');
const PKG='io.github.lh0lz.depot',{APK_NEU:NEU,APK_ALT:ALT,APK_FREMD:FREMD}=process.env;
const DATEN={
 pos:[{sym:'AAPL',name:'Apple Inc.',qty:10,buy:80}],
 keys:{key:'TEST-KEY',secret:'TEST-SECRET'},
 probe:'bleibt'
};
let dev;
const sh=async c=>(await dev.shell(c)).toString().trim();
// Wie beim Antippen der Datei auf dem Handy: -r installiert über die vorhandene App
function install(apk){
 const r=spawnSync('adb',['install','-r',apk],{encoding:'utf8',timeout:12e4});
 return r.stdout+r.stderr;
}
const version=async()=>Number((await sh(`dumpsys package ${PKG}`)).match(/versionCode=(\d+)/)?.[1]||0);
async function open(){
 // Kurz nach dem Hochfahren startet der Emulator die App langsam oder zeigt sie gar nicht an: Sie läuft, ihr Fenster bleibt aber 0 x 0 groß.
 // Wie in tests-android/app.spec.js abwarten und sonst neu starten
 for(let n=1;;n++){
  await sh(`am force-stop ${PKG}`);
  await sh(`am start -W -n ${PKG}/.MainActivity`);
  const page=await (await dev.webView({pkg:PKG},{timeout:6e4})).page();
  await page.waitForLoadState();
  await expect.poll(()=>page.evaluate(()=>window.depotReady===true),{timeout:6e4,message:'App ist vollständig gestartet'}).toBe(true);
  if(await expect.poll(()=>page.evaluate(()=>Math.min(innerWidth,innerHeight)),{timeout:2e4}).toBeGreaterThan(200).then(()=>true,()=>false))return page;
  console.log(`Start ${n}: Fenster ohne Größe. `+await sh('dumpsys window | grep -m4 -E "mCurrentFocus|mFocusedApp|KeyguardShowing|mAwake"'));
  if(n===3)throw Error('Das Fenster der App bleibt ohne Größe');
 }
}
async function fill(){
 let page=await open();
 await page.evaluate(d=>{for(const k in d)localStorage.setItem(k,JSON.stringify(d[k]))},DATEN);
 // Android schreibt den Speicher verzögert auf die Platte
 await page.waitForTimeout(6000);
 await check();
}
async function check(){
 const page=await open();
 expect(await page.evaluate(ks=>Object.fromEntries(ks.map(k=>[k,JSON.parse(localStorage.getItem(k))])),Object.keys(DATEN))).toMatchObject(DATEN);
 await expect(page.locator('#list .nm')).toHaveText('Apple Inc.');
}
test.beforeAll(async()=>{
 [dev]=await _android.devices();
 if(!dev)throw Error('Kein Android-Gerät gefunden (adb devices)');
 dev.setDefaultTimeout(6e4);
 // Ohne Internet: Die Testdaten sollen keinen echten Dienst erreichen
 await sh('svc wifi disable');await sh('svc data disable');
});
test.beforeEach(()=>sh(`pm uninstall ${PKG}`));
test.afterAll(()=>dev?.close());

test('Neuinstallation startet leer und behält Daten nach einem Neustart',async()=>{
 expect(install(NEU)).toContain('Success');
 const page=await open();
 await expect(page).toHaveTitle('Depot');
 await expect(page.getByRole('heading',{name:'Einstellungen'})).toBeVisible();
 expect(await page.evaluate(()=>localStorage.getItem('pos'))).toBeNull();
 expect(await sh(`dumpsys package ${PKG}`)).not.toMatch(/flags=\[[^\]]*DEBUGGABLE/);
 await fill();
});
test('Update über die vorige Version behält alle Daten',async()=>{
 test.skip(!ALT||!fs.existsSync(ALT),'Es gibt noch keine vorige Version');
 expect(install(ALT)).toContain('Success');
 const alt=await version();
 await fill();
 expect(install(NEU)).toContain('Success');
 expect(await version()).toBeGreaterThan(alt);
 await check();
 // Zurück auf die ältere Version geht nicht, und die Daten bleiben auch danach
 expect(install(ALT)).toContain('INSTALL_FAILED_VERSION_DOWNGRADE');
 await check();
});
test('Eine APK mit fremdem Schlüssel wird abgelehnt, die Daten bleiben',async()=>{
 expect(install(NEU)).toContain('Success');
 await fill();
 expect(install(FREMD)).toContain('INSTALL_FAILED_UPDATE_INCOMPATIBLE');
 await check();
});
