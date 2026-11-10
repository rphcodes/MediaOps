param([Parameter(Mandatory)][string]$Plan)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null = [Windows.Media.SpeechSynthesis.SpeechSynthesizer, Windows.Media.SpeechSynthesis, ContentType=WindowsRuntime]
$null = [Windows.Media.SpeechSynthesis.SpeechSynthesisStream, Windows.Media.SpeechSynthesis, ContentType=WindowsRuntime]
$asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() |
    Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation' + [char]96 + '1' } |
    Select-Object -First 1
$convert = $asTask.MakeGenericMethod([Windows.Media.SpeechSynthesis.SpeechSynthesisStream])
$planData = Get-Content -LiteralPath $Plan -Raw -Encoding UTF8 | ConvertFrom-Json
$synth = [Windows.Media.SpeechSynthesis.SpeechSynthesizer]::new()
try {
    $voices = [Windows.Media.SpeechSynthesis.SpeechSynthesizer]::AllVoices | Where-Object Language -eq 'pt-BR'
    $voice = $voices | Where-Object DisplayName -Like "*$($planData.voice)*" | Select-Object -First 1
    if (-not $voice) { throw 'Voz pt-BR solicitada indisponivel nas configuracoes do Windows.' }
    $synth.Voice = $voice
    $synth.Options.SpeakingRate = [double]$planData.rate
    foreach ($scene in $planData.scenes) {
        $operation = $synth.SynthesizeTextToStreamAsync([string]$scene.text)
        $task = $convert.Invoke($null, @($operation))
        $task.GetAwaiter().GetResult()
        $stream = [System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($task.Result)
        try {
            $file = [IO.File]::Create((Join-Path (Split-Path $Plan) $scene.wav))
            try { $stream.CopyTo($file) } finally { $file.Dispose() }
        } finally { $stream.Dispose() }
    }
} finally { $synth.Dispose() }
