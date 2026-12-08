param([switch]$Update, [string]$InstallUserSid)
# MotionMRO for Windows without virtualization: every service runs natively on this PC.
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'process.ps1')
if (-not $InstallUserSid) { $InstallUserSid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value }
if ($InstallUserSid -notmatch '^S-1-5-21-\d+-\d+-\d+-\d+$') { throw 'Conta Windows inválida para a instalação.' }
$admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $admin) {
  Write-Host 'Preparação do Windows: autorize o pedido administrativo para preparar apenas as pastas e serviços MotionMRO.'
  $a = '-NoProfile -ExecutionPolicy Bypass -File "' + $PSCommandPath + '" -InstallUserSid "' + $InstallUserSid + '"'
  if ($Update) { $a += ' -Update' }
  try { $p = Start-InstallerProcess (Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe') $a -Elevated }
  catch { Write-Host 'A autorização administrativa foi recusada ou bloqueada pela política do computador. Nenhuma proteção foi desativada; execute novamente com autorização.' -ForegroundColor Red; exit 1 }
  try { $p.WaitForExit(); $result = $p.ExitCode }
  finally { $p.Dispose() }
  exit $result
}
$ProgressPreference = 'Continue'
. (Join-Path $PSScriptRoot 'progress.ps1')
. (Join-Path $PSScriptRoot 'lifecycle.ps1')
. (Join-Path $PSScriptRoot 'prepare.ps1')
. (Join-Path $PSScriptRoot 'steps.ps1')
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
function Get-Verified([string]$Url, [string]$File, [string]$Sha256, [string]$Label) {
  Assert-OfficialDownload $Url $Sha256
  # A file kept from an earlier run with the exact official hash is not downloaded again.
  if ((Test-Path -LiteralPath $File -PathType Leaf) -and (Get-FileHash -LiteralPath $File -Algorithm SHA256).Hash.ToLower() -eq $Sha256.ToLower()) {
    $script:TrustedDownloads[$File] = $Sha256
    if ([IO.Path]::GetExtension($File) -eq '.exe') { Register-TrustedFile $File; Save-TrustCatalog }
    Write-Host "$Label — já baixado e verificado, pulando."; return
  }
  for ($try = 1; $try -le 3; $try++) {
    try {
      Write-Host "$Label — tentativa $try de 3"
      Receive-Download $Url $File $Label
      Write-Host "$Label — verificando integridade do arquivo..."
      if ((Get-FileHash $File -Algorithm SHA256).Hash.ToLower() -eq $Sha256.ToLower()) {
        $script:TrustedDownloads[$File] = $Sha256
        if ([IO.Path]::GetExtension($File) -eq '.exe') { Register-TrustedFile $File; Save-TrustCatalog }
        Write-Host "$Label — verificado."; return
      }
    } catch { Write-Host $_.Exception.Message -ForegroundColor Yellow }
    Write-Host "Download de $Label incompleto (tentativa $try de 3). Baixando novamente..."
    Remove-Item $File -Force -ErrorAction SilentlyContinue
  }
  throw "Não foi possível baixar $Label com segurança. Confira a internet e execute novamente."
}
function Expand-Fresh([string]$Zip, [string]$Dest) {
  if (Test-Path $Dest) { Remove-Item $Dest -Recurse -Force }
  Expand-WithProgress $Zip $Dest
  Remove-Item $Zip -Force
}
try {
  # UAC may use a different administrator account: keep the original customer's paths/task.
  $profile = [Environment]::ExpandEnvironmentVariables((Get-ItemProperty -LiteralPath "HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\ProfileList\$InstallUserSid").ProfileImagePath)
  $localData = Join-Path $profile 'AppData\Local'
  if ($InstallUserSid -eq [Security.Principal.WindowsIdentity]::GetCurrent().User.Value) { $localData = $env:LOCALAPPDATA }
  $homeDir = Join-Path $localData 'MotionMRO'
  $tools = Join-Path $homeDir 'tools'
  $state = Join-Path $profile '.local\share\motionmro'
  $env:MRO_STATE_DIR = $state
  Initialize-WindowsPreparation $homeDir $state $InstallUserSid
  # ATUALIZAR reuses every finished step; INSTALAR redoes them all.
  Initialize-InstallSteps (Join-Path $homeDir 'steps') (-not $Update)
  $env:MRO_STEP_DIR = Join-Path $homeDir 'steps'
  $env:MRO_FORCE_STEPS = $(if ($Update) { '' } else { '1' })

  # Stop a running copy so files can be replaced; data folders are never touched.
  # Never launch an old unverified pg_ctl merely to stop an existing database.
  $pgStopRoot = $null
  $pgControl = Join-Path $tools 'pgsql\bin\pg_ctl.exe'
  if ((Test-Path -LiteralPath (Join-Path $state 'pgdata\PG_VERSION')) -and -not (Test-TrustedDirectory (Join-Path $tools 'pgsql\bin'))) {
    Set-InstallStage 'Verificando PostgreSQL oficial para preservar e parar o banco existente'
    $f = Join-Path $tools 'pgsql-stop.zip'
    Get-Verified 'https://get.enterprisedb.com/postgresql/postgresql-17.2-1-windows-x64-binaries.zip' $f '115eb69fa92430f162bdda2eced073b60fed538715fb3a19ce0bb8c2d8738d01' 'PostgreSQL seguro para atualização'
    $pgStopRoot = Join-Path $tools 'pg-stop-verified'
    Expand-Fresh $f $pgStopRoot
    $pgControl = Join-Path $pgStopRoot 'pgsql\bin\pg_ctl.exe'
  }
  Stop-ScheduledTask -TaskName 'MotionMRO - Iniciar' -ErrorAction SilentlyContinue
  # The clock-area icon relaunches the services every 15 s, so it must stop before them.
  Stop-MotionMROLaunchers $tools
  Stop-ExistingPostgres $pgControl (Join-Path $state 'pgdata')
  Assert-MotionMROPortsFree @(8085, 4410, 54321, 54332, 54333, 54380, 54340)

  $source = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
  if ($Update) {
    Set-InstallStage 'Baixando a versão atual do MotionMRO'
    $zip = Join-Path $homeDir 'update.zip'
    # Pin the commit first so the downloaded code and its version always match.
    $commitFile = Join-Path $homeDir 'update-commit.json'
    Receive-Download 'https://api.github.com/repos/gabrielmaisresultadosonline/fa-a-f-cil/commits/main' $commitFile 'Consulta da versão do MotionMRO'
    $commit = Get-Content $commitFile -Raw | ConvertFrom-Json
    Remove-Item $commitFile -Force
    $sha = [string]$commit.sha
    if ($sha -notmatch '^[0-9a-f]{40}$') { throw 'Não foi possível identificar a versão nova do MotionMRO.' }
    $appVersion = ([datetime]$commit.commit.committer.date).ToUniversalTime().ToString('yyyy.MM.dd.HHmm') + '-' + $sha.Substring(0,7)
    Receive-Download "https://github.com/gabrielmaisresultadosonline/fa-a-f-cil/archive/$sha.zip" $zip 'MotionMRO'
    $next = Join-Path $homeDir 'update-source'
    if (Test-Path $next) { Remove-Item $next -Recurse -Force }
    Expand-WithProgress $zip $next
    Remove-Item $zip -Force
    $source = (Get-ChildItem $next -Directory | Select-Object -First 1).FullName
    [IO.File]::WriteAllText((Join-Path $source 'deploy\windows\VERSION'), $appVersion + "`n", (New-Object Text.UTF8Encoding $false))
    Write-Host "Versão instalada: $appVersion"
  }
  Set-InstallStage 'Copiando arquivos do aplicativo (dados existentes preservados)'
  $app = Join-Path $homeDir 'source'
  if ($source -ne $app) {
    New-Item -ItemType Directory -Force -Path $app | Out-Null
    Copy-SourceWithProgress $source $app
  }

  Set-InstallStage 'Preparando Node (já instalado será reutilizado)'
  $nodeDir = Join-Path $tools 'node-v22.16.0-win-x64'
  if (-not (Test-TrustedDirectory $nodeDir)) {
    $sumFile = Join-Path $tools 'node-checksums.txt'
    Receive-Download 'https://nodejs.org/dist/v22.16.0/SHASUMS256.txt' $sumFile 'Verificação do Node'
    $sums = Get-Content $sumFile -Raw
    $sha = (($sums -split "`n" | Where-Object { $_ -match 'node-v22.16.0-win-x64.zip$' } | Select-Object -First 1) -split '\s+')[0]
    $f = Join-Path $tools 'node.zip'; Get-Verified 'https://nodejs.org/dist/v22.16.0/node-v22.16.0-win-x64.zip' $f $sha 'Node'
    Expand-WithProgress $f $tools; Remove-Item $f -Force
  }
  Stop-MotionMROLaunchers $tools
  Update-MotionMROTool (Join-Path $nodeDir 'node.exe') (Join-Path $tools 'node.exe') $tools
  Set-InstallStage 'Preparando Bun'
  if (-not (Test-TrustedExecutable (Join-Path $tools 'bun.exe'))) {
    $f = Join-Path $tools 'bun.zip'; Get-Verified 'https://github.com/oven-sh/bun/releases/download/bun-v1.3.5/bun-windows-x64.zip' $f '922cffdd5143cd118c6ccec6a61dfcf5d69e0068b048ea00f0a0615016530082' 'Bun'
    $d = Join-Path $tools 'bun-tmp'; Expand-Fresh $f $d
    Copy-TrustedExecutable (Get-ChildItem $d -Recurse -Filter bun.exe | Select-Object -First 1).FullName (Join-Path $tools 'bun.exe')
    Remove-Item $d -Recurse -Force
  }
  Set-InstallStage 'Preparando PostgreSQL (cerca de 300 MB na primeira instalação)'
  if ($pgStopRoot -or -not (Test-TrustedDirectory (Join-Path $tools 'pgsql\bin'))) {
    Write-Host 'Baixando o banco de dados PostgreSQL (cerca de 300 MB)...'
    if ($pgStopRoot) { $d = $pgStopRoot }
    else {
      $f = Join-Path $tools 'pgsql.zip'; Get-Verified 'https://get.enterprisedb.com/postgresql/postgresql-17.2-1-windows-x64-binaries.zip' $f '115eb69fa92430f162bdda2eced073b60fed538715fb3a19ce0bb8c2d8738d01' 'PostgreSQL'
      $d = Join-Path $tools 'pg-tmp'; Expand-Fresh $f $d
    }
    if (Test-Path (Join-Path $tools 'pgsql')) { Remove-Item (Join-Path $tools 'pgsql') -Recurse -Force }
    Move-TrustedDirectory (Join-Path $d 'pgsql') (Join-Path $tools 'pgsql')
    Remove-Item $d -Recurse -Force
    Remove-Item (Join-Path $tools 'pgsql\pgAdmin 4'), (Join-Path $tools 'pgsql\StackBuilder'), (Join-Path $tools 'pgsql\doc') -Recurse -Force -ErrorAction SilentlyContinue
  }
  # The REST API now runs inside node.exe (native/rest.mjs). postgrest.exe was unsigned and Smart App
  # Control blocked it on some PCs; remove a copy left by older versions so it can never be started.
  $oldRest = Join-Path $tools 'postgrest'
  if (Test-Path -LiteralPath $oldRest) { Remove-Item -LiteralPath $oldRest -Recurse -Force -ErrorAction SilentlyContinue }
  Set-InstallStage 'Preparando FFmpeg'
  if (-not (Test-TrustedDirectory (Join-Path $tools 'ffmpeg\bin'))) {
    Write-Host 'Baixando FFmpeg...'
    $sumFile = Join-Path $tools 'ffmpeg-checksum.txt'
    Receive-Download 'https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip.sha256' $sumFile 'Verificação do FFmpeg'
    $sha = ((Get-Content $sumFile -Raw).Trim() -split '\s+')[0]
    $f = Join-Path $tools 'ffmpeg.zip'; Get-Verified 'https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip' $f $sha 'FFmpeg'
    $d = Join-Path $tools 'ffmpeg-tmp'; Expand-Fresh $f $d
    if (Test-Path (Join-Path $tools 'ffmpeg')) { Remove-Item (Join-Path $tools 'ffmpeg') -Recurse -Force }
    Move-TrustedDirectory (Get-ChildItem $d -Directory | Select-Object -First 1).FullName (Join-Path $tools 'ffmpeg')
    Remove-Item $d -Recurse -Force
  }
  Set-InstallStage 'Preparando YouTube local (opcional)'
  try {
    $releaseFile = Join-Path $tools 'youtube-release.json'
    Receive-Download 'https://api.github.com/repos/yt-dlp/yt-dlp/releases/latest' $releaseFile 'Consulta da versão yt-dlp'
    $release = Get-Content $releaseFile -Raw | ConvertFrom-Json
    $sumFile = Join-Path $tools 'youtube-checksums.txt'
    Receive-Download ($release.assets | Where-Object name -eq 'SHA2-256SUMS' | Select-Object -First 1).browser_download_url $sumFile 'Verificação do yt-dlp'
    $checks = Get-Content $sumFile -Raw
    $hashLine = ($checks -split "`n" | Where-Object { $_ -match '\syt-dlp.exe$' } | Select-Object -First 1)
    Get-Verified ($release.assets | Where-Object name -eq 'yt-dlp.exe' | Select-Object -First 1).browser_download_url (Join-Path $tools 'yt-dlp.exe') ($hashLine -split '\s+')[0] 'yt-dlp'
  } catch { Write-Host 'YouTube local indisponível nesta instalação (opcional).' -ForegroundColor Yellow }

  $env:Path = "$tools;$nodeDir;$(Join-Path $tools 'ffmpeg\bin');$env:Path"
  $env:MRO_TOOLS_DIR = $tools
  Assert-InstalledTools $tools
  Set-LocalCommunication (Join-Path $tools 'node.exe')
  $env:MRO_BUN = Join-Path $tools 'bun.exe'
  $env:PUPPETEER_CACHE_DIR = Join-Path $state 'puppeteer'
  Set-Location $app

  Set-InstallStage 'Configurando banco local e aplicando atualizações'
  Invoke-InstallCommand (Join-Path $tools 'node.exe') 'deploy\windows\native\setup.mjs init' 'Configuração do banco'
  Set-InstallStage 'Instalando dependências e preparando aplicativo'
  Invoke-InstallCommand (Join-Path $tools 'node.exe') 'deploy\windows\native\setup.mjs build' 'Preparação do aplicativo'

  Set-InstallStage 'Instalando dependências da renderização de vídeo'
  Push-Location (Join-Path $app 'render-server')
  $renderKey = Get-StepKey @((Join-Path $app 'render-server\package-lock.json'), (Join-Path $app 'render-server\package.json')) 'node-v22.16.0'
  if ((Test-StepDone 'render-deps' $renderKey) -and (Test-Path -LiteralPath (Join-Path $app 'render-server\node_modules\puppeteer'))) { Write-StepSkipped 'Dependências da renderização' }
  else { Invoke-InstallCommand (Join-Path $nodeDir 'npm.cmd') 'ci --omit=dev --no-audit --no-fund' 'Dependências da renderização'; Set-StepDone 'render-deps' $renderKey }
  Set-InstallStage 'Baixando navegador para renderizar vídeos'
  if ((Test-StepDone 'render-chrome' $renderKey) -and (Get-ChildItem -LiteralPath (Join-Path $state 'puppeteer\chrome') -Directory -ErrorAction SilentlyContinue)) { Write-StepSkipped 'Navegador de renderização' }
  else { Invoke-InstallCommand (Join-Path $nodeDir 'npx.cmd') 'puppeteer browsers install chrome' 'Navegador de renderização'; Set-StepDone 'render-chrome' $renderKey }
  Set-InstallStage 'Preparando HyperFrames'
  if (Test-StepDone 'hyperframes' '0.9.100') { Write-StepSkipped 'HyperFrames' }
  else { Invoke-InstallCommand (Join-Path $nodeDir 'npx.cmd') '--yes hyperframes@0.9.100 --help' 'HyperFrames'; Set-StepDone 'hyperframes' '0.9.100' }
  Pop-Location

  # Bootstrap Python tooling independently of UVR, including upgrades with an existing separator.
  try {
    if (-not (Test-TrustedExecutable (Join-Path $tools 'uv\uv.exe'))) {
      $f = Join-Path $tools 'uv.zip'; Get-Verified 'https://github.com/astral-sh/uv/releases/download/0.8.13/uv-x86_64-pc-windows-msvc.zip' $f '60870fa18d438737088e533ed06617549e42531c522cc9a8fe4455d8e745dc29' 'uv'
      Expand-WithProgress $f (Join-Path $tools 'uv'); Remove-Item $f -Force
    }
  } catch {
    Write-PreparationLog 'Python opcional indisponível; RNNoise/FFmpeg continuam disponíveis. Confira a etapa uv acima.'
  }
  $env:PYTHONUTF8 = '1'; $env:PYTHONIOENCODING = 'utf-8'
  # Optional voice removal; the studio keeps working if it is not available.
  Set-InstallStage 'Preparando remoção de voz (opcional)'
  $sep = Join-Path $tools 'audio\bin\audio-separator.exe'
  $sepOk = $false
  if ((Test-StepDone 'voice-removal' 'audio-separator-cpu') -and (Test-Path $sep) -and (Test-TrustedExecutable $sep)) { $sepOk = $true; Write-StepSkipped 'Remoção de voz' }
  elseif ((Test-Path $sep) -and (Test-TrustedExecutable $sep)) {
    $env:PYTHONUTF8 = '1'; $env:PYTHONIOENCODING = 'utf-8'
    $savedPref = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
    try { & $sep --version *> $null; $sepOk = ($LASTEXITCODE -eq 0) } catch { $sepOk = $false }
    $ErrorActionPreference = $savedPref
    if (-not $sepOk) { Write-Host 'Remoção de voz instalada com defeito; reinstalando...' -ForegroundColor Yellow; Remove-Item (Join-Path $tools 'audio') -Recurse -Force -ErrorAction SilentlyContinue }
  }
  if (-not $sepOk -and (Test-StepDone 'voice-removal-tried' 'audio-separator-cpu')) { Write-Host 'A remoção de voz UVR não funcionou neste computador em uma tentativa anterior; o modo simples do FFmpeg continua disponível. Execute INSTALAR para tentar de novo.' -ForegroundColor DarkGray }
  elseif (-not $sepOk) {
    Set-StepDone 'voice-removal-tried' 'audio-separator-cpu'
    try {
      Write-Host 'Instalando remoção de voz (opcional, pode demorar)...'
      $f = Join-Path $tools 'uv.zip'; Get-Verified 'https://github.com/astral-sh/uv/releases/download/0.8.13/uv-x86_64-pc-windows-msvc.zip' $f '60870fa18d438737088e533ed06617549e42531c522cc9a8fe4455d8e745dc29' 'uv'
      Expand-WithProgress $f (Join-Path $tools 'uv'); Remove-Item $f -Force
      $env:UV_TOOL_DIR = Join-Path $tools 'audio\tools'; $env:UV_TOOL_BIN_DIR = Join-Path $tools 'audio\bin'; $env:UV_PYTHON_INSTALL_DIR = Join-Path $tools 'audio\python'
      Invoke-InstallCommand (Join-Path $tools 'uv\uv.exe') 'tool install --force --python 3.12 audio-separator[cpu]' 'Python e remoção de voz'
      Register-TrustedFile $sep; Save-TrustCatalog; $sepOk = $true
    } catch { Write-Host 'UVR não instalado; a remoção de voz usará o modo simples do FFmpeg. Execute INSTALAR para tentar de novo.' -ForegroundColor Yellow }
  }

  if ($sepOk) { Set-StepDone 'voice-removal' 'audio-separator-cpu' }

  # Optional DeepFilterNet noise removal (local CPU); FFmpeg denoise is used when it is missing.
  Set-InstallStage 'Preparando remoção de ruído DeepFilterNet (opcional)'
  $df = Join-Path $tools 'audio\bin\deepFilter.exe'
  $dfOk = $false
  $dfSpec = 'tool install --force --python 3.11 deepfilternet==0.5.6 --with torch==2.0.1 --with torchaudio==2.0.2 --with "numpy<2" --with "setuptools<81" --with soundfile==0.12.1'
  $dfKey = Get-StepKey @() $dfSpec
  # ATUALIZAR never repeats this long download: neither when it already works nor when this PC already refused it.
  $dfTried = Test-StepDone 'deepfilter-tried' $dfKey
  if ((Test-StepDone 'deepfilter' $dfKey) -and (Test-Path $df) -and (Test-TrustedExecutable $df)) { $dfOk = $true; Write-StepSkipped 'DeepFilterNet' }
  elseif ((Test-Path $df) -and (Test-TrustedExecutable $df)) {
    $savedPref = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
    try { & $df --help *> $null; $dfOk = ($LASTEXITCODE -eq 0) } catch { $dfOk = $false }
    $ErrorActionPreference = $savedPref
  }
  $dfInstalledNow = $false
  if (-not $dfOk -and $dfTried) { Write-Host 'DeepFilterNet não funcionou neste computador em uma tentativa anterior; o modo Econômico (RNNoise) continua disponível. Execute INSTALAR para tentar de novo.' -ForegroundColor DarkGray }
  elseif (-not $dfOk -and (Test-TrustedExecutable (Join-Path $tools 'uv\uv.exe'))) {
    Set-StepDone 'deepfilter-tried' $dfKey
    try {
      Write-Host 'Instalando DeepFilterNet (opcional, pode demorar)...'
      $env:UV_TOOL_DIR = Join-Path $tools 'audio\tools'; $env:UV_TOOL_BIN_DIR = Join-Path $tools 'audio\bin'; $env:UV_PYTHON_INSTALL_DIR = Join-Path $tools 'audio\python'
      # deepfilternet 0.5.x breaks with torchaudio >= 2.1, so pin the last compatible torch pair (Python 3.11 wheels).
      Invoke-InstallCommand (Join-Path $tools 'uv\uv.exe') $dfSpec 'DeepFilterNet'
      Register-TrustedFile $df; Save-TrustCatalog; $dfInstalledNow = $true
    } catch { Write-Host 'DeepFilterNet não instalado; a remoção de ruído usará o modo Econômico. Execute INSTALAR para tentar de novo.' -ForegroundColor Yellow }
  }

  # RNNoise model (Economy mode of MRO Audio Studio IA); FFmpeg's arnndn filter runs it on the CPU.
  Set-InstallStage 'Preparando remoção de ruído RNNoise (modo econômico)'
  New-Item -ItemType Directory -Force -Path (Join-Path $tools 'audio\rnnoise') | Out-Null
  Get-Verified 'https://raw.githubusercontent.com/GregorR/rnnoise-models/master/somnolent-hogwash-2018-09-01/sh.rnnn' (Join-Path $tools 'audio\rnnoise\sh.rnnn') '70bb6685eb0c2a1d18e2918dca3fbfbd39317010b1802eb1b6ea73a92f3fdec0' 'Modelo RNNoise'
  # Verify real inference, not just --help. A successful installer must leave at least RNNoise working.
  $ffmpegExe = Join-Path $tools 'ffmpeg\bin\ffmpeg.exe'
  $rnKey = Get-StepKey @((Join-Path $tools 'audio\rnnoise\sh.rnnn'), $ffmpegExe) 'rnnoise'
  $rnDone = Test-StepDone 'rnnoise-verified' $rnKey
  $dfVerified = (Test-StepDone 'deepfilter' $dfKey) -and -not $dfInstalledNow
  $dfUsable = (Test-Path $df) -and (Test-TrustedExecutable $df) -and ($dfOk -or $dfInstalledNow)
  Push-Location (Join-Path $tools 'audio\rnnoise')
  try {
    if ($rnDone -and ($dfVerified -or -not $dfUsable -or ($dfTried -and -not $dfInstalledNow))) { Write-StepSkipped 'Verificação da remoção de ruído' }
    else {
      Invoke-InstallCommand $ffmpegExe '-y -f lavfi -i "sine=frequency=440:duration=1:sample_rate=48000" -ac 1 teste.wav' 'Áudio de teste'
      if (-not $rnDone) { Invoke-InstallCommand $ffmpegExe '-y -i teste.wav -af arnndn=m=sh.rnnn:mix=0.4 teste-limpo.wav' 'Verificação RNNoise'; Set-StepDone 'rnnoise-verified' $rnKey }
      if ($dfUsable -and -not $dfVerified -and ($dfInstalledNow -or -not $dfTried)) {
        try { Invoke-InstallCommand $df 'teste.wav -o teste-df -m DeepFilterNet3 --atten-lim 10' 'Verificação DeepFilterNet3 e download do modelo'; Set-StepDone 'deepfilter' $dfKey }
        catch { Set-StepDone 'deepfilter-tried' $dfKey; Write-Host 'DeepFilterNet3 não passou no teste de áudio. RNNoise verificado será usado; confira a etapa acima para o motivo.' -ForegroundColor Yellow }
      }
    }
  } finally {
    Remove-Item teste.wav, teste-limpo.wav -Force -ErrorAction SilentlyContinue
    Remove-Item teste-df -Recurse -Force -ErrorAction SilentlyContinue
    Pop-Location
  }

  Set-InstallStage 'Configurando início automático no Windows (ícone perto do relógio)'
  # Always use the autostart logic from the freshly copied version, even when an older install.ps1 is running.
  . (Join-Path $app 'deploy\windows\autostart.ps1')
  Write-Host 'Encerrando qualquer servidor antigo que rodava dentro de uma janela...'
  Stop-MroWindowedServer $tools $state
  Write-Host 'Registrando a tarefa "MotionMRO - Iniciar" (wscript -> ícone do relógio -> servidor sem janela)...'
  Register-MroAutostart $tools $state $app $InstallUserSid
  Write-Host "Início automático: $(Test-MroAutostartCurrent $tools $state $app)"
  if (-not (Start-MroTray $tools $state $app -UseTask)) { Write-Host 'O ícone do relógio não confirmou o início; o atalho MotionMRO tentará de novo e mostrará os registros.' -ForegroundColor Yellow }
  try {
    $desktop = if ($env:USERPROFILE -eq $profile) { [Environment]::GetFolderPath('Desktop') } else { Join-Path $profile 'Desktop' }
    # Recreate the files (not just edit them): Explorer keeps the old cached picture for an edited shortcut.
    foreach ($n in 'MotionMRO.lnk', 'Atualizar MotionMRO.lnk') { Remove-Item -LiteralPath (Join-Path $desktop $n) -Force -ErrorAction SilentlyContinue }
    $sh = New-Object -ComObject WScript.Shell
    $up = $sh.CreateShortcut((Join-Path $desktop 'Atualizar MotionMRO.lnk'))
    $up.TargetPath = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
    $up.Arguments = '-NoProfile -NoExit -ExecutionPolicy Bypass -File "' + (Join-Path $app 'deploy\windows\install.ps1') + '" -Update'
    $up.WorkingDirectory = Join-Path $app 'deploy\windows'; $up.WindowStyle = 1
    $upIco = Join-Path $app 'deploy\windows\assets\atualizar.ico'
    $up.IconLocation = if (Test-Path -LiteralPath $upIco) { "$upIco,0" } else { (Join-Path $tools 'node.exe') + ',0' }
    $up.Description = 'Atualizar MotionMRO com o atualizador mais novo'; $up.Save()
    $link = $sh.CreateShortcut((Join-Path $desktop 'MotionMRO.lnk'))
    $link.TargetPath = Join-Path $app 'deploy\windows\ABRIR.cmd'
    $link.WorkingDirectory = Join-Path $app 'deploy\windows'
    $link.WindowStyle = 1
    $ico = Join-Path $app 'deploy\windows\assets\motionmro.ico'
    $link.IconLocation = if (Test-Path -LiteralPath $ico) { "$ico,0" } else { (Join-Path $tools 'node.exe') + ',0' }
    $link.Description = 'Abrir MotionMRO (inicia o servidor local se estiver parado)'
    $link.Save()
    Write-Host 'Atalhos MotionMRO e Atualizar MotionMRO recriados com os ícones próprios.'
    # Ask Windows to refresh its icon cache so the new pictures show without restarting.
    $ie4 = Join-Path $env:SystemRoot 'System32\ie4uinit.exe'
    if (Test-Path -LiteralPath $ie4) { Start-Process -FilePath $ie4 -ArgumentList '-show' -WindowStyle Hidden -ErrorAction SilentlyContinue }
  } catch { Write-Host 'Não foi possível criar o atalho na área de trabalho; use ABRIR na pasta do MotionMRO.' -ForegroundColor Yellow }

  Set-InstallStage 'Iniciando e verificando MotionMRO'
  $up = $false
  for ($i = 0; $i -lt 90 -and -not $up; $i++) {
    Write-Host "Verificando localhost — tentativa $($i + 1) de 90..."
    try { Invoke-WebRequest 'http://localhost:8085/' -UseBasicParsing -TimeoutSec 3 | Out-Null; $up = $true } catch { Start-Sleep -Seconds 2 }
  }
  if (-not $up) { foreach ($n in 'tray.log', 'supervisor.log', 'app.log', 'bridge.log') { Show-MroLogTail $state $n 15 }; throw "O MotionMRO não respondeu. Os registros estão em $state\logs." }
  # Login is validated online by motionmro.com.br, but the local data service must be up to open the studio.
  $health = $null
  for ($i = 0; $i -lt 45; $i++) {
    try { $health = (Invoke-WebRequest 'http://localhost:8085/desktop/health' -UseBasicParsing -TimeoutSec 15).Content | ConvertFrom-Json } catch { $health = $null }
    if ($health -and $health.local -eq 'ok') { break }
    Write-Host "Aguardando o serviço local de dados — tentativa $($i + 1) de 45..."
    Start-Sleep -Seconds 2
  }
  if (-not $health -or $health.local -ne 'ok') {
    if ($health) { Write-Host "Diagnóstico: gateway=$($health.gateway) | banco=$($health.banco)" -ForegroundColor Yellow }
    Show-MotionMROLogs $state
    throw "O serviço local de dados não iniciou. Os registros estão em $state\logs (gateway.log e postgres.log)."
  }
  if ($health.dominio -ne 'ok') { Write-Host 'Aviso: sem conexão com https://motionmro.com.br agora. O login precisa de internet para validar sua conta.' -ForegroundColor Yellow }
  # The studio must be this installation's production build, never a developer server left open on the PC.
  $page = (Invoke-WebRequest 'http://127.0.0.1:54380/auth' -UseBasicParsing -TimeoutSec 15).Content
  if ($page -match '@vite/client|react-refresh') { throw 'Outro programa de desenvolvimento respondeu no lugar do MotionMRO. Feche janelas de terminal com "bun run dev" ou "npm run dev" e execute ATUALIZAR.' }
  Write-Host '============================================'
  Write-Host 'Tudo instalado, sem virtualização. Acesse http://localhost:8085'
  Write-Host 'Entre com o usuário e senha MotionMRO que recebeu.'
  Write-Host 'Configure seu token OpenAI na aba Admin local.'
  Write-Host 'O MotionMRO fica ativo no ícone perto do relógio. Clique com o botão direito nele para abrir ou encerrar.'
  Write-Host 'Para abrir de novo, use o atalho MotionMRO na área de trabalho. Atualize pelo atalho Atualizar MotionMRO.'
  Write-Host 'Após 1 hora sem uso o MotionMRO encerra sozinho para liberar memória; o atalho MotionMRO inicia de novo.'
  Write-Host '============================================'
  Start-Process 'http://localhost:8085'
} catch {
  Write-Host "Instalação interrompida na etapa $script:StageNumber — $script:CurrentStage" -ForegroundColor Red
  Write-Host $_.Exception.Message -ForegroundColor Red
  Write-PreparationLog "Falha na etapa $script:CurrentStage; tipo $($_.Exception.GetType().Name); código $($_.Exception.HResult)."
  Write-WindowsSecurityDiagnostics
  if ($script:PreparationLog) { Write-Host "Relatório de preparação: $script:PreparationLog" }
  Write-Host 'Execute INSTALAR ou ATUALIZAR novamente; as ferramentas já instaladas serão reutilizadas.'
  exit 1
}
