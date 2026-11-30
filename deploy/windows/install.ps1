param([switch]$Update)
$ErrorActionPreference = 'Stop'
$admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $admin) {
  $args = '-NoProfile -ExecutionPolicy Bypass -File "' + $PSCommandPath + '"'
  if ($Update) { $args += ' -Update' }
  $p = Start-Process powershell.exe -ArgumentList $args -Verb RunAs -Wait -PassThru
  exit $p.ExitCode
}
try {
  if (-not [Environment]::Is64BitOperatingSystem) { throw 'Use Windows 10 ou 11 de 64 bits.' }
  $homeDir = Join-Path $env:LOCALAPPDATA 'MotionMRO'
  New-Item -ItemType Directory -Force -Path $homeDir | Out-Null
  if ((Get-PSDrive -Name $homeDir.Substring(0,1)).Free -lt 20GB) { throw 'São necessários pelo menos 20 GB livres para a instalação completa.' }
  $source = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
  if ($Update) {
    Write-Host 'Baixando a versão atual do MotionMRO...'
    $zip = Join-Path $homeDir 'update.zip'
    Invoke-WebRequest 'https://github.com/gabrielmaisresultadosonline/fa-a-f-cil/archive/refs/heads/main.zip' -OutFile $zip -UseBasicParsing
    $next = Join-Path $homeDir 'update-source'
    if (Test-Path $next) { Remove-Item $next -Recurse -Force }
    Expand-Archive $zip $next -Force
    $source = (Get-ChildItem $next -Directory | Select-Object -First 1).FullName
  }
  $persistent = Join-Path $homeDir 'source'
  if ($source -ne $persistent) {
    New-Item -ItemType Directory -Force -Path $persistent | Out-Null
    Get-ChildItem $source -Force | Where-Object { $_.Name -notin @('.git','.env','node_modules','.output','dist') } | Copy-Item -Destination $persistent -Recurse -Force
  }
  $feature = Get-WindowsOptionalFeature -Online -FeatureName VirtualMachinePlatform
  if ($feature.State -ne 'Enabled') {
    Write-Host 'Ativando WSL2. O Windows pode exigir reinicialização...'
    & wsl.exe --install --no-distribution
    Write-Host 'Reinicie o Windows e execute INSTALAR novamente para continuar.'
    exit 3010
  }
  & wsl.exe --update
  if ($LASTEXITCODE -ne 0) { throw 'Não foi possível atualizar WSL. Confira a virtualização e execute novamente.' }
  $distros = (& wsl.exe --list --quiet) -replace "`0",''
  if ($distros -notcontains 'MotionMRO') {
    Write-Host 'Baixando o Ubuntu isolado para MotionMRO...'
    $base = 'https://cloud-images.ubuntu.com/wsl/releases/24.04/current/'
    $name = 'ubuntu-noble-wsl-amd64-24.04lts.rootfs.tar.gz'
    $rootfs = Join-Path $homeDir $name
    $ProgressPreference = 'SilentlyContinue'
    $sumsFile = Join-Path $homeDir 'ubuntu-SHA256SUMS'
    $ok = $false
    for ($try = 1; $try -le 3 -and -not $ok; $try++) {
      Invoke-WebRequest ($base + 'SHA256SUMS') -OutFile $sumsFile -UseBasicParsing
      $line = Get-Content $sumsFile | Where-Object { $_ -match [regex]::Escape($name) } | Select-Object -First 1
      $expected = if ($line) { ($line.Trim() -split '\s+')[0].ToLower() } else { '' }
      Invoke-WebRequest ($base + $name) -OutFile $rootfs -UseBasicParsing
      $actual = (Get-FileHash $rootfs -Algorithm SHA256).Hash.ToLower()
      if ($expected -and $actual -eq $expected) { $ok = $true } else { Write-Host "Download do Ubuntu incompleto (tentativa $try de 3). Baixando novamente..."; Remove-Item $rootfs -Force -ErrorAction SilentlyContinue }
    }
    Remove-Item $sumsFile -Force -ErrorAction SilentlyContinue
    if (-not $ok) { throw 'A verificação do Ubuntu falhou após 3 tentativas. Confira a internet e execute novamente.' }
    & wsl.exe --import MotionMRO (Join-Path $homeDir 'linux') $rootfs --version 2
    if ($LASTEXITCODE -ne 0) { throw 'Não foi possível instalar WSL2. Habilite virtualização no computador.' }
    Remove-Item $rootfs -Force
  }
  $linuxSource = (& wsl.exe -d MotionMRO -u root -- wslpath -u $persistent).Trim()
  $linuxTools = (& wsl.exe -d MotionMRO -u root -- wslpath -u $homeDir).Trim()
  $tools = Join-Path $homeDir 'tools'
  New-Item -ItemType Directory -Force -Path $tools | Out-Null
  Write-Host 'Instalando ferramenta local de áudio do YouTube...'
  $release = Invoke-RestMethod 'https://api.github.com/repos/yt-dlp/yt-dlp/releases/latest'
  Invoke-WebRequest ($release.assets | Where-Object name -eq 'yt-dlp.exe' | Select-Object -First 1).browser_download_url -OutFile (Join-Path $tools 'yt-dlp.exe') -UseBasicParsing
  $checks = Invoke-RestMethod ($release.assets | Where-Object name -eq 'SHA2-256SUMS' | Select-Object -First 1).browser_download_url
  $hashLine = ($checks -split "`n" | Where-Object { $_ -match '\syt-dlp.exe$' } | Select-Object -First 1)
  if (-not $hashLine -or (Get-FileHash (Join-Path $tools 'yt-dlp.exe')).Hash.ToLower() -ne ($hashLine -split '\s+')[0]) { throw 'Verificação da ferramenta de áudio falhou.' }
  $nodeZip = Join-Path $tools 'node.zip'
  Invoke-WebRequest 'https://nodejs.org/dist/v22.16.0/node-v22.16.0-win-x64.zip' -OutFile $nodeZip -UseBasicParsing
  $sumsNode = (Invoke-WebRequest 'https://nodejs.org/dist/v22.16.0/SHASUMS256.txt' -UseBasicParsing).Content
  $expectedNode = (($sumsNode -split "`n" | Where-Object { $_ -match 'node-v22.16.0-win-x64.zip$' } | Select-Object -First 1) -split '\s+')[0]
  if ((Get-FileHash $nodeZip).Hash.ToLower() -ne $expectedNode) { throw 'Verificação do Node falhou.' }
  Expand-Archive $nodeZip $tools -Force
  Copy-Item (Join-Path $tools 'node-v22.16.0-win-x64/node.exe') (Join-Path $tools 'node.exe') -Force
  & wsl.exe -d MotionMRO -u root -- bash "$linuxSource/deploy/windows/install-linux.sh" $linuxSource $linuxTools
  if ($LASTEXITCODE -ne 0) { throw 'Instalação incompleta. Leia a etapa acima e execute INSTALAR novamente.' }
  $action = New-ScheduledTaskAction -Execute 'wsl.exe' -Argument '-d MotionMRO -u root -- bash -lc "systemctl start docker motionmro-db motionmro-app motionmro-render motionmro-bridge; exec sleep infinity"'
  $trigger = New-ScheduledTaskTrigger -AtLogOn -User ([Security.Principal.WindowsIdentity]::GetCurrent().Name)
  $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero)
  Register-ScheduledTask -TaskName 'MotionMRO - Iniciar' -Action $action -Trigger $trigger -Settings $settings -RunLevel Highest -Force | Out-Null
  Start-ScheduledTask -TaskName 'MotionMRO - Iniciar'
  Write-Host '============================================'
  Write-Host 'Tudo instalado. Acesse http://localhost:8085'
  Write-Host 'Entre com o usuário e senha MotionMRO que recebeu.'
  Write-Host 'Configure seu token OpenAI na aba Admin local.'
  Write-Host 'O sistema inicia ao entrar no Windows. Atualize usando ATUALIZAR.'
  Write-Host '============================================'
  Start-Process 'http://localhost:8085'
} catch { Write-Host $_.Exception.Message -ForegroundColor Red; exit 1 }
