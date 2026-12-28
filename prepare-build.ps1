# Run from PowerShell 7 with 7-Zip installed. Existing verified archives may be reused.
$ErrorActionPreference='Stop'
$local=$env:LOCALAPPDATA
$cache=Join-Path $local 'electron-builder\Cache'
$seven=(Get-Command 7z.exe -ErrorAction SilentlyContinue).Source
if(!$seven -and (Test-Path -LiteralPath "$env:ProgramFiles\7-Zip\7z.exe")){$seven="$env:ProgramFiles\7-Zip\7z.exe"}
if(!$seven -and (Test-Path -LiteralPath $cache)){
  $seven=(Get-ChildItem -LiteralPath $cache -Recurse -Filter '7za.exe' | Select-Object -First 1).FullName
}
function Get-BuildFile($dir,$url,$sha){
  New-Item -Path $dir -ItemType Directory -Force | Out-Null
  $name=Split-Path -Leaf $url
  $file=Join-Path $dir $name
  if(!(Test-Path -LiteralPath $file)){
    Invoke-WebRequest -Uri $url -OutFile $file
  }
  if((Get-FileHash -LiteralPath $file).Hash -ne $sha){throw "Unexpected SHA-256 for $name"}
  return $file
}
$zip=Get-BuildFile "$local\electron\Cache" 'https://github.com/electron/electron/releases/download/v43.4.1/electron-v43.4.1-win32-x64.zip' 'C2EF9A5F65472C34D14BD3E67B7D14E66B0C01F124ABA45263D6A4232160E13A'
foreach($item in @(
  @{name='winCodeSign-2.6.0';tool='rcedit-x64.exe';sha='CDAEC7154DDA7CC31F88D886E2489379A0625A737D610B5AE7F62A12F16743A4'},
  @{name='nsis-3.0.4.1';tool='makensis.exe';sha='9877DF902530F96357D13A7A31AE2B9DF67F48B11FFC9A1700A7C961574EC5FA'}
)){
  $name=$item.name
  $dir=Join-Path $cache $name
  $archive=Get-BuildFile $dir "https://github.com/electron-userland/electron-builder-binaries/releases/download/$name/$name.7z" $item.sha
  if(!(Get-ChildItem -LiteralPath $dir -Recurse -File -Filter $item.tool)){
    if(!$seven){throw 'Please install 7-Zip and retry'}
    & $seven x $archive "-o$dir\quota-tools" -y
    if($LASTEXITCODE){throw "Could not extract $name"}
  }
}
Write-Host 'Build archives verified.'
