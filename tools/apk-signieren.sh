#!/usr/bin/env bash
# Signiert eine APK und prüft das Ergebnis. Wird von .github/workflows/android.yml aufgerufen.
# Schlüssel: KEY_BASE64 und KEY_PASSWORD. Mit PROBE=1 entfällt der Vergleich mit dem echten Schlüssel.
set -euo pipefail
in=$1 out=$2 key="$RUNNER_TEMP/key.p12" pin=tools/zertifikat-sha256.txt
trap 'rm -f "$key" "$RUNNER_TEMP/aligned.apk"' EXIT
if [ -z "${KEY_BASE64:-}" ] || [ -z "${KEY_PASSWORD:-}" ]; then
  echo '::error::Der Schlüssel fehlt. Bitte ANDROID_KEY_BASE64 und ANDROID_KEY_PASSWORD anlegen, siehe docs/android.md'; exit 1
fi
export KEY_PASSWORD
(umask 077; printf %s "$KEY_BASE64" | tr -d '[:space:]' | base64 -d > "$key") || { echo '::error::ANDROID_KEY_BASE64 ist unvollständig. Bitte neu einfügen, siehe docs/android.md'; exit 1; }
bt=$(ls -d "$ANDROID_HOME"/build-tools/*/ | grep -E '/[0-9.]+/$' | sort -V | tail -1)
"${bt}zipalign" -f -P 16 4 "$in" "$RUNNER_TEMP/aligned.apk"
# Ohne Alias: apksigner nimmt den einzigen Schlüssel der Datei. Das Passwort steht nie in der Befehlszeile.
"${bt}apksigner" sign --ks "$key" --ks-type PKCS12 --ks-pass env:KEY_PASSWORD --out "$out" "$RUNNER_TEMP/aligned.apk"
certs=$("${bt}apksigner" verify --print-certs "$out")
sha=$(sed -n 's/^.*certificate SHA-256 digest: //p' <<<"$certs" | head -1)
[ -n "$sha" ] || { echo '::error::Kein Zertifikat in der APK gefunden'; exit 1; }
echo "Zertifikat (SHA-256): $sha"
# Ein anderer Schlüssel würde Updates unmöglich machen, deshalb hier abbrechen
if [ -z "${PROBE:-}" ]; then
  if [ -f "$pin" ]; then
    [ "$(tr -d '[:space:]' < "$pin")" = "$sha" ] || { echo '::error::Das ist nicht der bisherige Schlüssel. Updates würden nicht mehr installiert.'; exit 1; }
  else echo "::warning::Fingerabdruck bitte in $pin eintragen: $sha"; fi
fi
"${bt}aapt2" dump badging "$out" | grep -E '^(package|minSdkVersion|targetSdkVersion|sdkVersion)'
