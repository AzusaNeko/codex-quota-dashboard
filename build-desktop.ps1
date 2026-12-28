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
node stage.cjs
if($LASTEXITCODE){throw 'UI build failed'}
cargo build --release --locked --manifest-path src-tauri/Cargo.toml
if($LASTEXITCODE){throw 'Tauri compile failed'}
$bin=if($env:CARGO_TARGET_DIR){Join-Path $env:CARGO_TARGET_DIR 'release\CodexQuota.exe'}else{"$PWD\src-tauri\target\release\CodexQuota.exe"}
$ui=Join-Path $Stage 'resources\app'
New-Item -ItemType Directory -Path $ui -Force | Out-Null
$exe=Join-Path $Stage 'CodexQuota.exe'
Copy-Item -LiteralPath $bin -Destination $exe -Force
$loader=Join-Path (Split-Path -Parent $bin) 'WebView2Loader.dll'
if(Test-Path -LiteralPath $loader){Copy-Item -LiteralPath $loader -Destination $Stage -Force}
Copy-Item -Path "$PWD\dist\engine\*" -Destination $ui -Force
Copy-Item -LiteralPath "$PWD\src-tauri\icons\icon.ico" -Destination "$ui\app.ico" -Force
$node=(Get-Command node.exe).Source
if((node -p "process.versions.node.split('.')[0]") -ne '24'){throw 'Node 24 required'}
Copy-Item -LiteralPath $node -Destination "$ui\node.exe" -Force
if(Test-Path -LiteralPath (Join-Path (Split-Path -Parent $node) 'LICENSE')){
 Copy-Item -LiteralPath (Join-Path (Split-Path -Parent $node) 'LICENSE') -Destination "$ui\LICENSE-node.txt" -Force
}else{
 Invoke-WebRequest "https://raw.githubusercontent.com/nodejs/node/$(node --version)/LICENSE" -OutFile "$ui\LICENSE-node.txt"
}
Copy-Item -LiteralPath "$PWD\LICENSE" -Destination "$ui\LICENSE" -Force
& $rcedit $exe --set-icon "$ui\app.ico" --set-version-string ProductName 'Codex 额度看板' --set-version-string FileDescription 'Codex 额度看板' --set-version-string InternalName CodexQuota --set-version-string OriginalFilename CodexQuota.exe --set-product-version $version --set-file-version $version
if($LASTEXITCODE){throw 'Icon failed'}
$lists=Join-Path (Split-Path -Parent $Stage) 'nsis-manifest'
New-Item -ItemType Directory -Force -Path $lists | Out-Null
$add=@()
$remove=@()
foreach($sub in @('','\resources\app')){
  $add+='SetOutPath "$INSTDIR'+$sub+'"'
  $names=if(!$sub){'CodexQuota.exe';if(Test-Path -LiteralPath $loader){'WebView2Loader.dll'}}else{@('node.exe','app.ico','LICENSE','LICENSE-node.txt','service.cjs','index-job.cjs','projects.cjs','signals.cjs','signal-monitor.cjs','analytics.cjs','official.cjs','updates.cjs','ci-public.pem','scan.cjs','periods.cjs','package.json')}
  foreach($name in $names){
    $file=Get-Item -LiteralPath "$Stage$sub\$name"
    $add+='File "'+$file.FullName+'"'
    $remove+='Delete "$INSTDIR'+$sub+'\'+$file.Name+'"'
  }
}
$add | Set-Content "$lists\install-files.nsh" -Encoding utf8BOM
$remove | Set-Content "$lists\remove-files.nsh" -Encoding utf8BOM
& $makensis /V2 /INPUTCHARSET UTF8 "/DAPP_VERSION=$version" "/DSTAGE=$Stage" "/DOUTPUT=$Output" "/DINCLUDE_DIR=$lists" "$PSScriptRoot\setup.nsi"
if($LASTEXITCODE){throw 'Setup build failed'}
Get-Item -LiteralPath $Output | Select-Object FullName,Length