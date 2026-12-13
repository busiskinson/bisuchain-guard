# Fills in the secrets of backend/.env on this computer. Nothing is printed or
# sent anywhere. Run it yourself in a PowerShell terminal.
param([string]$BackendDir = (Join-Path (Split-Path $PSScriptRoot) 'backend'))
$ErrorActionPreference = 'Stop'

$envFile = Join-Path $BackendDir '.env'
$text = [IO.File]::ReadAllText($envFile)

# 1. Secret key, typed or pasted without being shown.
$secure = Read-Host 'Paste the Supabase SECRET key, then press Enter (it stays hidden)' -AsSecureString
$pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
$key = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer).Trim()
[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
if ($key -notmatch '^(sb_secret_[A-Za-z0-9_\-]+|eyJ[A-Za-z0-9_\-\.]+)$') {
    throw 'That does not look like a secret key (it starts with sb_secret_). Nothing was changed.'
}

# 2. A random password for the API's database login.
$chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'
$bytes = New-Object byte[] 40
[Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
$password = -join ($bytes | ForEach-Object { $chars[$_ % $chars.Length] })

$text = $text -replace '(?m)^(DATABASE_URL=postgresql://[^:/]+:)[^@\r\n]*@', "`${1}$password@"
$text = $text -replace '(?m)^SUPABASE_SECRET_KEY=[^\r\n]*', "SUPABASE_SECRET_KEY=$key"
[IO.File]::WriteAllText($envFile, $text)

# 3. The database certificate you downloaded from the dashboard.
$certificate = Get-ChildItem (Join-Path $env:USERPROFILE 'Downloads') -Filter 'prod-ca*.crt' -ErrorAction SilentlyContinue |
    Sort-Object LastWriteTime -Descending | Select-Object -First 1
if ($certificate) {
    Copy-Item $certificate.FullName (Join-Path $BackendDir 'prod-ca.crt') -Force
    Write-Host 'OK: certificate copied to backend\prod-ca.crt'
} elseif (-not (Test-Path (Join-Path $BackendDir 'prod-ca.crt'))) {
    Write-Warning 'No prod-ca*.crt in Downloads. Download it, then run this script again.'
}

# 4. The database must learn the same password: paste this in the SQL Editor.
Set-Clipboard -Value "alter role chain_guard_api with login password '$password';"
Write-Host 'OK: backend\.env updated.'
Write-Host 'NEXT: in the Supabase SQL Editor open a new query, press Ctrl+V, then Run. Do not save it.'
