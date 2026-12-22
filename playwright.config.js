const {defineConfig}=require('@playwright/test');

module.exports=defineConfig({
 testDir:'tests',
 forbidOnly:!!process.env.CI,
 // Die Sync- und Regeltests teilen sich einen Firestore-Emulator; jeder Test nutzt eigene Konten
 fullyParallel:true,
 reporter:process.env.CI?[['list'],['github'],['html',{open:'never'}]]:'list',
 use:{
  baseURL:'http://127.0.0.1:4173',
  locale:'de-DE',
  timezoneId:'Europe/Berlin',
  viewport:{width:390,height:844},
  screenshot:'only-on-failure',
  trace:process.env.CI?'retain-on-failure':'off'
 },
 webServer:{command:'http-server . -a 127.0.0.1 -p 4173 -c-1 -s',url:'http://127.0.0.1:4173/index.html',reuseExistingServer:!process.env.CI}
});
