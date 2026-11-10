$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot)
$major = [int](node -p "process.versions.node.split('.')[0]")
if ($major -lt 24) { throw 'Instale Node.js 24 ou superior.' }
$null = Get-Command ffmpeg, ffprobe
$filters = ffmpeg -hide_banner -filters 2>$null | Out-String
if ($filters -notmatch '\bass\s+V->V' -or $filters -notmatch '\bloudnorm\s+A->A') {
    throw 'Instale um FFmpeg com libass e loudnorm.'
}
if (Test-Path -LiteralPath '.env') {
    foreach ($line in Get-Content -LiteralPath '.env' -Encoding UTF8) {
        if ($line -match '^\s*(MEDIAOPS_PORT|MEDIAOPS_OLLAMA_MODEL)\s*=\s*([^#]*?)\s*$') {
            [Environment]::SetEnvironmentVariable($Matches[1], $Matches[2], 'Process')
        }
    }
}
node mediaops/server.mjs
exit $LASTEXITCODE
