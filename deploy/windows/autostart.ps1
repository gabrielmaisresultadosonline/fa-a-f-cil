# MotionMRO autostart: one scheduled task -> wscript tray-launch.vbs -> tray.ps1 (clock icon) -> supervisor.mjs.
# install.ps1 dot-sources this file from the freshly copied app folder, so an update always registers the
# NEW autostart even while an older install.ps1 is the one running; ABRIR repairs a task left by old versions.
param([switch]$RegisterOnly, [string]$RegTools, [string]$RegState, [string]$RegApp, [string]$RegSid)
$script:MroTaskName = 'MotionMRO - Iniciar'

function Write-MroStep([string]$State, [string]$Text, [string]$Color = 'Gray') {
  $line = "$(Get-Date -Format 'HH:mm:ss') $Text"
  Write-Host $line -ForegroundColor $Color
  if ($State) {
    $dir = Join-Path $State 'logs'
    try { New-Item -ItemType Directory -Force -Path $dir | Out-Null; Add-Content -LiteralPath (Join-Path $dir 'abrir.log') -Value "$(Get-Date -Format s) $Text" } catch {}
  }
}
function Get-MroPaths {
  $base = Join-Path $env:LOCALAPPDATA 'MotionMRO'
  [pscustomobject]@{ Tools = (Join-Path $base 'tools'); App = (Join-Path $base 'source'); State = (Join-Path $env:USERPROFILE '.local\share\motionmro') }
}
# wscript refuses LF-only or UTF-8 VBS files, so the launcher is always rewritten as ASCII with CRLF.
function Repair-MroLauncher([string]$App) {
  $vbs = Join-Path $App 'deploy\windows\tray-launch.vbs'
  if (-not (Test-Path -LiteralPath $vbs)) { throw "Arquivo de início sem janela não encontrado: $vbs. Execute ATUALIZAR." }
  $text = [IO.File]::ReadAllText($vbs).TrimStart([char]0xFEFF) -replace "`r`n", "`n" -replace "`r", "`n"
  [IO.File]::WriteAllText($vbs, ($text -replace "`n", "`r`n"), [Text.Encoding]::ASCII)
  return $vbs
}
function Get-MroTaskArguments([string]$Tools, [string]$State, [string]$App) {
  $vbs = Join-Path $App 'deploy\windows\tray-launch.vbs'
  $tray = Join-Path $App 'deploy\windows\tray.ps1'
  '//B //Nologo "' + $vbs + '" "' + $tray + '" "' + $Tools + '" "' + $State + '" "' + $App + '"'
}
function Test-MroAutostartCurrent([string]$Tools, [string]$State, [string]$App) {
  $task = Get-ScheduledTask -TaskName $script:MroTaskName -ErrorAction SilentlyContinue
  if (-not $task) { return 'ausente' }
  $a = @($task.Actions)[0]
  if (([string]$a.Execute) -notlike '*\wscript.exe' -or ([string]$a.Arguments) -ne (Get-MroTaskArguments $Tools $State $App)) { return 'antiga' }
  return 'ok'
}
function Register-MroAutostart([string]$Tools, [string]$State, [string]$App, [string]$UserSid) {
  [void](Repair-MroLauncher $App)
  $action = New-ScheduledTaskAction -Execute (Join-Path $env:SystemRoot 'System32\wscript.exe') -Argument (Get-MroTaskArguments $Tools $State $App)
  $trigger = New-ScheduledTaskTrigger -AtLogOn -User $UserSid
  $principal = New-ScheduledTaskPrincipal -UserId $UserSid -LogonType Interactive -RunLevel Limited
  $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew
  Register-ScheduledTask -TaskName $script:MroTaskName -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force -ErrorAction Stop | Out-Null
}
function Get-MroTray { @(Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" -ErrorAction SilentlyContinue | Where-Object { ([string]$_.CommandLine) -like '*deploy\windows\tray.ps1*' }) }
function Get-MroNode([string]$Tools) {
  $prefix = [IO.Path]::GetFullPath($Tools).TrimEnd('\') + '\'
  @(Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction SilentlyContinue | Where-Object { $_.ExecutablePath -and ([string]$_.ExecutablePath).StartsWith($prefix, [StringComparison]::OrdinalIgnoreCase) })
}
# Old versions ran supervisor.mjs inside a PowerShell window: closing it killed the server and there was no icon.
function Stop-MroWindowedServer([string]$Tools, [string]$State) {
  $windows = @(Get-CimInstance Win32_Process -Filter "Name='powershell.exe' OR Name='pwsh.exe' OR Name='cmd.exe'" -ErrorAction SilentlyContinue | Where-Object { ([string]$_.CommandLine) -like '*supervisor.mjs*' })
  $nodes = Get-MroNode $Tools
  if (-not $windows.Count -and -not $nodes.Count) { return }
  Write-MroStep $State "Servidor antigo encontrado rodando dentro de uma janela ($($windows.Count) janela(s), $($nodes.Count) processo(s) Node). Trocando pelo modo do ícone do relógio..." 'Yellow'
  foreach ($w in $windows) { Stop-Process -Id $w.ProcessId -Force -ErrorAction SilentlyContinue }
  foreach ($p in ($nodes | Where-Object { ([string]$_.CommandLine) -like '*supervisor.mjs*' })) { Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue }
  foreach ($p in (Get-MroNode $Tools)) { Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue }
  Start-Sleep -Seconds 2
  Write-MroStep $State 'Servidor antigo encerrado (projetos e banco preservados).'
}
# Tray must come from Task Scheduler, never from this console, so closing any window cannot stop it.
function Start-MroTray([string]$Tools, [string]$State, [string]$App, [switch]$UseTask, [switch]$DirectFallback) {
  if ((Get-MroTray).Count) { Write-MroStep $State "Ícone do relógio já está ativo (PID $((Get-MroTray | ForEach-Object ProcessId) -join ', '))." 'Green'; return $true }
  $viaTask = $false
  if ($UseTask) { try { Start-ScheduledTask -TaskName $script:MroTaskName -ErrorAction Stop; $viaTask = $true; Write-MroStep $State 'Tarefa do Windows iniciada; aguardando o ícone do relógio...' }
  catch { Write-MroStep $State "Não foi possível iniciar a tarefa do Windows: $($_.Exception.Message)" 'Yellow' } }
  if (-not $viaTask -and $DirectFallback) {
    $vbs = Repair-MroLauncher $App
    Write-MroStep $State 'Iniciando o ícone do relógio diretamente (sem janela)...' 'Yellow'
    Start-Process -FilePath (Join-Path $env:SystemRoot 'System32\wscript.exe') -ArgumentList (Get-MroTaskArguments $Tools $State $App)
  }
  for ($i = 1; $i -le 30; $i++) {
    $t = Get-MroTray
    if ($t.Count) { Write-MroStep $State "Ícone do relógio ativo (PID $(($t | ForEach-Object ProcessId) -join ', ')). Se não aparecer, clique na setinha ^ ao lado do relógio." 'Green'; return $true }
    Start-Sleep -Seconds 1
  }
  Write-MroStep $State 'O ícone do relógio não iniciou em 30 segundos. Últimas linhas do tray.log:' 'Red'
  Show-MroLogTail $State 'tray.log' 20
  return $false
}
function Show-MroLogTail([string]$State, [string]$Name, [int]$Lines = 15) {
  $f = Join-Path $State "logs\$Name"
  if (-not (Test-Path -LiteralPath $f)) { Write-Host "--- $Name ainda não existe ---"; return }
  Write-Host "--- Últimas linhas de $Name ---" -ForegroundColor Yellow
  Get-Content -LiteralPath $f -Tail $Lines -ErrorAction SilentlyContinue | ForEach-Object { Write-Host $_ }
}
function Wait-MroServer([string]$Tools, [string]$State, [int]$Tries = 90) {
  for ($i = 1; $i -le $Tries; $i++) {
    $sup = @(Get-MroNode $Tools | Where-Object { ([string]$_.CommandLine) -like '*supervisor.mjs*' }).Count
    $svc = (Get-MroNode $Tools).Count
    try {
      $h = (Invoke-WebRequest 'http://localhost:8085/desktop/health' -UseBasicParsing -TimeoutSec 5).Content | ConvertFrom-Json
      if ($h.local -eq 'ok') { Write-MroStep $State "Servidor local pronto: dados=$($h.local) gateway=$($h.gateway) banco=$($h.banco) site=$($h.dominio)." 'Green'; return $true }
      Write-MroStep $State "Tentativa $i/${Tries}: página respondeu, aguardando dados (gateway=$($h.gateway) banco=$($h.banco))."
    } catch { Write-MroStep $State "Tentativa $i/${Tries}: aguardando servidor (supervisor=$sup, processos Node=$svc)..." }
    Start-Sleep -Seconds 2
  }
  return $false
}
# Polls every log file and prints new lines with a [source] prefix; closing this window never stops MotionMRO.
function Watch-MroLogs([string]$State) {
  $files = [ordered]@{ tray = 'logs\tray.log'; abrir = 'logs\abrir.log'; supervisor = 'logs\supervisor.log'; bridge = 'logs\bridge.log'; gateway = 'logs\gateway.log'; app = 'logs\app.log'; render = 'logs\render.log'; postgres = 'postgres.log' }
  $colors = @{ tray = 'Cyan'; abrir = 'Cyan'; supervisor = 'Magenta'; bridge = 'Green'; gateway = 'DarkYellow'; app = 'White'; render = 'Yellow'; postgres = 'DarkGray' }
  $pos = @{}; $rest = @{}
  foreach ($k in $files.Keys) { $f = Join-Path $State $files[$k]; $pos[$k] = if (Test-Path -LiteralPath $f) { [Math]::Max(0, (Get-Item -LiteralPath $f).Length - 1500) } else { 0 }; $rest[$k] = '' }
  while ($true) {
    foreach ($k in $files.Keys) {
      $f = Join-Path $State $files[$k]
      if (-not (Test-Path -LiteralPath $f)) { continue }
      try {
        $s = New-Object IO.FileStream($f, [IO.FileMode]::Open, [IO.FileAccess]::Read, ([IO.FileShare]::ReadWrite -bor [IO.FileShare]::Delete))
        try {
          if ($s.Length -lt $pos[$k]) { $pos[$k] = 0 }
          if ($s.Length -gt $pos[$k]) {
            [void]$s.Seek($pos[$k], 'Begin'); $buf = New-Object byte[] ($s.Length - $pos[$k]); $n = $s.Read($buf, 0, $buf.Length); $pos[$k] += $n
            $text = $rest[$k] + [Text.Encoding]::UTF8.GetString($buf, 0, $n)
            $parts = $text -split "`r?`n"; $rest[$k] = $parts[-1]
            if ($parts.Count -gt 1) { foreach ($l in $parts[0..($parts.Count - 2)]) { if ($l.Trim()) { Write-Host "[$k] $l" -ForegroundColor $colors[$k] } } }
          }
        } finally { $s.Dispose() }
      } catch {}
    }
    Start-Sleep -Milliseconds 800
  }
}

if ($RegisterOnly) {
  try { Register-MroAutostart $RegTools $RegState $RegApp $RegSid; Write-Host 'Início automático corrigido.'; exit 0 }
  catch { Write-Host $_.Exception.Message -ForegroundColor Red; Start-Sleep -Seconds 8; exit 1 }
}
