# Kursquelle austauschen

Alle Kursdaten der App kommen über eine einzige Schnittstelle. Der Anbieter (zurzeit Alpaca) steckt vollständig im Skriptblock `<script id="quelle">` in `index.html`: Adressen, Formate, Zugangsdaten und Fehlertexte. Der Rest der App kennt nur die Funktionen unten. Der Wechselkurs (frankfurter.dev) und die Firmenlogos (logo.dev) gehören nicht dazu.

Der Block steht bewusst in `index.html` und nicht in einer eigenen Datei: `sw.js` liefert eigene `.js`-Dateien aus dem Cache, jede Änderung bräuchte also einen neuen Dateinamen.

## Neue Quelle einbauen

1. Im Block `quelle` die Funktion `createSource` durch eine eigene ersetzen, die alle Funktionen unten liefert. Sonst muss nichts geändert werden.
2. Verlangt die neue Quelle andere Zugangsdaten, unter `settings.fields` andere Feldnamen verwenden. Gespeicherte Alpaca-Schlüssel gelten dann nicht mehr als Zugang.
3. Die Adressen der neuen Quelle oben in `index.html` in der `Content-Security-Policy` unter `connect-src` eintragen und die von Alpaca entfernen. Sonst sperrt der Browser die Abrufe.
4. In `tests/helpers.js` die Funktion `alpaca` und die Live-Verbindung durch einen Nachbau der neuen Quelle ersetzen und `npm test` ausführen. Eine kurze, vollständige Quelle als Vorlage steht in `tests/quelle.spec.js` (`simulated`).
5. Vor dem Umstieg klären, ob der Anbieter die Anzeige seiner Daten für andere Nutzer erlaubt.

Auf den Geräten bleiben zwischengespeichert: die Suchliste bis zu eine Woche, die letzten Kurse und die erkannten Splits bis zum nächsten Abruf. Bestand, Verkäufe und Verlauf hängen nicht von der Quelle ab.

## `createSource(ctx)`

`ctx` gibt der Quelle Zugriff auf Anmeldedaten, erst beim Abruf und nicht schon beim Start:

| | |
| --- | --- |
| `ctx.access()` | In den Einstellungen eingetragener Zugang, z. B. `{key,secret}`, oder `null` |
| `ctx.signedIn()` | Ist jemand im Konto angemeldet? |
| `ctx.idToken()` | Promise mit einem gültigen Firebase-Ausweis (JWT); schlägt fehl, wenn niemand angemeldet ist |

Zurück kommt ein Objekt. Zeitpunkte sind Millisekunden seit 1970, Kerzen verwenden Sekunden. Alle Preise in US-Dollar.

| Feld | Bedeutung |
| --- | --- |
| `name` | Name für Meldungen, z. B. „Alpaca kennt den Ticker … nicht.“ |
| `feed` | Zusatz hinter „Live verbunden“, darf leer sein |
| `index` | Kürzel eines ETF auf den S&P 500 in dieser Quelle, Vergleich für Simulation und Marktvergleich |
| `liveMax` | So viele Aktien nimmt die Live-Verbindung höchstens an |
| `settings` | `{title,fields,note,missing}` für den Abschnitt in den Einstellungen. `fields`: Eingabefelder `[{name,placeholder,type}]`, leer = kein eigener Zugang nötig. `missing`: Hinweis in der Suche, solange `ready()` falsch ist |
| `ready()` | Kann die Quelle jetzt liefern? Solange nicht, ruft die App nichts ab |

