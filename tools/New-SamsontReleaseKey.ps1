[CmdletBinding()]
param(
    [string]$OutputDirectory = (Join-Path $env:USERPROFILE "Documents\Samsont-Release-Key")
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

function Get-KeyToolPath {
    if ($env:JAVA_HOME) {
        $candidate = Join-Path $env:JAVA_HOME "bin\keytool.exe"
        if (Test-Path $candidate) { return $candidate }
    }

    $command = Get-Command "keytool.exe" -ErrorAction SilentlyContinue
    if ($command) { return $command.Source }

    $command = Get-Command "keytool" -ErrorAction SilentlyContinue
    if ($command) { return $command.Source }

    throw "Java keytool was not found. Install JDK 17 or newer, then open a new PowerShell window."
}

$keytool = Get-KeyToolPath
$null = New-Item -ItemType Directory -Force -Path $OutputDirectory

$keystorePath = Join-Path $OutputDirectory "Samsont-Release-Private.p12"
$passwordPath = Join-Path $OutputDirectory "Samsont-Release-Password.txt"
$fingerprintPath = Join-Path $OutputDirectory "Samsont-Release-Certificate-SHA256.txt"
$fileHashPath = Join-Path $OutputDirectory "Samsont-Release-Keystore-SHA256.txt"
$certificatePath = Join-Path $OutputDirectory "Samsont-Release-Certificate.pem"

foreach ($path in @($keystorePath, $passwordPath, $fingerprintPath, $fileHashPath, $certificatePath)) {
    if (Test-Path $path) {
        throw "Refusing to overwrite an existing key or report: $path. Choose a new output directory or back up the existing files first."
    }
}

# 256 bits of cryptographically secure randomness, represented as 64 hex characters.
$randomBytes = New-Object byte[] 32
$rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
try {
    $rng.GetBytes($randomBytes)
}
finally {
    $rng.Dispose()
}
$password = -join ($randomBytes | ForEach-Object { $_.ToString("x2") })
[Array]::Clear($randomBytes, 0, $randomBytes.Length)

Write-Host "Creating a dedicated Samsont Android release keystore..." -ForegroundColor Cyan
$generateArgs = @(
    "-genkeypair",
    "-noprompt",
    "-storetype", "PKCS12",
    "-keystore", $keystorePath,
    "-storepass", $password,
    "-keypass", $password,
    "-alias", "samsont-release",
    "-keyalg", "RSA",
    "-keysize", "3072",
    "-sigalg", "SHA256withRSA",
    "-validity", "9125",
    "-dname", "CN=Samsont, O=Samsont, C=IR"
)
$generateOutput = & $keytool @generateArgs 2>&1
if ($LASTEXITCODE -ne 0) {
    throw "keytool could not create the keystore: $($generateOutput -join ' ')"
}

$listArgs = @(
    "-list", "-v",
    "-storetype", "PKCS12",
    "-keystore", $keystorePath,
    "-storepass", $password,
    "-alias", "samsont-release"
)
$listOutput = & $keytool @listArgs 2>&1
if ($LASTEXITCODE -ne 0) {
    throw "The generated keystore could not be reopened and verified: $($listOutput -join ' ')"
}

$match = [regex]::Match(($listOutput -join "`n"), "SHA256:\s*([0-9A-Fa-f:]{64,100})")
if (-not $match.Success) {
    throw "Could not read the certificate SHA-256 fingerprint from keytool."
}

$fingerprint = ($match.Groups[1].Value -replace ":", "").ToUpperInvariant()
if ($fingerprint.Length -ne 64) {
    throw "Unexpected certificate fingerprint length: $($fingerprint.Length)"
}

$exportArgs = @(
    "-exportcert", "-rfc",
    "-storetype", "PKCS12",
    "-keystore", $keystorePath,
    "-storepass", $password,
    "-alias", "samsont-release",
    "-file", $certificatePath
)
$exportOutput = & $keytool @exportArgs 2>&1
if ($LASTEXITCODE -ne 0 -or -not (Test-Path $certificatePath)) {
    throw "Could not export the public signing certificate: $($exportOutput -join ' ')"
}

# Secret values are saved locally without trailing newline characters.
[System.IO.File]::WriteAllText($passwordPath, $password, [System.Text.Encoding]::ASCII)
[System.IO.File]::WriteAllText($fingerprintPath, $fingerprint, [System.Text.Encoding]::ASCII)

$keystoreHash = (Get-FileHash -Algorithm SHA256 -LiteralPath $keystorePath).Hash.ToLowerInvariant()
[System.IO.File]::WriteAllText($fileHashPath, $keystoreHash, [System.Text.Encoding]::ASCII)

$base64 = [Convert]::ToBase64String([System.IO.File]::ReadAllBytes($keystorePath))
Set-Clipboard -Value $base64

Write-Host ""
Write-Host "Samsont Release keystore created and reopened successfully." -ForegroundColor Green
Write-Host "Keystore:          $keystorePath"
Write-Host "Password file:     $passwordPath"
Write-Host "Public certificate:$certificatePath"
Write-Host "Certificate SHA256:$fingerprint"
Write-Host "Keystore SHA256:   $keystoreHash"
Write-Host ""
Write-Host "The Base64 keystore value is now in the Windows clipboard." -ForegroundColor Cyan
Write-Host "Do NOT paste the keystore, password, or Base64 value into this chat or any repository file."
Write-Host "Add the three values directly to GitHub Actions Secrets as described in SECURITY.md."
Write-Host ""
Write-Host "Back up the .p12 file to at least two separate offline locations." -ForegroundColor Yellow
Write-Host "Store the password separately in a password manager. Keep the public certificate and SHA256 reports with your release records."
