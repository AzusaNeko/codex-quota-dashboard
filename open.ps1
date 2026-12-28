$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$url = 'http://127.0.0.1:47821'
function Test-QuotaBoardReady {
    try { return (Invoke-RestMethod -Uri "$url/identity" -TimeoutSec 2) -eq 'CodexQuotaLocal-v1' }
    catch { return $false }
}
try {
    if (-not (Test-QuotaBoardReady)) {
        $node = (Get-Command node.exe -ErrorAction Stop).Source
        if ((& $node -p "typeof require('node:zlib').zstdDecompressSync") -ne 'function') { throw 'Install Node.js 24 LTS first.' }
        $proc = Start-Process -FilePath $node -ArgumentList 'server.cjs' -WorkingDirectory $PSScriptRoot -WindowStyle Hidden -PassThru
        for ($i=0;$i -lt 15;$i++) {
            Start-Sleep -Milliseconds 250
            if (Test-QuotaBoardReady) { break }
            if ($proc.HasExited) { throw 'Cannot start the dashboard. Check TCP port 47821.' }
        }
        if (-not (Test-QuotaBoardReady)) { throw 'The local service did not respond.' }
    }
    Start-Process -FilePath "$url/"
} catch {
    Write-Host $_.Exception.Message
    Read-Host 'Press Enter to close'
}