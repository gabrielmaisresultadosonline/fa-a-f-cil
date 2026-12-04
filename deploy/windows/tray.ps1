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
New-Item -ItemType Directory -Force -Path (Split-Path $trayLog) | Out-Null
function Write-TrayLog([string]$Text) { Add-Content -LiteralPath $trayLog -Value "$(Get-Date -Format s) $Text" -ErrorAction SilentlyContinue }
Write-TrayLog "Ícone do relógio iniciando (PID $PID, usuário $env:USERNAME)."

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
  $proc = [Diagnostics.Process]::Start($psi)
  Write-TrayLog "Servidor local iniciado sem janela (supervisor PID $($proc.Id))."
}
function Stop-Services {
  Write-TrayLog 'Encerrando servidor local a pedido do usuário.'
  $all = Get-OwnNode
  # Supervisor first, otherwise it relaunches the services it just lost.
  foreach ($p in ($all | Where-Object { ([string]$_.CommandLine) -like '*supervisor.mjs*' })) { Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue }
  foreach ($p in (Get-OwnNode)) { Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue }
  if ((Test-Path -LiteralPath $pgCtl) -and (Test-Path -LiteralPath (Join-Path $pgData 'PG_VERSION'))) {
    & $pgCtl stop -w -t 60 -D $pgData -m fast *> $null
  }
}

$icon = New-Object Windows.Forms.NotifyIcon
$icon.Icon = [Drawing.Icon]::ExtractAssociatedIcon($node)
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
$timer.add_Tick({ try { if (-not (Test-SupervisorRunning)) { Write-TrayLog 'Servidor local parou; ligando de novo.' }; Start-Services } catch { Write-TrayLog $_.Exception.Message } })
$quit.add_Click({
  $timer.Stop()
  $icon.Text = 'MotionMRO - encerrando'
  try { Stop-Services } catch { Write-TrayLog $_.Exception.Message }
  $icon.Visible = $false
  [Windows.Forms.Application]::Exit()
})

try { Start-Services } catch { Write-TrayLog $_.Exception.Message }
$icon.ShowBalloonTip(4000, 'MotionMRO', 'MotionMRO está ativo. Clique com o botão direito neste ícone para abrir ou encerrar.', [Windows.Forms.ToolTipIcon]::Info)
$timer.Start()
[Windows.Forms.Application]::Run()
$icon.Dispose()
$mutex.ReleaseMutex()
