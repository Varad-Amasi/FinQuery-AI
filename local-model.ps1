function Connect-FinQueryModel {
    param([switch]$Install)
    $installDir = Join-Path $env:LOCALAPPDATA 'Programs\Ollama'
    if (Test-Path (Join-Path $installDir 'ollama.exe')) {
        $env:Path = "$installDir;$env:Path"
    }
    if (!(Get-Command ollama.exe -ErrorAction SilentlyContinue) -and $Install) {
        if (!(Get-Command winget.exe -ErrorAction SilentlyContinue)) {
            throw 'Install Ollama from https://ollama.com/download/windows, then repeat setup.'
        }
        winget.exe install --id Ollama.Ollama --exact --scope user --source winget --silent --accept-package-agreements --accept-source-agreements
        $env:Path = "$installDir;$env:Path"
    }
    if (!(Get-Command ollama.exe -ErrorAction SilentlyContinue)) {
        throw 'Ollama is not installed. Run setup.ps1 to enable document explanations.'
    }
    $env:OLLAMA_HOST = '127.0.0.1:11434'
    $env:OLLAMA_NUM_PARALLEL = '1'
    $env:OLLAMA_NO_CLOUD = '1'
    try {
        $null = Invoke-RestMethod 'http://127.0.0.1:11434/api/tags' -TimeoutSec 2
    } catch {
        Start-Process -FilePath 'ollama.exe' -ArgumentList 'serve' -WindowStyle Hidden
        for ($attempt=1; $attempt -le 30; $attempt++) {
            Start-Sleep -Seconds 1
            try {
                $null = Invoke-RestMethod 'http://127.0.0.1:11434/api/tags' -TimeoutSec 2
                break
            } catch {
                if ($attempt -eq 30) { throw 'Ollama was unable to start on localhost.' }
            }
        }
    }
    if ($Install) {
        $model = .\.venv\Scripts\python.exe -c 'from backend.retrieval import MODEL; print(MODEL)'
        $tags = Invoke-RestMethod 'http://127.0.0.1:11434/api/tags'
        if ($model -notin $tags.models.name) {
            ollama.exe pull $model
            if ($LASTEXITCODE -ne 0) { throw 'Model download failed. Repeat setup after reconnecting.' }
        }
    }
}
