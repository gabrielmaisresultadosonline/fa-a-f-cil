# MotionMRO tray: keeps the local services alive until the user picks "Encerrar" on the clock icon.
param([Parameter(Mandatory)][string]$Tools, [Parameter(Mandatory)][string]$State, [Parameter(Mandatory)][string]$App)
$ErrorActionPreference = 'Stop'
trap { try { Add-Content -LiteralPath (Join-Path $State 'logs\tray.log') -Value "$(Get-Date -Format s) ERRO: $($_.Exception.Message)" } catch {}; break }
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$created = $false
$mutex = New-Object Threading.Mutex($true, 'Local\MotionMRO-Tray', [ref]$created)
if (-not $created) { exit 0 }  # one icon per user; ABRIR only opens the browser then

$node = Join-Path $Tools 'node.exe'
$supervisor = Join-Path $App 'deploy\windows\native\supervisor.mjs'
$pgCtl = Join-Path $Tools 'pgsql\bin\pg_ctl.exe'
$pgData = Join-Path $State 'pgdata'
$trayLog = Join-Path $State 'logs\tray.log'
$appIcon = Join-Path $App 'deploy\windows\assets\motionmro.ico'
$updateIcon = Join-Path $App 'deploy\windows\assets\atualizar.ico'
function Get-IconPath([string]$Path) { if (Test-Path -LiteralPath $Path) { "$Path,0" } else { (Join-Path $Tools 'node.exe') + ',0' } }
New-Item -ItemType Directory -Force -Path (Split-Path $trayLog) | Out-Null
function Write-TrayLog([string]$Text) { Add-Content -LiteralPath $trayLog -Value "$(Get-Date -Format s) $Text" -ErrorAction SilentlyContinue }
try { Set-Content -LiteralPath (Join-Path $State 'logs\tray.version') -Value ((Get-Content -LiteralPath (Join-Path $App 'deploy\windows\VERSION') -Raw).Trim()) } catch {}
Write-TrayLog "Ícone do relógio iniciando (PID $PID, usuário $env:USERNAME)."
# Heartbeat read by supervisor.mjs: a supervisor started by an old task hands the server to this icon and exits.
$alive = Join-Path $State 'logs\tray.alive'
function Update-Alive { try { Set-Content -LiteralPath $alive -Value (Get-Date -Format o) -ErrorAction Stop } catch {} }
Update-Alive
$trayStarted = (Get-Process -Id $PID).StartTime
# An old ATUALIZAR does not stop this icon: leave for any installer that started after us, so we never relaunch
# services in the middle of its update (the installer starts us again when it finishes).
function Test-NewerInstaller {
  [bool](Get-CimInstance Win32_Process -Filter "Name='powershell.exe' OR Name='pwsh.exe'" -ErrorAction SilentlyContinue | Where-Object {
    ([string]$_.CommandLine) -like '*install.ps1*' -and $_.CreationDate -gt $trayStarted })
}
# Windows 11 hides new clock icons behind the ^ arrow; promote ours so the customer sees it next to the clock.
function Set-IconPromoted {
  try {
    $entries = @(Get-ChildItem 'HKCU:\Control Panel\NotifyIconSettings' -ErrorAction Stop | ForEach-Object { [pscustomobject]@{ Path = $_.PSPath; P = (Get-ItemProperty -LiteralPath $_.PSPath) } })
    $ours = @($entries | Where-Object { ([string]$_.P.InitialTooltip) -like 'MotionMRO*' })
    if (-not $ours.Count) { $ours = @($entries | Where-Object { ([string]$_.P.ExecutablePath) -like '*\WindowsPowerShell\v1.0\powershell.exe' -and -not $_.P.InitialTooltip }) }
    foreach ($e in $ours) { if ($e.P.IsPromoted -ne 1) { Set-ItemProperty -LiteralPath $e.Path -Name IsPromoted -Value 1 -Type DWord; Write-TrayLog 'Ícone fixado ao lado do relógio (fora da setinha ^).' } }
  } catch {}
}
# Old installers never created these shortcuts, or pointed them at a stale download folder.
function Repair-Shortcuts {
  try {
    $desk = [Environment]::GetFolderPath('Desktop'); $sh = New-Object -ComObject WScript.Shell
    # Once per version, recreate the files: Explorer keeps showing the cached old picture of an edited shortcut.
    $ver = try { (Get-Content -LiteralPath (Join-Path $App 'deploy\windows\VERSION') -Raw).Trim() } catch { 'dev' }
    $marker = Join-Path $State 'logs\shortcut-icons.version'
    $fresh = -not (Test-Path -LiteralPath $marker) -or (Get-Content -LiteralPath $marker -Raw -ErrorAction SilentlyContinue).Trim() -ne $ver
    if ($fresh) { foreach ($n in 'MotionMRO.lnk', 'Atualizar MotionMRO.lnk') { Remove-Item -LiteralPath (Join-Path $desk $n) -Force -ErrorAction SilentlyContinue } }
    $abrir = Join-Path $App 'deploy\windows\ABRIR.cmd'
    $l = $sh.CreateShortcut((Join-Path $desk 'MotionMRO.lnk'))
    if ($l.TargetPath -ne $abrir -or $l.IconLocation -ne (Get-IconPath $appIcon)) {
      $l.TargetPath = $abrir; $l.WorkingDirectory = Join-Path $App 'deploy\windows'; $l.WindowStyle = 1
      $l.IconLocation = Get-IconPath $appIcon; $l.Description = 'Abrir MotionMRO (inicia o servidor local se estiver parado)'; $l.Save()
      Write-TrayLog 'Atalho MotionMRO da área de trabalho criado/corrigido.'
    }
    $ps = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
    $upArgs = '-NoProfile -NoExit -ExecutionPolicy Bypass -File "' + (Join-Path $App 'deploy\windows\install.ps1') + '" -Update'
    $u = $sh.CreateShortcut((Join-Path $desk 'Atualizar MotionMRO.lnk'))
    if ($u.TargetPath -ne $ps -or $u.Arguments -ne $upArgs -or $u.IconLocation -ne (Get-IconPath $updateIcon)) {
      $u.TargetPath = $ps; $u.Arguments = $upArgs; $u.WorkingDirectory = Join-Path $App 'deploy\windows'; $u.WindowStyle = 1
      $u.IconLocation = Get-IconPath $updateIcon; $u.Description = 'Atualizar MotionMRO com o atualizador mais novo'; $u.Save()
      Write-TrayLog 'Atalho "Atualizar MotionMRO" (atualizador sempre novo) criado/corrigido.'
    }
    if ($fresh) {
      $ie4 = Join-Path $env:SystemRoot 'System32\ie4uinit.exe'
      if (Test-Path -LiteralPath $ie4) { Start-Process -FilePath $ie4 -ArgumentList '-show' -WindowStyle Hidden -ErrorAction SilentlyContinue }
      Set-Content -LiteralPath $marker -Value $ver -ErrorAction SilentlyContinue
      Write-TrayLog "Atalhos recriados com ícones próprios ($ver) e cache de ícones do Windows atualizado."
    }
  } catch { Write-TrayLog "Atalhos: $($_.Exception.Message)" }
}

