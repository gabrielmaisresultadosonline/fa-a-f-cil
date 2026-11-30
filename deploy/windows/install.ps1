param([switch]$Update)
# MotionMRO for Windows without virtualization: every service runs natively on this PC.
$ErrorActionPreference = 'Stop'
$admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $admin) {
  $a = '-NoProfile -ExecutionPolicy Bypass -File "' + $PSCommandPath + '"'
  if ($Update) { $a += ' -Update' }
  $p = Start-Process powershell.exe -ArgumentList $a -Verb RunAs -Wait -PassThru
  exit $p.ExitCode
}
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
function Get-Verified([string]$Url, [string]$File, [string]$Sha256, [string]$Label) {
  for ($try = 1; $try -le 3; $try++) {
    Invoke-WebRequest $Url -OutFile $File -UseBasicParsing
    if ((Get-FileHash $File -Algorithm SHA256).Hash.ToLower() -eq $Sha256.ToLower()) { return }
    Write-Host "Download de $Label incompleto (tentativa $try de 3). Baixando novamente..."
    Remove-Item $File -Force -ErrorAction SilentlyContinue
  }
  throw "Não foi possível baixar $Label com segurança. Confira a internet e execute novamente."
}
function Expand-Fresh([string]$Zip, [string]$Dest) {
  if (Test-Path $Dest) { Remove-Item $Dest -Recurse -Force }
  Expand-Archive $Zip $Dest -Force
  Remove-Item $Zip -Force
}
try {
  if (-not [Environment]::Is64BitOperatingSystem) { throw 'Use Windows 10 ou 11 de 64 bits.' }
  $homeDir = Join-Path $env:LOCALAPPDATA 'MotionMRO'
  $tools = Join-Path $homeDir 'tools'
  $state = Join-Path $env:USERPROFILE '.local\share\motionmro'
  New-Item -ItemType Directory -Force -Path $homeDir, $tools, $state | Out-Null
  if ((Get-PSDrive -Name $homeDir.Substring(0,1)).Free -lt 10GB) { throw 'São necessários pelo menos 10 GB livres para a instalação.' }

  # Stop a running copy so files can be replaced; data folders are never touched.
  Stop-ScheduledTask -TaskName 'MotionMRO - Iniciar' -ErrorAction SilentlyContinue
  $pidFile = Join-Path $state 'supervisor.pid'
  if (Test-Path $pidFile) { & taskkill.exe /PID (Get-Content $pidFile) /T /F 2>$null | Out-Null }
  if (Test-Path (Join-Path $tools 'pgsql\bin\pg_ctl.exe')) { & (Join-Path $tools 'pgsql\bin\pg_ctl.exe') stop -D (Join-Path $state 'pgdata') -m fast 2>$null | Out-Null }

  $source = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
  if ($Update) {
    Write-Host 'Baixando a versão atual do MotionMRO...'
    $zip = Join-Path $homeDir 'update.zip'
    Invoke-WebRequest 'https://github.com/gabrielmaisresultadosonline/fa-a-f-cil/archive/refs/heads/main.zip' -OutFile $zip -UseBasicParsing
    $next = Join-Path $homeDir 'update-source'
    if (Test-Path $next) { Remove-Item $next -Recurse -Force }
    Expand-Archive $zip $next -Force
    Remove-Item $zip -Force
    $source = (Get-ChildItem $next -Directory | Select-Object -First 1).FullName
  }
  $app = Join-Path $homeDir 'source'
  if ($source -ne $app) {
    New-Item -ItemType Directory -Force -Path $app | Out-Null
    Get-ChildItem $source -Force | Where-Object { $_.Name -notin @('.git','.env','node_modules','.output','dist') } | Copy-Item -Destination $app -Recurse -Force
  }

  Write-Host 'Preparando ferramentas (somente na primeira vez)...'
  $nodeDir = Join-Path $tools 'node-v22.16.0-win-x64'
  if (-not (Test-Path (Join-Path $nodeDir 'node.exe'))) {
    $sums = (Invoke-WebRequest 'https://nodejs.org/dist/v22.16.0/SHASUMS256.txt' -UseBasicParsing).Content
    $sha = (($sums -split "`n" | Where-Object { $_ -match 'node-v22.16.0-win-x64.zip$' } | Select-Object -First 1) -split '\s+')[0]
    $f = Join-Path $tools 'node.zip'; Get-Verified 'https://nodejs.org/dist/v22.16.0/node-v22.16.0-win-x64.zip' $f $sha 'Node'
    Expand-Archive $f $tools -Force; Remove-Item $f -Force
  }
  Copy-Item (Join-Path $nodeDir 'node.exe') (Join-Path $tools 'node.exe') -Force
  if (-not (Test-Path (Join-Path $tools 'bun.exe'))) {
    $f = Join-Path $tools 'bun.zip'; Get-Verified 'https://github.com/oven-sh/bun/releases/download/bun-v1.3.5/bun-windows-x64.zip' $f '922cffdd5143cd118c6ccec6a61dfcf5d69e0068b048ea00f0a0615016530082' 'Bun'
    $d = Join-Path $tools 'bun-tmp'; Expand-Fresh $f $d
    Copy-Item (Get-ChildItem $d -Recurse -Filter bun.exe | Select-Object -First 1).FullName (Join-Path $tools 'bun.exe') -Force
    Remove-Item $d -Recurse -Force
  }
  if (-not (Test-Path (Join-Path $tools 'pgsql\bin\postgres.exe'))) {
    Write-Host 'Baixando o banco de dados PostgreSQL (cerca de 300 MB)...'
    $f = Join-Path $tools 'pgsql.zip'; Get-Verified 'https://get.enterprisedb.com/postgresql/postgresql-17.2-1-windows-x64-binaries.zip' $f '115eb69fa92430f162bdda2eced073b60fed538715fb3a19ce0bb8c2d8738d01' 'PostgreSQL'
    $d = Join-Path $tools 'pg-tmp'; Expand-Fresh $f $d
    if (Test-Path (Join-Path $tools 'pgsql')) { Remove-Item (Join-Path $tools 'pgsql') -Recurse -Force }
    Move-Item (Join-Path $d 'pgsql') (Join-Path $tools 'pgsql')
    Remove-Item $d -Recurse -Force
    Remove-Item (Join-Path $tools 'pgsql\pgAdmin 4'), (Join-Path $tools 'pgsql\StackBuilder'), (Join-Path $tools 'pgsql\doc') -Recurse -Force -ErrorAction SilentlyContinue
  }
  if (-not (Test-Path (Join-Path $tools 'postgrest\postgrest.exe'))) {
    $f = Join-Path $tools 'postgrest.zip'; Get-Verified 'https://github.com/PostgREST/postgrest/releases/download/v16.6/postgrest-v16.6-windows-x86-64.zip' $f '77c9e51d7c177a8e1a1e7399f1c43ebecd4c0a895c231b58a3e524a87df115ea' 'PostgREST'
    Expand-Fresh $f (Join-Path $tools 'postgrest')
  }
  if (-not (Test-Path (Join-Path $tools 'ffmpeg\bin\ffmpeg.exe'))) {
    Write-Host 'Baixando FFmpeg...'
    $sha = ((Invoke-WebRequest 'https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip.sha256' -UseBasicParsing).Content.Trim() -split '\s+')[0]
    $f = Join-Path $tools 'ffmpeg.zip'; Get-Verified 'https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip' $f $sha 'FFmpeg'
    $d = Join-Path $tools 'ffmpeg-tmp'; Expand-Fresh $f $d
    if (Test-Path (Join-Path $tools 'ffmpeg')) { Remove-Item (Join-Path $tools 'ffmpeg') -Recurse -Force }
    Move-Item (Get-ChildItem $d -Directory | Select-Object -First 1).FullName (Join-Path $tools 'ffmpeg')
    Remove-Item $d -Recurse -Force
  }
  try {
    $release = Invoke-RestMethod 'https://api.github.com/repos/yt-dlp/yt-dlp/releases/latest'
    $checks = Invoke-RestMethod ($release.assets | Where-Object name -eq 'SHA2-256SUMS' | Select-Object -First 1).browser_download_url
    $hashLine = ($checks -split "`n" | Where-Object { $_ -match '\syt-dlp.exe$' } | Select-Object -First 1)
    Get-Verified ($release.assets | Where-Object name -eq 'yt-dlp.exe' | Select-Object -First 1).browser_download_url (Join-Path $tools 'yt-dlp.exe') ($hashLine -split '\s+')[0] 'yt-dlp'
  } catch { Write-Host 'YouTube local indisponível nesta instalação (opcional).' -ForegroundColor Yellow }

  $env:Path = "$tools;$nodeDir;$(Join-Path $tools 'ffmpeg\bin');$env:Path"
  $env:MRO_TOOLS_DIR = $tools
  $env:MRO_BUN = Join-Path $tools 'bun.exe'
  $env:PUPPETEER_CACHE_DIR = Join-Path $state 'puppeteer'
  Set-Location $app

  & (Join-Path $tools 'node.exe') deploy\windows\native\setup.mjs init
  if ($LASTEXITCODE -ne 0) { throw 'O banco local não ficou pronto. Leia a mensagem acima e execute novamente.' }
  & (Join-Path $tools 'node.exe') deploy\windows\native\setup.mjs build
  if ($LASTEXITCODE -ne 0) { throw 'O aplicativo não foi preparado. Leia a mensagem acima e execute novamente.' }

  Write-Host 'Preparando renderização de vídeo...'
  Push-Location (Join-Path $app 'render-server')
  & (Join-Path $nodeDir 'npm.cmd') ci --omit=dev --no-audit --no-fund
  if ($LASTEXITCODE -ne 0) { throw 'Não foi possível preparar a renderização.' }
  & (Join-Path $nodeDir 'npx.cmd') puppeteer browsers install chrome
  if ($LASTEXITCODE -ne 0) { throw 'Não foi possível baixar o navegador de renderização.' }
  & (Join-Path $nodeDir 'npx.cmd') --yes hyperframes@0.9.100 --help | Out-Null
  Pop-Location

  # Optional voice removal; the studio keeps working if it is not available.
  $sep = Join-Path $tools 'audio\bin\audio-separator.exe'
  if (-not (Test-Path $sep)) {
    try {
      Write-Host 'Instalando remoção de voz (opcional, pode demorar)...'
      $f = Join-Path $tools 'uv.zip'; Get-Verified 'https://github.com/astral-sh/uv/releases/download/0.8.13/uv-x86_64-pc-windows-msvc.zip' $f '60870fa18d438737088e533ed06617549e42531c522cc9a8fe4455d8e745dc29' 'uv'
      Expand-Archive $f (Join-Path $tools 'uv') -Force; Remove-Item $f -Force
      $env:UV_TOOL_DIR = Join-Path $tools 'audio\tools'; $env:UV_TOOL_BIN_DIR = Join-Path $tools 'audio\bin'; $env:UV_PYTHON_INSTALL_DIR = Join-Path $tools 'audio\python'
      & (Join-Path $tools 'uv\uv.exe') tool install --python 3.12 'audio-separator[cpu]'
      if ($LASTEXITCODE -ne 0) { throw 'uv' }
    } catch { Write-Host 'Remoção de voz não instalada; o restante funciona normalmente. Rode ATUALIZAR para tentar de novo.' -ForegroundColor Yellow }
  }

  $node = Join-Path $tools 'node.exe'
  $sup = Join-Path $app 'deploy\windows\native\supervisor.mjs'
  $cmd = "`$env:MRO_TOOLS_DIR='$tools'; Set-Location '$app'; & '$node' '$sup'"
  $action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument ('-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -Command "' + $cmd + '"')
  $user = [Security.Principal.WindowsIdentity]::GetCurrent().Name
  $trigger = New-ScheduledTaskTrigger -AtLogOn -User $user
  $principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
  $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero)
  Register-ScheduledTask -TaskName 'MotionMRO - Iniciar' -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null
  Start-ScheduledTask -TaskName 'MotionMRO - Iniciar'

  Write-Host 'Iniciando o MotionMRO...'
  $up = $false
  for ($i = 0; $i -lt 90 -and -not $up; $i++) {
    try { Invoke-WebRequest 'http://localhost:8085/' -UseBasicParsing -TimeoutSec 3 | Out-Null; $up = $true } catch { Start-Sleep -Seconds 2 }
  }
  if (-not $up) { throw "O MotionMRO não respondeu. Os registros estão em $state\logs." }
  Write-Host '============================================'
  Write-Host 'Tudo instalado, sem virtualização. Acesse http://localhost:8085'
  Write-Host 'Entre com o usuário e senha MotionMRO que recebeu.'
  Write-Host 'Configure seu token OpenAI na aba Admin local.'
  Write-Host 'O sistema inicia ao entrar no Windows. Atualize usando ATUALIZAR.'
  Write-Host '============================================'
  Start-Process 'http://localhost:8085'
} catch { Write-Host $_.Exception.Message -ForegroundColor Red; exit 1 }
