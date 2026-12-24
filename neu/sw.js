// Ersetzt den Service Worker der Vergleichsfassung auf Geräten, die ihn noch haben: räumt deren Cache auf und meldet sich ab.
// Nicht löschen, sonst behielten diese Geräte die alte Fassung.
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 for(const k of await caches.keys())if(k.startsWith('depot-neu-'))await caches.delete(k);
 await self.registration.unregister();
})()));
