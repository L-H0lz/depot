# Automatische Tests

Laufen bei jedem Pull Request und nach jedem Merge auf `main` (`.github/workflows/tests.yml`). Alpaca, Wechselkurs und Anmeldung sind nachgebaut, Firestore läuft als lokaler Emulator mit den echten Regeln aus `firestore.rules`. Es werden keine echten Schlüssel oder Konten benutzt, und jeder unbekannte Internetabruf der App lässt den Test fehlschlagen.

## Ausführen

Nötig sind Node 22 und Java 21.

```
npm ci
npx playwright install chromium   # einmalig
npm test                          # alles
npm run test:app                  # nur App, Zahleneingabe und Offline-Start, ohne Java
npm run test:safari               # Hauptabläufe in WebKit (Safari), vorher: npx playwright install webkit
npm run test:live                 # veröffentlichte App mit den echten Diensten, nur lesend (tests-live/)
npm run test:android              # gebaute App in einem laufenden Android-Emulator (tests-android/)
npm run test:android-alt          # dasselbe auf Android 9 mit dem Browser-Teil von 2018, den Playwright nicht steuern kann
```

Einzelne Tests: `npx playwright test app.spec -g "Nachkauf"`. Für Sync und Regeln muss der Emulator laufen:
`npx firebase emulators:exec --only firestore --project demo-depot "npx playwright test sync.spec"`

## Dateien

| Datei | Prüft |
| --- | --- |
| `app.spec.js` | Hauptabläufe: Position anlegen, nachkaufen, bearbeiten, verkaufen, Watchlist, Kurse |
| `zahlen.spec.js` | Zahleneingabe in deutscher Schreibweise |
| `dividenden.spec.js` | Dividenden und Gebühren, auch im Abgleich |
| `sync.spec.js` | Konto und Abgleich zwischen Geräten |
| `splits.spec.js` | Aktiensplits erkennen und umrechnen, auch auf zwei Geräten |
| `quelle.spec.js` | Austauschbare Kursquelle: die ganze App mit simulierten Quellen statt Alpaca |
| `offline.spec.js` | Start ohne Internet, Ankunft neuer Versionen (`sw.js`) und gespeicherte Kurse |
| `datenverlust.spec.js` | Mehrere Tabs und Geräte, voller Speicher, beschädigte Einträge |
| `sicherung.spec.js` | Datensicherung: Datei speichern, prüfen und wiederherstellen |
| `handy.spec.js` | Handy-App: Zurück-Taste, Dateien speichern, Rückkehr aus dem Hintergrund (Handy-Seite nachgebaut) |
| `design.spec.js` | Fenster zum Wegziehen, Diagrammränder, Hell und Dunkel, großer Bildschirm, Börsentage, Weiterleitung von `/neu/` |
| `ansichten.spec.js` | Sortierung, Charts, Watchlist, Logos, Passwort vergessen, Abmelden |
| `barrierefrei.spec.js` | Jede Ansicht in Hell und Dunkel gegen die Regeln der WCAG 2.1 AA |
| `netz.spec.js` | Erster Besuch über ein langsames Netz |
| `robust.spec.js` | Doppeltes Tippen, ausbleibende Antworten, gelöschtes Konto auf einem zweiten Gerät, falsche Uhr, unbrauchbare Eingaben |
| `protokoll.spec.js` | Fehlerprotokoll, E-Mail-Adresse bestätigen, Hinweise zum Datenschutz |
| `alte-browser.spec.js` | Schreibweisen und Funktionen für alte Browser (ab Chromium 66), Meldung bei gescheitertem Start |
| `simulation.spec.js` | Simulation: Rechenkern gegen bekannte Ergebnisse, Anzeige, Depotprognose mit Risikobeitrag, Kaufvorschau, Zoom, Bereich „Analysen“, eigene Werte im Konto und in der Sicherung |
| `vergleich.spec.js` | Marktvergleich mit dem S&P 500 und der gemeinsame Speicher für Tageskurse |
| `risiko.spec.js` | Risikoprofil je Aktie und fürs Depot, Klumpenrisiko, Stresstest: Formeln an kleinen Beispielen und Anzeige |
| `pruefung.spec.js` | Prüfung der Simulation an alten Kursen, einzelne Aktien und ganze Depots (`pruefung/`) |
| `kurse.js` | Erfundene Tageskurse und die Formeln der Analysen aus `index.html` |
| `regeln.spec.js` | Zugriffsregeln in `firestore.rules` |
| `helpers.js` | Nachgebaute Dienste und Hilfsfunktionen |

## Neuen Test hinzufügen

Eine passende Datei ergänzen oder `tests/<thema>.spec.js` anlegen; sie wird automatisch gefunden.

```js
const {test,expect,local}=require('./helpers');

test('Beschreibung auf Deutsch',async({device})=>{
 const page=await device({storage:{pos:[{sym:'AAPL',name:'Apple Inc.',qty:10,buy:80}]}});
 await expect(page.locator('#total')).toHaveText('1.000,00 €');
});
```

- `device()` öffnet die App auf einem neuen Gerät; ein zweiter Aufruf ist ein zweites Gerät mit denselben Konten. `storage` füllt den Speicher vorab.
- `page.net.offline=true` trennt die nachgebauten Dienste, `page.push('AAPL',220)` schickt einen Live-Kurs, `page.market` enthält die Kurse, `page.dialogs` die Meldungen der App.
- `device({native:true})` öffnet die App wie in der Handy-App; `page.evaluate(()=>phone.back())` drückt die Zurück-Taste.
- `device({source})` startet die App mit einer anderen Kursquelle, siehe `docs/kursquelle.md`.
- Ruft die App einen neuen Dienst auf, muss er in `helpers.js` nachgebaut werden.
- Service Worker sind gesperrt, damit sie keine Abrufe abfangen. Tests für den Offline-Start nutzen `device({serviceWorkers:'allow'})`.
- Ändert ein Pull Request ein Verhalten absichtlich, wird der betroffene Test im selben Pull Request angepasst.