# Only node.exe from MotionMRO's own tools folder is ever counted or stopped.
function Get-OwnNode {
  $prefix = [IO.Path]::GetFullPath($Tools).TrimEnd('\') + '\'
  @(Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction SilentlyContinue | Where-Object {
    $_.ExecutablePath -and ([string]$_.ExecutablePath).StartsWith($prefix, [StringComparison]::OrdinalIgnoreCase)
  })
}
function Test-SupervisorRunning { [bool](Get-OwnNode | Where-Object { ([string]$_.CommandLine) -like '*supervisor.mjs*' }) }
function Start-Services {
  if (Test-SupervisorRunning) { return }
  Write-TrayLog 'Iniciando servidor local.'
  $env:MRO_TOOLS_DIR = $Tools; $env:MRO_STATE_DIR = $State
  # CREATE_NO_WINDOW: Windows Terminal ignores -WindowStyle Hidden and would open a closable tab owning the server.
  $psi = New-Object Diagnostics.ProcessStartInfo
  $psi.FileName = $node; $psi.Arguments = '"' + $supervisor + '"'; $psi.WorkingDirectory = $App
  $psi.UseShellExecute = $false; $psi.CreateNoWindow = $true
  $psi.EnvironmentVariables['MRO_TOOLS_DIR'] = $Tools; $psi.EnvironmentVariables['MRO_STATE_DIR'] = $State
  $psi.EnvironmentVariables['MRO_TRAY'] = '1'  # supervisor.mjs hands off to this icon unless it was started here
  $proc = [Diagnostics.Process]::Start($psi)
  Write-TrayLog "Servidor local iniciado sem janela (supervisor PID $($proc.Id))."
}
function Stop-Services([string]$Why = 'a pedido do usuário') {
  Write-TrayLog "Encerrando servidor local $Why."
  $all = Get-OwnNode
  # Supervisor first, otherwise it relaunches the services it just lost.
  foreach ($p in ($all | Where-Object { ([string]$_.CommandLine) -like '*supervisor.mjs*' })) { Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue }
  foreach ($p in (Get-OwnNode)) { Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue }
  if ((Test-Path -LiteralPath $pgCtl) -and (Test-Path -LiteralPath (Join-Path $pgData 'PG_VERSION'))) {
    & $pgCtl stop -w -t 60 -D $pgData -m fast *> $null
  }
}

# Memory saver: bridge.mjs records the last real use (clicks, typing, creation, saving, rendering) in
# logs\activity.json. After one hour without it, everything closes (services, PostgreSQL and this icon);
# the desktop shortcut MotionMRO starts it all again.
$idleMinutes = 60
$activityFile = Join-Path $State 'logs\activity.json'
$idleMarker = Join-Path $State 'logs\idle-stopped.txt'
Remove-Item -LiteralPath $idleMarker -Force -ErrorAction SilentlyContinue
$script:activeSince = Get-Date
function Get-LastActivity {
  $last = $script:activeSince
  try {
    $raw = Get-Content -LiteralPath $activityFile -Raw -ErrorAction Stop
    if ($raw -match '"last"\s*:\s*"([^"]+)"') {
      $t = [datetime]::Parse($Matches[1], [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]::RoundtripKind).ToLocalTime()
      if ($t -gt $last -and $t -le (Get-Date).AddMinutes(5)) { $last = $t }
    }
  } catch {}
  return $last
}
function Exit-Tray([string]$Why) {
  $timer.Stop()
  $icon.Text = 'MotionMRO - encerrando'
  try { Stop-Services $Why } catch { Write-TrayLog $_.Exception.Message }
  Remove-Item -LiteralPath $alive -Force -ErrorAction SilentlyContinue
  $icon.Visible = $false
  [Windows.Forms.Application]::Exit()
}

$icon = New-Object Windows.Forms.NotifyIcon
$icon.Icon = if (Test-Path -LiteralPath $appIcon) { New-Object Drawing.Icon($appIcon, 16, 16) } else { [Drawing.Icon]::ExtractAssociatedIcon($node) }
$icon.Text = 'MotionMRO - ativo'
$menu = New-Object Windows.Forms.ContextMenuStrip
$open = $menu.Items.Add('Abrir MotionMRO')
$open.Font = New-Object Drawing.Font($open.Font, [Drawing.FontStyle]::Bold)
$live = $menu.Items.Add('Ver registros ao vivo')
$logs = $menu.Items.Add('Abrir pasta de registros')
[void]$menu.Items.Add('-')
$quit = $menu.Items.Add('Encerrar MotionMRO')
$icon.ContextMenuStrip = $menu
$icon.Visible = $true
Write-TrayLog 'Ícone visível perto do relógio (no Windows 11 pode ficar na setinha ^).'
$openSite = { Start-Process 'http://localhost:8085' }
$open.add_Click($openSite)
$icon.add_DoubleClick($openSite)
$live.add_Click({
  # Separate console: closing it never touches the server owned by this icon.
  $a = '-NoProfile -ExecutionPolicy Bypass -NoExit -File "' + (Join-Path $App 'deploy\windows\logs-live.ps1') + '" -State "' + $State + '"'
  Start-Process (Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe') -ArgumentList $a
})
$logs.add_Click({ Start-Process explorer.exe (Join-Path $State 'logs') })
$timer = New-Object Windows.Forms.Timer
$timer.Interval = 15000
$timer.add_Tick({
  try {
    if (Test-NewerInstaller) {
      Write-TrayLog 'Atualização/instalação em andamento: o ícone sai para não religar serviços no meio dela.'
      $timer.Stop(); Remove-Item -LiteralPath $alive -Force -ErrorAction SilentlyContinue
      $icon.Visible = $false; [Windows.Forms.Application]::Exit(); return
    }
    Update-Alive
    $idle = [int]((Get-Date) - (Get-LastActivity)).TotalMinutes
    if ($idle -ge $idleMinutes) {
      Write-TrayLog "Sem uso há $idle minutos (limite $idleMinutes): encerrando tudo para liberar memória. O atalho MotionMRO da área de trabalho inicia de novo."
      try { Set-Content -LiteralPath $idleMarker -Value (Get-Date -Format o) -ErrorAction Stop } catch {}
      Exit-Tray 'por inatividade'; return
    }
    if (-not $script:promoted) { Set-IconPromoted; $script:promoted = $true }
    if (-not (Test-SupervisorRunning)) { Write-TrayLog 'Servidor local parou; ligando de novo.' }; Start-Services
  } catch { Write-TrayLog $_.Exception.Message }
})
$quit.add_Click({ Exit-Tray 'a pedido do usuário' })

try { Start-Services } catch { Write-TrayLog $_.Exception.Message }
Repair-Shortcuts
# Admin notices in the screen corner (own gadget, not Windows notifications).
try { . (Join-Path $App 'deploy\windows\notice-gadget.ps1') } catch { Write-TrayLog "Avisos indisponíveis: $($_.Exception.Message)" }
$script:promoted = $false
$first = New-Object Windows.Forms.Timer
$first.Interval = 4000
$first.add_Tick({ $first.Stop(); Set-IconPromoted; $script:promoted = $true })
$first.Start()
$icon.ShowBalloonTip(4000, 'MotionMRO', 'MotionMRO está ativo. Clique com o botão direito neste ícone para abrir ou encerrar. Após 1 hora sem uso ele encerra sozinho.', [Windows.Forms.ToolTipIcon]::Info)
$timer.Start()
[Windows.Forms.Application]::Run()
$icon.Dispose()
$mutex.ReleaseMutex()
