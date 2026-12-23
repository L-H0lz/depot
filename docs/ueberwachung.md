# Überwachung

`monitor/index.html`, erreichbar unter https://l-h0lz.github.io/depot/monitor/. Eigene Seite neben der App; sie ist nicht in der Android-App enthalten und wird von der App nicht verlinkt.

- Die Seite liest beim Öffnen die öffentliche GitHub-Schnittstelle, ohne Anmeldung. GitHub erlaubt so 60 Abfragen pro Stunde und Internetanschluss; ein Aufruf braucht 8.
- Die Seite ist öffentlich. Keine Schlüssel, Zugänge oder Nutzerdaten einbauen.
- Downloads: Jede Veröffentlichung lädt im Installationstest (`android.yml`) einmal die vorige Version. Diese Abrufe werden anhand der Läufe geschätzt und getrennt gezeigt.
- GitHub nennt nur Gesamtzahlen, keinen Verlauf pro Tag. „Seit dem letzten Besuch“ merkt sich der Browser (localStorage `monitor`).
- Dienste: Ohne Zugang zeigt die Prüfung nur, ob sie antworten. Nur beim Wechselkurs wird auch der Inhalt geprüft.
- Ruft die App einen neuen Dienst auf, gehört er in die Liste `PLAIN`.
