// Brücke zum Handy: Nur diese Datei spricht mit dem nativen Teil der App (Capacitor, android/).
// Auf der Website gibt es window.Capacitor nicht, dann gilt überall das gewohnte Verhalten des Browsers.
// Bei jeder Änderung einen neuen Dateinamen vergeben (handy-2.js, …) und in index.html anpassen: sw.js liefert Skripte zuerst aus dem Cache.
// Für iOS genügt es, das kleine Plugin „Datei“ (pick, write) dort nachzubauen; alles andere kommt aus @capacitor/app.
const handy=(()=>{
 const cap=window.Capacitor,app=!!(cap==null?undefined:(cap.isNativePlatform==null?undefined:cap.isNativePlatform())),native=(plugin,method,args)=>cap.nativePromise(plugin,method,args||{});
 if(app)document.documentElement.classList.add('app');

 function download(name,text,type){
  const a=document.createElement('a'),url=URL.createObjectURL(new Blob([text],{type}));
  a.href=url;a.download=name;document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),6e4);
 }
 // Ergebnis: 'gespeichert' = liegt sicher am gewählten Ort, 'geladen' = Download des Browsers angestoßen, 'geteilt', 'abgebrochen'.
 // Schlägt das Speichern in der App fehl, wirft der Aufruf einen Fehler.
 async function saveFile(name,text,type){
  if(app){
   // Erst den Ort wählen lassen, dann schreiben: So muss Android den Inhalt nicht aufheben, während der Dialog offen ist
   if(!(await native('Datei','pick',{name,type})).picked)return'abgebrochen';
   await native('Datei','write',{text});
   return'gespeichert';
  }
  // Als App auf dem iPhone-Startbildschirm klappt der normale Download nicht zuverlässig, dort das Teilen-Menü nutzen („In Dateien sichern“)
  if(navigator.standalone){
   const files=[new File([text],name,{type})];
   if((navigator.canShare==null?undefined:navigator.canShare({files})))try{await navigator.share({files});return'geteilt'}
   catch(e){if(e.name==='AbortError')return'abgebrochen'}
  }
  download(name,text,type);
  return'geladen';
 }
 // Zurück-Taste: fn liefert true, wenn es etwas zu schließen gab. Sonst geht die App in den Hintergrund, wie bei Android üblich.
 function onBack(fn){
  if(app)cap.addListener('App','backButton',()=>{if(!fn())native('App','minimizeApp').catch(()=>{})});
 }
 // App geht in den Hintergrund oder kommt zurück
 function onAway(leave,back){
  if(app){cap.addListener('App','pause',leave);cap.addListener('App','resume',back)}
 }
 return{app,saveFile,onBack,onAway};
})();
