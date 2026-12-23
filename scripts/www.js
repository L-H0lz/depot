// Stellt die Web-Dateien für die Android-App in www/ zusammen. Quelle bleibt index.html im Hauptordner, www/ wird nie von Hand geändert.
// Skripte aus dem Hauptordner, die index.html per <script src> lädt, kommen automatisch mit. sw.js fehlt absichtlich: In der App liegen alle Dateien schon auf dem Gerät.
const fs=require('fs'),path=require('path');
const root=path.join(__dirname,'..'),out=path.join(root,'www');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const libs=[...html.matchAll(/<script[^>]*\ssrc="([^"]+)"/g)].map(m=>m[1]);
const extern=libs.filter(f=>!/^[\w.-]+\.js$/.test(f));
if(extern.length)throw Error('Nicht im Hauptordner, würde in der App fehlen: '+extern.join(', '));
fs.rmSync(out,{recursive:true,force:true});
fs.mkdirSync(out);
const files=['index.html','manifest.webmanifest','icon-180.png','icon-192.png','icon-512.png','inter-tight-5.woff2','inter-tight-LICENSE.txt',...libs];
for(const f of files)fs.copyFileSync(path.join(root,f),path.join(out,f));
console.log('www/: '+files.join(', '));
