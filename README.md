# Depot

Zeigt den Wert von US-Aktien in Euro: Verlauf, Gewinn, Verkäufe, Dividenden, Watchlist, Simulation, Risiko und Stresstest.

- Web-App: <https://l-h0lz.github.io/depot/>
- Android-App: <https://l-h0lz.github.io/depot/app/>
- Datenschutz und Nutzung: <https://l-h0lz.github.io/depot/datenschutz.html>

## Aufbau

Die App ist eine einzige Seite ohne Bauschritt. Es gibt keinen eigenen Server: Der Browser spricht direkt mit den Diensten.

| Datei | Aufgabe |
| --- | --- |
| `index.html` | Die ganze App: Oberfläche, Kursquelle (Skriptblock `quelle`), Kennzahlen, Konto, Datensicherung |
| `start-N.js` | Läuft zuerst: Ergänzungen für alte Browser, Fehlerprotokoll, Meldung bei gescheitertem Start |
| `handy-N.js` | Einzige Verbindung zum Handy; Hell und Dunkel |
| `simulation-N.js` | Rechenkern der Simulation |
| `sw.js` | Start ohne Internet |
| `firestore.rules` | Zugriffsregeln für die Kontodaten. Ein Merge ändert sie **nicht**, sie werden in der Firebase-Konsole veröffentlicht |
| `android/`, `capacitor.config.json` | Android-App, sie enthält dieselben Web-Dateien |
| `datenschutz.html`, `404.html`, `app/` | Begleitseiten |
| `neu/` | Weiterleitung einer früheren Adresse, nicht löschen |

Dateien mit einer Nummer im Namen bekommen bei jeder Änderung einen neuen Namen, sonst liefert `sw.js` die alte Fassung aus.

| Dienst | Wofür | Zugang |
| --- | --- | --- |
| Alpaca | Aktienkurse | eigener Schlüssel jedes Nutzers, bleibt auf dem Gerät |
| Frankfurter | Wechselkurs | keiner |
| Firebase | Konto und Abgleich | Web-Schlüssel in `index.html`. Er ist absichtlich öffentlich; die Daten schützen Anmeldung und `firestore.rules` |
| Logo.dev | Firmenlogos, freiwillig | eigener öffentlicher Schlüssel |

## Ändern und veröffentlichen

1. Branch anlegen, ändern, Pull Request öffnen.
2. Tests abwarten: `Tests` (Web-App in Chromium und Safari) und `App-Test` (Android im Emulator).
3. Mergen. **`main` ist sofort live**, GitHub Pages braucht nur wenige Minuten.
4. Danach prüft `Live-Prüfung` die veröffentlichte Seite.
5. Die Android-App bekommt Änderungen erst mit einer neuen Version: [docs/android.md](docs/android.md).

Lokal ansehen: `npm ci`, dann `npx http-server . -c-1` und <http://127.0.0.1:8080> öffnen. Das ist zugleich die Testumgebung: eigener Speicher, getrennt von der echten App. Nur ein dort angemeldetes Konto ist das echte, zum Ausprobieren also ein eigenes Testkonto anlegen.

Tests: [tests/README.md](tests/README.md). Kursquelle austauschen: [docs/kursquelle.md](docs/kursquelle.md).

## Wenn etwas kaputt ist

**Neue Version der Web-App ist fehlerhaft:** Den letzten Pull Request öffnen, unten auf **Revert** klicken und den neuen Pull Request mergen. Nach wenigen Minuten ist die vorige Version wieder live. Geräte holen sie beim nächsten Start.

**Neue Android-Version ist fehlerhaft:** Android nimmt keine ältere Versionsnummer an. Also erst wie oben zurücknehmen und dann eine neue Version veröffentlichen. Bis dahin unter [Releases](https://github.com/L-H0lz/depot/releases) die fehlerhafte Version löschen, damit niemand sie mehr lädt.

**Offline-Start hängt an einer alten Fassung:** `sw.js` nie löschen, sondern durch eine Fassung ersetzen, die `registration.unregister()` aufruft.

**Daten weg:** Sie liegen an bis zu drei Stellen: auf jedem Gerät, im Konto und in der Datei aus „Datensicherung“. Wiederherstellen in den Einstellungen; `tests/sicherung.spec.js` prüft das bei jeder Änderung.

**Ein Nutzer meldet einen Fehler:** Einstellungen, Hilfe und Rechtliches, Fehlerprotokoll, „Als Datei sichern“. Es enthält keine Zugangsdaten und keine Beträge.

**Geheimer Schlüssel ins Repository geraten:** Zuerst beim Anbieter sperren und neu erstellen, dann aus dem Code entfernen. Löschen allein genügt nicht, der Verlauf ist öffentlich. Der Signierschlüssel der Android-App liegt nur als GitHub-Secret und beim Betreiber.

## Überwachung

`Live-Prüfung` läuft alle drei Stunden und nach jeder Veröffentlichung: Seite erreichbar, richtiger Stand, Ladezeit, Dienste erreichbar, Kontodaten ohne Anmeldung gesperrt, keine bekannten schweren Lücken in den Paketen der App. Bei einem fehlgeschlagenen geplanten Lauf schickt GitHub eine E-Mail. Eine Besucherzählung gibt es absichtlich nicht.