| Funktion | Ergebnis |
| --- | --- |
| `clock()` | `{open,nextOpen,nextClose}` oder `null`, wenn unbekannt. Die App schätzt dann nach Uhrzeit |
| `quotes(syms)` | `{quotes,rejected,error}`. `quotes`: `{AAPL:{price,at,prev,prevAt}}` mit letztem Kurs und Vortagesschluss. `rejected`: Kürzel, die die Quelle ablehnt. `error`: Fehlertext oder `''`; Teilergebnisse trotz Fehler sind erlaubt |
| `candles(sym,{interval,from,limit})` | Die **neuesten** `limit` Kerzen, aufsteigend: `[{time,o,h,l,c,v}]`, `time` = Beginn. `interval`: `1Min`, `5Min`, `10Min`, `1Hour`, `1Day`, `1Week`, `1Month`, `12Month`. `from` = 0: so weit zurück wie möglich |
| `history(syms,{interval,from})` | Alle Kerzen mehrerer Aktien seit `from`, aufsteigend: `{AAPL:[{time,c}]}` |
| `daily(syms,{from})` | **Alle** Tagesschlusskurse für Simulation und Marktvergleich seit `from` (`JJJJ-MM-TT`, frühestens `2016-01-01`), aufsteigend: `{AAPL:{total:[[Tag,Kurs]],price:[[Tag,Kurs]],all:true}}`. `price` ist um Splits und Abspaltungen bereinigt, `total` zusätzlich um Dividenden. `all`: Kurse aller US-Börsen (`true`) oder nur von `feed` (`false`), darf fehlen. Darf ganz fehlen: Dann blendet die App Simulation und Vergleich aus |
| `symbols()` | Suchliste `[[Kürzel,Firmenname]]` |
| `companyName(sym)` | Firmenname, `null` = Kürzel unbekannt, `''` = gerade nicht abrufbar |
| `splits(syms,{from,to})` | `[{sym,ex,f}]`: Ex-Tag `JJJJ-MM-TT` (New York), `f` = neue je alte Aktie. `from` und `to` in derselben Schreibweise |
| `live(on)` | Live-Verbindung, siehe unten. `null` statt einer Funktion = keine, die App fragt dann nur alle 30 Sekunden ab |

**Splits und Kurse:** `candles` und `history` liefern split-bereinigte Kurse. `quotes` liefert Kurse so, wie sie zum Zeitpunkt `at` bzw. `prevAt` gehandelt wurden, also **nicht** bereinigt; die App rechnet sie selbst um. Bereinigt eine Quelle auch hier, muss sie als `prevAt` die aktuelle Zeit angeben, sonst wird doppelt umgerechnet.

**Kursspeicher:** Die Tageskurse aus `daily` hebt die App in IndexedDB auf dem Gerät auf (Datenbank `kurse`) und lädt danach nur die letzten Tage nach. Weichen die sich überschneidenden Tage ab, etwa nach einer Dividende oder einem Split, lädt sie die Aktie ganz neu, spätestens nach 30 Tagen ohnehin. Beim Wechsel der Quelle deshalb die Versionsnummer der Datenbank erhöhen und den alten Inhalt löschen (`openDaily`).

**Fehler:** Funktionen schlagen mit `Error(text)` fehl, der Text ist deutsch und wird bei `candles` und `symbols` angezeigt. Darf die Quelle keine Splits liefern, wirft `splits` einen Fehler mit `code:'DENIED'`; sein Text steht dann in den Einstellungen.

### Live-Verbindung

`live(on)` baut eine Verbindung auf und gibt `{alive(),close(),watch(syms)}` zurück. `alive()` sagt, ob sie noch besteht, `watch` nennt die vollständige Liste der gewünschten Aktien. Die Quelle meldet über `on`, aber nie schon während des Aufrufs von `live`:

| | |
| --- | --- |
| `on.open()` | Bereit, die App ruft jetzt `watch` auf |
| `on.confirmed(syms)` | Diese Aktien kommen wirklich live |
| `on.trade({sym,price,at,size})` | Handel. In die Kerzen kommen nur Geschäfte ab 100 Stück, wie an der Börse üblich |
| `on.error(text)` | Meldung für die Statuszeile |
| `on.close(retry)` | Verbindung beendet. `retry` = falsch: nicht von selbst neu verbinden |

Wiederholungen und Wartezeiten übernimmt die App.

## Quelle über einen eigenen Server

Vorgesehen, aber nicht gebaut: Der Server hält den Schlüssel des Anbieters und prüft die Anmeldung im Konto. Die Quelle hat dann keine `fields`, setzt `ready:ctx.signedIn` und schickt `Authorization: Bearer <await ctx.idToken()>` mit. Beim An- und Abmelden startet bzw. beendet die App den Abruf von selbst. Ein Test in `tests/quelle.spec.js` spielt das durch.
