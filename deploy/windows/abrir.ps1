# ABRIR: shows every step in this console, makes sure the clock icon (not this window) owns the server, then streams logs.
$ErrorActionPreference = 'Continue'
. (Join-Path $PSScriptRoot 'autostart.ps1')
$p = Get-MroPaths
$Host.UI.RawUI.WindowTitle = 'MotionMRO - registros (pode fechar: o servidor continua ativo)'
Write-Host '============================================================'
Write-Host ' MotionMRO - iniciando com registros em tempo real'
Write-Host ' Fechar esta janela NAO encerra o MotionMRO.'
Write-Host ' Para encerrar: botao direito no icone perto do relogio > Encerrar MotionMRO.'
Write-Host '============================================================'
$version = Join-Path $p.App 'deploy\windows\VERSION'
Write-MroStep $p.State "Versão instalada: $(if (Test-Path $version) { (Get-Content $version -Raw).Trim() } else { 'desconhecida' })"
Write-MroStep $p.State "Programa: $($p.App)"
Write-MroStep $p.State "Dados: $($p.State)"
if (-not (Test-Path -LiteralPath (Join-Path $p.Tools 'node.exe'))) { Write-MroStep $p.State 'MotionMRO não está instalado neste usuário. Execute INSTALAR.' 'Red'; Read-Host 'Enter para sair'; exit 1 }

$sid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
$status = Test-MroAutostartCurrent $p.Tools $p.State $p.App
Write-MroStep $p.State "Início automático do Windows: $status"
if ($status -ne 'ok') {
  Write-MroStep $p.State 'Corrigindo o início automático para o modo do ícone do relógio (sem janela)...' 'Yellow'
  $fixed = $false
  try { Register-MroAutostart $p.Tools $p.State $p.App $sid; $fixed = $true } catch { Write-MroStep $p.State "Sem permissão para corrigir como usuário comum: $($_.Exception.Message)" 'Yellow' }
  if (-not $fixed) {
    Write-MroStep $p.State 'Autorize o pedido de administrador para corrigir o início automático (só uma vez).' 'Yellow'
    try {
      $a = '-NoProfile -ExecutionPolicy Bypass -File "' + (Join-Path $PSScriptRoot 'autostart.ps1') + '" -RegisterOnly -RegTools "' + $p.Tools + '" -RegState "' + $p.State + '" -RegApp "' + $p.App + '" -RegSid "' + $sid + '"'
      $proc = Start-Process (Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe') -ArgumentList $a -Verb RunAs -Wait -PassThru
      $fixed = $proc.ExitCode -eq 0
    } catch { Write-MroStep $p.State 'Autorização recusada.' 'Yellow' }
  }
  Write-MroStep $p.State $(if ($fixed) { 'Início automático corrigido.' } else { 'Início automático não corrigido; rode ATUALIZAR depois. Abrindo mesmo assim.' }) $(if ($fixed) { 'Green' } else { 'Yellow' })
}
# An icon left running from an older version keeps the old picture and old code: restart it with this version.
try {
  $want = (Get-Content -LiteralPath (Join-Path $p.App 'deploy\windows\VERSION') -Raw).Trim()
  $have = (Get-Content -LiteralPath (Join-Path $p.State 'logs\tray.version') -Raw -ErrorAction SilentlyContinue)
  if ((Get-MroTray).Count -and ([string]$have).Trim() -ne $want) {
    Write-MroStep $p.State "Ícone do relógio de uma versão antiga; reiniciando com a versão $want..." 'Yellow'
    foreach ($t in (Get-MroTray)) { Stop-Process -Id $t.ProcessId -Force -ErrorAction SilentlyContinue }
    Start-Sleep -Seconds 2
  }
} catch {}
$idleMarker = Join-Path $p.State 'logs\idle-stopped.txt'
if (-not (Get-MroTray).Count -and (Test-Path -LiteralPath $idleMarker)) {
  Write-MroStep $p.State 'O MotionMRO foi encerrado sozinho após 1 hora sem uso, para liberar memória. Iniciando tudo de novo (projetos e banco preservados)...' 'Yellow'
  Remove-Item -LiteralPath $idleMarker -Force -ErrorAction SilentlyContinue
}
if (-not (Get-MroTray).Count) { Stop-MroWindowedServer $p.Tools $p.State }
$useTask = (Test-MroAutostartCurrent $p.Tools $p.State $p.App) -eq 'ok'
$trayOk = Start-MroTray $p.Tools $p.State $p.App -UseTask:$useTask -DirectFallback
if (Wait-MroServer $p.Tools $p.State) {
  Write-MroStep $p.State 'Abrindo http://localhost:8085 no navegador.' 'Green'
  Start-Process 'http://localhost:8085'
} else {
  Write-MroStep $p.State 'O servidor local ainda não respondeu. Veja os registros abaixo.' 'Red'
  foreach ($n in 'tray.log', 'supervisor.log', 'gateway.log', 'bridge.log', 'app.log') { Show-MroLogTail $p.State $n 15 }
}
# Make the desktop shortcut open this console normally (older installers created it minimized).
try {
  $lnk = Join-Path ([Environment]::GetFolderPath('Desktop')) 'MotionMRO.lnk'
  if (Test-Path -LiteralPath $lnk) { $s = (New-Object -ComObject WScript.Shell).CreateShortcut($lnk); if ($s.WindowStyle -ne 1) { $s.WindowStyle = 1; $s.Save() } }
} catch {}
Write-Host ''
Write-Host '---------------- registros ao vivo (pode fechar esta janela) ----------------' -ForegroundColor Cyan
Watch-MroLogs $p.State
