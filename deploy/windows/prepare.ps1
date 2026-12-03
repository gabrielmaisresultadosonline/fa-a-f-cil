# Preparation never disables security or changes machine-wide execution policy.
$script:TrustedDownloads = @{}
$script:TrustCatalog = @{}
$script:PreparationLog = $null
function Write-PreparationLog([string]$Message) {
  Write-Host $Message
  if ($script:PreparationLog) { Add-Content -LiteralPath $script:PreparationLog -Value ("$(Get-Date -Format o) $Message") -Encoding UTF8 }
}
function Assert-WindowsRequirements([version]$Version, [bool]$X64, [version]$PowerShellVersion) {
  if (-not $X64) { throw 'MotionMRO precisa de Windows x64; Windows de 32 bits e ARM não são compatíveis com este instalador.' }
  if ($Version -lt [version]'10.0') { throw 'Windows 8/8.1 identificado: Node 22, Bun e o navegador de renderização atuais exigem Windows 10/11 x64. Atualize o Windows; nenhuma ferramenta foi baixada e seus projetos foram preservados.' }
  if ($PowerShellVersion -lt [version]'5.1') { throw 'É necessário Windows PowerShell 5.1 ou superior. Instale as atualizações oficiais do Windows antes de continuar.' }
}
function Assert-OfficialDownload([string]$Url, [string]$Sha256) {
  $uri = [uri]$Url
  if ($uri.Scheme -ne 'https' -or $uri.UserInfo -or $uri.Host -notin @('nodejs.org','github.com','get.enterprisedb.com','www.gyan.dev','raw.githubusercontent.com')) { throw 'Origem não autorizada para uma ferramenta do MotionMRO.' }
  if ($Sha256 -notmatch '^[a-fA-F0-9]{64}$') { throw 'SHA256 oficial ausente ou inválido; arquivo não autorizado.' }
}
function Assert-TrustedPath([string]$File, [string]$Root) {
  $base = [IO.Path]::GetFullPath($Root).TrimEnd('\','/') + [IO.Path]::DirectorySeparatorChar
  $full = [IO.Path]::GetFullPath($File)
  if (-not $full.StartsWith($base, [StringComparison]::OrdinalIgnoreCase)) { throw 'Arquivo fora das pastas autorizadas do MotionMRO.' }
  $item = Get-Item -LiteralPath $File -Force
  while ($item -and $item.FullName.Length -ge $base.TrimEnd('\','/').Length) {
    if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Link ou pasta redirecionada não pode receber permissões ou desbloqueio automático.' }
    if ($item.PSIsContainer) { $item = $item.Parent } else { $item = $item.Directory }
  }
}
function Set-MotionFolderAccess([string]$Folder, [string]$Sid) {
  $ancestor = [IO.Path]::GetFullPath($Folder)
  while ($ancestor) {
    if ((Test-Path -LiteralPath $ancestor) -and ((Get-Item -LiteralPath $ancestor -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw "Pasta redirecionada não autorizada: $ancestor" }
    $ancestor = [IO.Path]::GetDirectoryName($ancestor)
  }
  New-Item -ItemType Directory -Path $Folder -Force | Out-Null
  if ((Get-Item -LiteralPath $Folder -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw "Pasta redirecionada não autorizada: $Folder" }
  $acl = Get-Acl -LiteralPath $Folder
  $identity = New-Object Security.Principal.SecurityIdentifier($Sid)
  $rule = New-Object Security.AccessControl.FileSystemAccessRule($identity, 'Modify', 'ContainerInherit,ObjectInherit', 'None', 'Allow')
  $acl.SetAccessRule($rule)
  Set-Acl -LiteralPath $Folder -AclObject $acl
  $probe = Join-Path $Folder ('.mro-write-' + [guid]::NewGuid().ToString('N'))
  try { [IO.File]::WriteAllText($probe, 'permission-test') }
  finally { Remove-Item -LiteralPath $probe -Force -ErrorAction SilentlyContinue }
}
function Initialize-WindowsPreparation([string]$HomeDir, [string]$State, [string]$Sid) {
  Set-InstallStage 'Preparação do Windows: sistema, permissões e segurança'
  $os = Get-CimInstance Win32_OperatingSystem
  $architecture = $env:PROCESSOR_ARCHITEW6432
  if (-not $architecture) { $architecture = $env:PROCESSOR_ARCHITECTURE }
  Assert-WindowsRequirements ([version]$os.Version) ($architecture -eq 'AMD64') $PSVersionTable.PSVersion
  if ((Get-PSDrive -Name $HomeDir.Substring(0,1)).Free -lt 10GB) { throw 'São necessários pelo menos 10 GB livres para a instalação.' }
  foreach ($folder in @($HomeDir, (Join-Path $HomeDir 'tools'), (Join-Path $HomeDir 'source'), $State, (Join-Path $State 'logs'))) { Set-MotionFolderAccess $folder $Sid }
  $script:PreparationLog = Join-Path $State 'logs\windows-preparation.log'
  Write-PreparationLog "Windows $($os.Version) x64; PowerShell $($PSVersionTable.PSVersion). Permissões limitadas às pastas MotionMRO."
  # The trust catalog is writable only by SYSTEM/Administrators, never the customer.
  $catalogDir = Join-Path $env:ProgramData "MotionMRO\Trust\$Sid"
  $ancestor = $catalogDir
  while ($ancestor) {
    if ((Test-Path -LiteralPath $ancestor) -and ((Get-Item -LiteralPath $ancestor -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Catálogo de integridade redirecionado; preparação recusada.' }
    $ancestor = [IO.Path]::GetDirectoryName($ancestor)
  }
  New-Item -ItemType Directory -Path $catalogDir -Force | Out-Null
  $acl = New-Object Security.AccessControl.DirectorySecurity
  $acl.SetAccessRuleProtection($true, $false)
  foreach ($id in @('S-1-5-18','S-1-5-32-544')) {
    $acl.AddAccessRule((New-Object Security.AccessControl.FileSystemAccessRule((New-Object Security.Principal.SecurityIdentifier($id)), 'FullControl', 'ContainerInherit,ObjectInherit', 'None', 'Allow')))
  }
  # Protect parents too so a non-admin cannot replace the entire catalog directory.
  foreach ($protected in @((Join-Path $env:ProgramData 'MotionMRO'), (Join-Path $env:ProgramData 'MotionMRO\Trust'), $catalogDir)) {
    $acl.SetOwner((New-Object Security.Principal.SecurityIdentifier('S-1-5-32-544')))
    Set-Acl -LiteralPath $protected -AclObject $acl
  }
  $script:TrustFile = Join-Path $catalogDir 'sha256.json'
  $script:TrustRoot = Join-Path $HomeDir 'tools'
  if (Test-Path -LiteralPath $script:TrustFile) {
    $existingAcl = Get-Acl -LiteralPath $script:TrustFile
    $owner = $existingAcl.GetOwner([Security.Principal.SecurityIdentifier]).Value
    $unsafe = @($existingAcl.GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier]) | Where-Object {
      $_.AccessControlType -eq 'Allow' -and $_.IdentityReference.Value -notin @('S-1-5-18','S-1-5-32-544') -and
      ($_.FileSystemRights -band [Security.AccessControl.FileSystemRights]::Write)
    })
    if ($owner -notin @('S-1-5-18','S-1-5-32-544') -or $unsafe.Count -or ((Get-Item -LiteralPath $script:TrustFile -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)) {
      Remove-Item -LiteralPath $script:TrustFile -Force
      Write-PreparationLog 'Catálogo antigo sem proteção administrativa descartado; ferramentas serão verificadas novamente.'
    } else {
      $saved = Get-Content -LiteralPath $script:TrustFile -Raw | ConvertFrom-Json
      foreach ($p in $saved.PSObject.Properties) { $script:TrustCatalog[$p.Name] = [string]$p.Value }
    }
  }
  Write-WindowsSecurityDiagnostics
}
function Write-WindowsSecurityDiagnostics {
  try {
    $status = Get-MpComputerStatus -ErrorAction Stop
    Write-PreparationLog "Defender ativo: $($status.AntivirusEnabled). Nenhuma exclusão será criada."
  } catch { Write-PreparationLog 'Estado do Defender indisponível; nenhuma proteção foi alterada.' }
  $blocked = $false
  foreach ($channel in @('Microsoft-Windows-Windows Defender/Operational','Microsoft-Windows-CodeIntegrity/Operational','Microsoft-Windows-AppLocker/EXE and DLL')) {
    try {
      $events = Get-WinEvent -FilterHashtable @{ LogName=$channel; StartTime=(Get-Date).AddHours(-1) } -MaxEvents 50 -ErrorAction Stop
      foreach ($event in $events) {
        if ($event.Message -like '*MotionMRO*') { if ($event.Id -in 3033,3077,3089) { $blocked = $true }; Write-PreparationLog "Possível bloqueio de segurança: $channel, evento $($event.Id), $($event.TimeCreated)." }
      }
    } catch { }
  }
  Write-PreparationLog 'O instalador nunca altera SmartScreen, Smart App Control ou políticas da empresa.'
  Write-SmartAppControlGuide $blocked
}
function Get-SmartAppControlState {
  try {
    $v = (Get-ItemProperty -LiteralPath 'HKLM:\SYSTEM\CurrentControlSet\Control\CI\Policy' -Name VerifiedAndReputablePolicyState -ErrorAction Stop).VerifiedAndReputablePolicyState
    switch ([int]$v) { 1 { 'ligado' } 2 { 'avaliacao' } default { 'desligado' } }
  } catch { 'desconhecido' }
}
function Write-SmartAppControlGuide([bool]$Blocked) {
  $state = Get-SmartAppControlState
  if (-not $Blocked -and $state -ne 'ligado') { return }
  $lines = @(
    '',
    '================ AÇÃO NECESSÁRIA: Smart App Control ================',
    "Estado do Smart App Control neste computador: $state.",
    'O Windows está bloqueando programas de vídeo do MotionMRO (como o FFmpeg) por não terem assinatura digital.',
    'Para instalar, o responsável pelo computador precisa desligar o Smart App Control:',
    '  1. Abra Iniciar > Segurança do Windows.',
    '  2. Clique em "Controle de aplicativos e do navegador".',
    '  3. Clique em "Configurações do Smart App Control".',
    '  4. Escolha "Desligado" e confirme.',
    '  5. Execute INSTALAR novamente (o que já foi baixado será reaproveitado).',
    'Atenção: o Windows não permite religar o Smart App Control depois, a menos que o Windows seja reinstalado. O antivírus Defender continua ativo.',
    'Em computador de empresa, peça ao setor de TI para liberar a pasta do MotionMRO.',
    '===================================================================='
  )
  foreach ($l in $lines) {
    Write-Host $l -ForegroundColor Yellow
    if ($script:PreparationLog) { Add-Content -LiteralPath $script:PreparationLog -Value ("$(Get-Date -Format o) $l") -Encoding UTF8 }
  }
  if ($Blocked) { try { Start-Process 'windowsdefender://appbrowser' -ErrorAction Stop } catch { } }
}
function Save-TrustCatalog {
  if ($script:TrustFile) { $script:TrustCatalog | ConvertTo-Json -Depth 3 | Set-Content -LiteralPath $script:TrustFile -Encoding UTF8 }
}
function Move-TrustedDirectory([string]$Source, [string]$Dest) {
  $prefix = [IO.Path]::GetFullPath($Source).TrimEnd('\','/') + [IO.Path]::DirectorySeparatorChar
  Move-Item -LiteralPath $Source -Destination $Dest
  foreach ($file in @($script:TrustCatalog.Keys)) {
    if ($file.StartsWith($prefix, [StringComparison]::OrdinalIgnoreCase)) {
      $script:TrustCatalog[(Join-Path $Dest $file.Substring($prefix.Length))] = $script:TrustCatalog[$file]
      $script:TrustCatalog.Remove($file)
    }
  }
  Save-TrustCatalog
}
function Copy-TrustedExecutable([string]$Source, [string]$Dest) {
  if (-not (Test-TrustedExecutable $Source)) { throw "Ferramenta não verificada: $Source" }
  Copy-Item -LiteralPath $Source -Destination $Dest -Force
  if ((Get-FileHash -LiteralPath $Dest -Algorithm SHA256).Hash -ne $script:TrustCatalog[[IO.Path]::GetFullPath($Source)]) { throw 'Ferramenta alterada durante a cópia.' }
  Register-TrustedFile $Dest
  Save-TrustCatalog
}
function Register-TrustedFile([string]$File) {
  Assert-TrustedPath $File $script:TrustRoot
  # The archive's SHA256 was already verified against the official value. Some Windows builds return
  # UnknownError/NotSupportedFileFormat for scripts (.cmd/.bat) or throw when the signature service is
  # unavailable; only a signature that is present and broken or distrusted blocks installation.
  $status = 'UnknownError'
  try { $status = [string](Get-AuthenticodeSignature -LiteralPath $File -ErrorAction Stop).Status } catch { $status = 'UnknownError' }
  if ($status -in @('HashMismatch','NotTrusted')) { throw "Assinatura rejeitada ($status): $File" }
  $script:TrustCatalog[[IO.Path]::GetFullPath($File)] = (Get-FileHash -LiteralPath $File -Algorithm SHA256).Hash
  # Unsigned upstream tools are allowed only from a SHA256-verified official archive.
  Unblock-File -LiteralPath $File -ErrorAction Stop
}
function Register-TrustedExtraction([string]$Zip, [string]$Dest) {
  if (-not $script:TrustedDownloads.ContainsKey($Zip)) { return }
  if ((Get-FileHash -LiteralPath $Zip -Algorithm SHA256).Hash -ne $script:TrustedDownloads[$Zip]) { throw 'Arquivo ZIP alterado após verificação.' }
  $files = @(Get-ChildItem -LiteralPath $Dest -Recurse -File | Where-Object { $_.Extension -in @('.exe','.dll','.pyd','.cmd','.bat','.ps1') })
  $done = 0
  foreach ($file in $files) {
    Register-TrustedFile $file.FullName
    $done++
    if ($done % 100 -eq 0 -or $done -eq $files.Count) { Write-Host "Validando componentes: $done de $($files.Count)." }
  }
  Save-TrustCatalog
}
function Test-TrustedExecutable([string]$File) {
  if (-not (Test-Path -LiteralPath $File -PathType Leaf)) { return $false }
  $full = [IO.Path]::GetFullPath($File)
  if (-not $script:TrustCatalog.ContainsKey($full)) { return $false }
  return (Get-FileHash -LiteralPath $File -Algorithm SHA256).Hash -eq $script:TrustCatalog[$full]
}
function Test-TrustedDirectory([string]$Directory) {
  if (-not (Test-Path -LiteralPath $Directory -PathType Container)) { return $false }
  $files = @(Get-ChildItem -LiteralPath $Directory -Recurse -File | Where-Object { $_.Extension -in @('.exe','.dll','.pyd','.cmd','.bat','.ps1') })
  if (-not $files.Count) { return $false }
  foreach ($file in $files) { if (-not (Test-TrustedExecutable $file.FullName)) { return $false } }
  return $true
}
function Assert-InstalledTools([string]$Tools) {
  Set-InstallStage 'Validando integridade e execução dos componentes obrigatórios'
  foreach ($relative in @('node.exe','bun.exe','pgsql\bin\postgres.exe','pgsql\bin\pg_ctl.exe','ffmpeg\bin\ffmpeg.exe')) {
    $file = Join-Path $Tools $relative
    if (-not (Test-TrustedExecutable $file)) { throw "Ferramenta sem integridade confirmada: $relative. Execute ATUALIZAR para baixar uma cópia oficial." }
  }
  foreach ($file in @($script:TrustCatalog.Keys)) {
    $optionalRoot = [IO.Path]::GetFullPath((Join-Path $Tools 'audio')).TrimEnd('\','/') + [IO.Path]::DirectorySeparatorChar
    if ($file.StartsWith($optionalRoot, [StringComparison]::OrdinalIgnoreCase)) { continue }
    if (-not (Test-Path -LiteralPath $file)) { continue }
    if (-not (Test-TrustedExecutable $file)) { throw "Componente alterado: $file. Não será executado; reinstale a ferramenta oficial." }
    Assert-TrustedPath $file $Tools
    Unblock-File -LiteralPath $file -ErrorAction Stop
  }
  $previous = $env:Path
  try {
    $env:Path = "$(Join-Path $Tools 'pgsql\bin');$previous"
    foreach ($relative in @('node.exe','bun.exe','pgsql\bin\postgres.exe','ffmpeg\bin\ffmpeg.exe')) {
      $arg = '--version'; if ($relative -like 'ffmpeg*') { $arg = '-version' }
      Invoke-InstallCommand (Join-Path $Tools $relative) $arg "Verificação de $relative"
    }
  } finally { $env:Path = $previous }
}
function Set-LocalCommunication([string]$Node) {
  Set-InstallStage 'Preparando comunicação exclusiva entre serviços locais'
  # Every server binds 127.0.0.1. Never allow LAN/public inbound access.
  $name = 'MotionMRO-Loopback-Node'
  Get-NetFirewallRule -Name $name -ErrorAction SilentlyContinue | Remove-NetFirewallRule -ErrorAction Stop
  New-NetFirewallRule -Name $name -DisplayName 'MotionMRO localhost' -Direction Inbound -Action Allow -Enabled True -Profile Any -Program $Node -Protocol TCP -LocalAddress 127.0.0.1 -RemoteAddress 127.0.0.1 -LocalPort @(8085,4410,54321,54380,54340) | Out-Null
  Write-PreparationLog 'Comunicação Node autorizada somente em 127.0.0.1:8085,4410,54321,54380,54340; PostgreSQL usa loopback, sem abertura à rede. Regras de bloqueio da empresa não são contornadas.'
}