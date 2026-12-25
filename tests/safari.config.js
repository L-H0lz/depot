// Hauptabläufe in WebKit (Safari) auf iPhone-Größe. Ohne Firestore-Emulator; Abgleich und Regeln prüft playwright.config.js.
const {devices}=require('@playwright/test'),base=require('../playwright.config');
const {defaultBrowserType,...iphone}=devices['iPhone 13'];
module.exports={...base,testDir:__dirname,outputDir:'../test-results',
 testMatch:['app.spec.js','ansichten.spec.js','zahlen.spec.js','design.spec.js','netz.spec.js'],
 // Diese zwei brauchen Mausrad oder Wischgesten, die Playwright in WebKit auf iPhone-Größe nicht auslösen kann. Sie laufen in Chromium.
 grepInvert:/über den ersten und letzten Wert hinaus|rollt die Seite dahinter nicht/,
 use:{...base.use,...iphone,browserName:'webkit'},
 webServer:{...base.webServer,cwd:require('path').join(__dirname,'..')}};
