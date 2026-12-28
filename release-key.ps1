param([switch]$Generate, [string]$Installer, [string]$Manifest)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$scope=[Security.Cryptography.DataProtectionScope]::CurrentUser
$secretDir=Join-Path $env:LOCALAPPDATA 'CodexQuotaPublisher'
$secret=Join-Path $secretDir 'release-key.dpapi'
if ($Generate) {
  if(Test-Path -LiteralPath $secret){throw 'Existing signing key. Refusing to overwrite.'}
  $pair = node -e "const c=require('node:crypto'),p=c.generateKeyPairSync('ed25519');console.log(JSON.stringify({pub:p.publicKey.export({type:'spki',format:'pem'}),priv:p.privateKey.export({type:'pkcs8',format:'der'}).toString('base64')}))" | ConvertFrom-Json
  if($LASTEXITCODE -or !$pair.priv){throw 'Key creation failed'}
  $protected=[Security.Cryptography.ProtectedData]::Protect([Convert]::FromBase64String($pair.priv),$null,$scope)
  New-Item -ItemType Directory $secretDir -Force | Out-Null
  [IO.File]::WriteAllBytes($secret,$protected)
  [IO.File]::WriteAllText((Join-Path $PSScriptRoot 'release-public.pem'),$pair.pub)
  Write-Host 'Public key saved. Private signing key protected by Windows DPAPI (current user).'
  return
}
if(!$Installer -or !$Manifest){throw 'Specify -Installer and -Manifest'}
$bytes=[Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($secret),$null,$scope)
try {
  [Convert]::ToBase64String($bytes) | node .\sign-release.cjs $Installer $Manifest
  if($LASTEXITCODE){throw 'Signing failed'}
} finally {
  [Array]::Clear($bytes,0,$bytes.Length)
}