# Erstellt den Schlüssel, mit dem die Android-App signiert wird, und hilft beim Eintragen in GitHub.
# Läuft nur auf dem eigenen PC und schickt nichts ins Internet. Anleitung: docs/android.md
& {
  $ErrorActionPreference = 'Stop'
  $ordner = if ($env:DEPOT_KEY_DIR) { $env:DEPOT_KEY_DIR } else { Join-Path $HOME 'Depot-Schluessel' }
  $datei = Join-Path $ordner 'depot.p12'
  $pwDatei = Join-Path $ordner 'passwort.txt'
  $seite = 'https://github.com/L-H0lz/depot/settings/secrets/actions/new'

  if ((Test-Path $datei) -and (Test-Path $pwDatei)) {
    Write-Host "Der Schlüssel ist schon da und bleibt unverändert: $ordner" -ForegroundColor Yellow
  } elseif ((Test-Path $datei) -or (Test-Path $pwDatei)) {
    throw "In $ordner fehlt eine der beiden Dateien depot.p12 und passwort.txt. Bitte aus der Sicherung zurückkopieren."
  } else {
    New-Item -ItemType Directory -Force $ordner | Out-Null
    $zufall = New-Object byte[] 24
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    $rng.GetBytes($zufall)
    $passwort = [Convert]::ToBase64String($zufall).Replace('+', 'x').Replace('/', 'y')
    $rsa = New-Object Security.Cryptography.RSACng 4096
    $anfrage = New-Object Security.Cryptography.X509Certificates.CertificateRequest 'CN=Depot', $rsa, ([Security.Cryptography.HashAlgorithmName]::SHA256), ([Security.Cryptography.RSASignaturePadding]::Pkcs1)
    $jetzt = [DateTimeOffset]::UtcNow
    $zert = $anfrage.CreateSelfSigned($jetzt.AddDays(-1), $jetzt.AddYears(50))
    $bytes = $zert.Export([Security.Cryptography.X509Certificates.X509ContentType]::Pfx, $passwort)
    [IO.File]::WriteAllBytes($datei, $bytes)
    [IO.File]::WriteAllText($pwDatei, $passwort)
    Write-Host "Schlüssel erstellt: $ordner" -ForegroundColor Green
  }
  if ($env:DEPOT_KEY_DIR) { return }

  Set-Clipboard ([Convert]::ToBase64String([IO.File]::ReadAllBytes($datei)))
  Start-Process $seite
  Write-Host ''
  Write-Host 'Schritt 1 von 2: Im Browser hat sich GitHub geöffnet.'
  Write-Host '  Name:   ANDROID_KEY_BASE64'
  Write-Host '  Secret: ins Feld klicken und Strg+V drücken (der Inhalt ist schon kopiert)'
  Write-Host '  Dann auf "Add secret" klicken.'
  Read-Host 'Fertig? Dann hier Enter drücken'

  Set-Clipboard ([IO.File]::ReadAllText($pwDatei).Trim())
  Start-Process $seite
  Write-Host 'Schritt 2 von 2: GitHub hat sich noch einmal geöffnet.'
  Write-Host '  Name:   ANDROID_KEY_PASSWORD'
  Write-Host '  Secret: ins Feld klicken und Strg+V drücken'
  Write-Host '  Dann auf "Add secret" klicken.'
  Read-Host 'Fertig? Dann hier Enter drücken'
  Set-Clipboard ' '

  Start-Process $ordner
  Write-Host 'Zum Schluss: Den geöffneten Ordner auf einen USB-Stick kopieren.' -ForegroundColor Green
  Write-Host 'Ohne diesen Schlüssel sind später keine Updates der App möglich. Bitte niemandem schicken, auch nicht in den Chat.'
}
