[CmdletBinding()]
param([switch]$SkipOllama, [string]$SourceFolder)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$env:PYTHONUTF8 = '1'
foreach ($tool in 'node.exe','npm.cmd') {
    if (!(Get-Command $tool -ErrorAction SilentlyContinue)) { throw "Install Node.js 22.12+ or 24 LTS before setup. Missing $tool" }
}
if (!(Test-Path .venv\Scripts\python.exe)) {
    if (Get-Command py.exe -ErrorAction SilentlyContinue) { py.exe -3.12 -m venv .venv }
    else { python.exe -m venv .venv }
    if ($LASTEXITCODE -ne 0) { throw 'Install Python 3.12 x64 and repeat setup.' }
}
.\.venv\Scripts\python.exe -m pip install --disable-pip-version-check -r requirements.txt
if ($LASTEXITCODE -ne 0) { throw 'Could not install Python dependencies.' }
Push-Location frontend
try {
    npm.cmd ci --no-fund --no-audit
    if ($LASTEXITCODE -ne 0) { throw 'npm ci failed.' }
    npm.cmd run build
    if ($LASTEXITCODE -ne 0) { throw 'Frontend build failed.' }
} finally { Pop-Location }
if ($SourceFolder) {
    .\.venv\Scripts\python.exe -m backend.prepare --source $SourceFolder
} else {
    .\.venv\Scripts\python.exe -m backend.prepare
}
if ($LASTEXITCODE -ne 0) { throw 'Data preparation failed. See DATASET.md for offline import instructions.' }
if (!$SkipOllama) {
    . .\local-model.ps1
    Connect-FinQueryModel -Install
}
Write-Host 'FinQuery is ready. Double-click start.bat.'
