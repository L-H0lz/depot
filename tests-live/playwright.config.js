// Prüft die veröffentlichte App mit den echten Diensten. Läuft in .github/workflows/live.yml, von Hand mit „npm run test:live“.
const {defineConfig}=require('@playwright/test');
module.exports=defineConfig({
 testDir:__dirname,
 // Ein einzelner Aussetzer im Netz ist noch keine Störung
 retries:2,
 timeout:6e4,
 reporter:process.env.CI?[['list'],['github']]:'list',
 use:{baseURL:'https://l-h0lz.github.io/depot/',locale:'de-DE',timezoneId:'Europe/Berlin',viewport:{width:390,height:844}}
});
