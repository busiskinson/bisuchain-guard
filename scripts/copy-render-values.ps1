# Copies every value Render needs as one block, without showing them.
# In Render: the service > Environment > Add from .env > Ctrl+V.
param([string]$BackendDir = (Join-Path (Split-Path $PSScriptRoot) 'backend'))
$ErrorActionPreference = 'Stop'

$lines = Get-Content (Join-Path $BackendDir '.env')
$names = 'SUPABASE_URL', 'SUPABASE_SECRET_KEY', 'DATABASE_URL', 'CORS_ORIGIN',
    'RPC_URL', 'CONTRACT_ADDRESS', 'REGISTRAR_PRIVATE_KEY'

$block = foreach ($name in $names) {
    $line = $lines | Where-Object { $_.StartsWith("$name=") } | Select-Object -First 1
    $value = if ($line) { $line.Substring($name.Length + 1).Trim() } else { '' }
    if (-not $value) { throw "$name has no value in backend\.env. Nothing was copied." }
    "$name=$value"
}
# The certificate goes on one line; the API turns \n back into line breaks.
$certificate = (Get-Content (Join-Path $BackendDir 'prod-ca.crt') | Where-Object { $_.Trim() }) -join '\n'

Set-Clipboard -Value (($block + "DATABASE_CA_CERT=`"$certificate`"") -join "`n")
Write-Host "Copied $($names.Count + 1) values. Paste them into Render, then run: Set-Clipboard ' '"
