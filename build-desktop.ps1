param([Parameter(Mandatory)][string]$Stage,[Parameter(Mandatory)][string]$Output)
$ErrorActionPreference='Stop'
Set-Location -LiteralPath $PSScriptRoot
$Stage=[IO.Path]::GetFullPath($Stage)
$Output=[IO.Path]::GetFullPath($Output)
$version=(Get-Content -LiteralPath .\package.json -Raw -Encoding utf8 | ConvertFrom-Json).version
if($version -notmatch '^\d+\.\d+\.\d+$'){throw 'Invalid version'}
$root=Join-Path $env:LOCALAPPDATA 'electron-builder\Cache'
$rcedit=(Get-ChildItem -LiteralPath "$root\winCodeSign-2.6.0" -File -Recurse -Filter rcedit-x64.exe | Select-Object -First 1).FullName
$makensis=(Get-ChildItem -LiteralPath "$root\nsis-3.0.4.1" -File -Recurse -Filter makensis.exe | Where-Object DirectoryName -NotMatch '\\Bin$' | Select-Object -First 1).FullName
if(!$rcedit -or !$makensis){throw 'See README for Windows build tools'}
if(!(Test-Path -LiteralPath $Stage)){
  $zip=Get-ChildItem -LiteralPath "$env:LOCALAPPDATA\electron\Cache" -Recurse -File -Force | Where-Object Name -eq 'electron-v43.4.1-win32-x64.zip' | Select-Object -First 1
  if((Get-FileHash -LiteralPath $zip.FullName).Hash -ne 'C2EF9A5F65472C34D14BD3E67B7D14E66B0C01F124ABA45263D6A4232160E13A'){throw 'Unexpected Electron distribution'}
  [IO.Compression.ZipFile]::ExtractToDirectory($zip.FullName,$Stage)
}
if((Get-Content -LiteralPath "$Stage\version" -Raw).Trim() -ne '43.4.1'){throw 'Unexpected Electron version'}
$ui=Join-Path $Stage 'resources\app'
New-Item -ItemType Directory -Path $ui -Force | Out-Null
node desktop-ui.cjs $ui
if($LASTEXITCODE){throw 'Renderer build failed'}
node --check "$ui\renderer.js"
if($LASTEXITCODE){throw 'Renderer check failed'}
& "$PSScriptRoot\icon.ps1" "$ui\app.ico"
$exe=Join-Path $Stage 'CodexQuota.exe'
Copy-Item -LiteralPath "$Stage\electron.exe" -Destination $exe -Force
& $rcedit $exe --set-icon "$ui\app.ico" --set-version-string ProductName 'Codex 额度看板' --set-version-string FileDescription 'Codex 额度看板' --set-version-string InternalName CodexQuota --set-version-string OriginalFilename CodexQuota.exe --set-product-version $version --set-file-version $version
if($LASTEXITCODE){throw 'Icon failed'}
$lists=Join-Path (Split-Path -Parent $Stage) 'nsis-manifest'
New-Item -ItemType Directory -Force -Path $lists | Out-Null
$add=@()
$remove=@()
foreach($sub in @('','\locales','\resources\app')){
  $add+='SetOutPath "$INSTDIR'+$sub+'"'
  $files=Get-ChildItem -LiteralPath ($Stage+$sub) -File
  foreach($file in $files){
    if($sub -eq '' -and $file.Name -notmatch '^(CodexQuota\.exe|LICENSE|LICENSES\.chromium\.html|version|vk_swiftshader_icd\.json|[\w.-]+\.(bin|dll|pak|dat))$'){continue}
    if($sub -eq '\locales' -and $file.Name -notin @('zh-CN.pak','zh-TW.pak','en-US.pak')){continue}
    if($sub -eq '\resources\app' -and $file.Name -notin @('projects.cjs','signals.cjs','signal-monitor.cjs','analytics.cjs','official.cjs','updates.cjs','ci-public.pem','float.js','float.html','float-preload.cjs','main.cjs','scan.cjs','periods.cjs','preload.cjs','renderer.js','index.html','package.json','app.ico')){continue}
    $add+='File "'+$file.FullName+'"'
    $remove+='Delete "$INSTDIR'+$sub+'\'+$file.Name+'"'
  }
}
$add | Set-Content "$lists\install-files.nsh" -Encoding utf8BOM
$remove | Set-Content "$lists\remove-files.nsh" -Encoding utf8BOM
& $makensis /V2 /INPUTCHARSET UTF8 "/DAPP_VERSION=$version" "/DSTAGE=$Stage" "/DOUTPUT=$Output" "/DINCLUDE_DIR=$lists" "$PSScriptRoot\setup.nsi"
if($LASTEXITCODE){throw 'Setup build failed'}
Get-Item -LiteralPath $Output | Select-Object FullName,Length