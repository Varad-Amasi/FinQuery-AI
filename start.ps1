[CmdletBinding()]
param([switch]$NoBrowser, [switch]$SkipOllama, [int]$Port=8000)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$env:PYTHONUTF8 = '1'
if (!(Test-Path .venv\Scripts\python.exe) -or !(Test-Path frontend\dist\index.html)) {
    .\setup.ps1 -SkipOllama:$SkipOllama
}
$url="http://127.0.0.1:$Port"
try { $health=Invoke-RestMethod "$url/api/health" -TimeoutSec 2 } catch { $health=$null }
if ($health.status -eq 'ok' -and $health.max_mb) {
    if (!$NoBrowser) { Start-Process $url }
    Write-Host "FinQuery is running at $url"
    return
}
if (!$SkipOllama) {
    . .\local-model.ps1
    try { Connect-FinQueryModel } catch { Write-Warning $_ }
}
if (!$NoBrowser) {
    .\.venv\Scripts\python.exe -c 'from backend.launch import open_when_ready; import sys; open_when_ready(sys.argv[1])' $url
}
.\.venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port $Port
if ($LASTEXITCODE -ne 0) { throw 'FinQuery stopped unexpectedly. Check whether the port is already in use.' }
