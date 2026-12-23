// Lässt die Tests der Web-App (tests/) in der gebauten Android-App laufen. Die APK muss installiert sein.
// Ausgenommen ist, was es in der App nicht gibt oder app.spec.js mit dem echten Handy prüft: Service Worker, mehrere Tabs,
// nachgebaute Handy-Seite, andere Kursquellen, die Testseite pruefung/ (nur auf der Webseite) und die reinen Regeltests.
process.env.ANDROID='1';
const base=require('../playwright.config');
module.exports={...base,testDir:'../tests',outputDir:'../test-results',workers:1,fullyParallel:false,timeout:12e4,expect:{timeout:15e3},reporter:'list',
 testIgnore:['handy.spec.js','quelle.spec.js','regeln.spec.js','pruefung.spec.js'],
 grepInvert:/neue Version kommt|Langsames Netz|Serverfehler|wechseln nur gemeinsam|Im Cache liegen|Service Worker|Weiterleitung|Offline: letzte Kurse|Zwei Tabs|in einem Tab|der andere Tab/,
 ...(process.env.AUSWAHL&&{grep:RegExp(process.env.AUSWAHL)}),
 webServer:{...base.webServer,cwd:require('path').join(__dirname,'..')}};
