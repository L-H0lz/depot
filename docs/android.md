# Android-App bauen und veröffentlichen

Installieren und aktualisieren auf dem Handy: <https://l-h0lz.github.io/depot/app/>

## Neue Version veröffentlichen

1. [Actions > Android](https://github.com/L-H0lz/depot/actions/workflows/android.yml) öffnen.
2. Rechts auf **Run workflow** klicken, `main` lassen, noch einmal **Run workflow**. Ohne Haken bei „Veröffentlichen“ wird nur gebaut und der Schlüssel geprüft.
3. Nach einigen Minuten steht die neue APK unter dem Link oben bereit.

Vor der Veröffentlichung installiert der Bau genau diese APK in einem Emulator: neu, als Update über die bisherige Version (alle Daten müssen bleiben) und gegen eine APK mit fremdem Schlüssel. Schlägt etwas fehl, erscheint keine neue Version. Die Tests stehen in `tests-apk/`.

Die Versionsnummer steigt mit jedem Lauf von selbst (Laufnummer des Workflows). Deshalb `android.yml` nicht umbenennen.
Repository und Downloads sind öffentlich. In der APK steckt nur, was auch die Webseite enthält, keine persönlichen Daten und kein Alpaca-Schlüssel.

## Schlüssel einmalig einrichten (Windows)

Android nimmt ein Update nur an, wenn es mit demselben Schlüssel signiert ist wie die installierte App. Der Schlüssel entsteht auf deinem PC und liegt danach nur dort, auf deinem USB-Stick und als Secret bei GitHub. Secrets kann bei GitHub niemand wieder auslesen, auch du nicht.

1. Im Browser bei GitHub anmelden.
2. Start drücken, `powershell` tippen, **Windows PowerShell** öffnen.
3. Diese Zeile einfügen und Enter drücken:
   ```
   irm https://raw.githubusercontent.com/L-H0lz/depot/main/tools/schluessel-erstellen.ps1 | iex
   ```
4. Den zwei Schritten im Fenster folgen. Es kopiert die Werte in die Zwischenablage und öffnet die richtige GitHub-Seite; du tippst nur die Namen `ANDROID_KEY_BASE64` und `ANDROID_KEY_PASSWORD` ein.
5. Den Ordner `Depot-Schluessel` (in deinem Benutzerordner) auf einen USB-Stick kopieren.

Den Ordner nie ins Repository legen, verschicken oder in einen Chat kopieren.

**PC verloren oder GitHub-Secret gelöscht?** Ordner vom USB-Stick zurück in den Benutzerordner kopieren und Schritt 3 wiederholen. Ein vorhandener Schlüssel wird nie überschrieben.

**Schlüssel ganz verloren?** Dann in der App zuerst eine Datensicherung speichern, die App deinstallieren, mit neuem Schlüssel installieren und die Sicherung wiederherstellen.

`tools/zertifikat-sha256.txt` enthält den öffentlichen Fingerabdruck des Schlüssels (nicht geheim). Weicht er ab, bricht der Bau ab, bevor eine APK erscheint, die sich nicht als Update installieren lässt.

## Googles Regeln für Apps außerhalb des Play Store (Stand 22.12.2026)

- Heute ist in Deutschland nur die übliche Erlaubnis „Unbekannte Apps installieren“ nötig.
- Google weitet die [Entwicklerprüfung](https://developer.android.com/blog/posts/android-developer-verification-2027) ab Januar 2027 schrittweise auf alle Länder und Installationswege aus. Ein Datum für Deutschland nennt Google nicht.
- Danach lassen sich nicht registrierte Apps nur noch nach einer [einmaligen Freischaltung](https://developer.android.com/developer-verification/guides/faq) installieren und aktualisieren: Entwickleroptionen einschalten, Neustart, ein Tag Wartezeit, bestätigen. Sie kostet nichts und kann dauerhaft gelten.
- Alternative ohne Kosten: ein [Konto für begrenzte Verteilung](https://support.google.com/android-developer-console/answer/17131204) für bis zu 50 Geräte, ohne Ausweis, aber mit Google-Zahlungsprofil (Name und Adresse). Es nimmt nur App-IDs an, die Android noch nie gesehen hat. Ob eine schon installierte App noch angenommen wird, ist daher unsicher.
- Das volle Konto kostet einmalig 25 US-Dollar und ist für die eigene Nutzung nicht nötig.
