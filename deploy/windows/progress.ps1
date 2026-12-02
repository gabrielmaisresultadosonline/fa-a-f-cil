# Percentages describe measured bytes/entries, never elapsed time.
. (Join-Path $PSScriptRoot 'process.ps1')
$script:CurrentStage = 'Preparação'
$script:StageNumber = 0
function Set-InstallStage([string]$Label) {
  $script:CurrentStage = $Label; $script:StageNumber++
  Write-Host "`n=== Etapa $script:StageNumber — $Label ===" -ForegroundColor Cyan
}
function Receive-Download([string]$Url, [string]$File, [string]$Label) {
  Write-Host "$Label — conectando..."
  $request = [Net.HttpWebRequest]::Create($Url)
  $request.UserAgent = 'MotionMRO-Installer'; $request.Timeout = 60000
  $response = $null; $inputStream = $null; $outputStream = $null
  $clock = [Diagnostics.Stopwatch]::StartNew()
  try {
    $pending = $request.GetResponseAsync()
    while (-not $pending.Wait(1000)) {
      Write-Host "$Label — aguardando conexão ($([int]$clock.Elapsed.TotalSeconds)s)..."
      if ($clock.Elapsed.TotalSeconds -ge 60) { $request.Abort(); throw 'Conexão sem resposta por 60 segundos.' }
    }
    $response = $pending.GetAwaiter().GetResult(); $total = $response.ContentLength
    $inputStream = $response.GetResponseStream(); $outputStream = [IO.File]::Create($File)
    $buffer = New-Object byte[] 65536
    $received = 0L; $lastReport = -1.0
    while ($true) {
      $read = $inputStream.ReadAsync($buffer, 0, $buffer.Length)
      $idle = [Diagnostics.Stopwatch]::StartNew()
      while (-not $read.Wait(1000)) {
        Write-Host "$Label — sem novos dados há $([int]$idle.Elapsed.TotalSeconds)s; recebidos $([Math]::Round($received / 1MB, 1)) MB..."
        if ($idle.Elapsed.TotalSeconds -ge 60) { $request.Abort(); throw 'Download sem novos dados por 60 segundos.' }
      }
      $count = $read.GetAwaiter().GetResult()
      if ($count -eq 0) { break }
      $outputStream.Write($buffer, 0, $count); $received += $count
      if (($clock.Elapsed.TotalSeconds - $lastReport) -ge 1) {
        $mb = [Math]::Round($received / 1MB, 1)
        $speed = [Math]::Round($received / 1MB / [Math]::Max(1, $clock.Elapsed.TotalSeconds), 2)
        if ($total -gt 0) {
          $percent = [Math]::Min(99, [Math]::Floor(100 * $received / $total))
          Write-Host "$Label — $percent% | $mb de $([Math]::Round($total / 1MB, 1)) MB | $speed MB/s"
        } else { Write-Host "$Label — $mb MB recebidos | $speed MB/s (tamanho total não informado)" }
        $lastReport = $clock.Elapsed.TotalSeconds
      }
    }
    if ($total -gt 0 -and $received -ne $total) { throw 'O arquivo recebido está incompleto.' }
    Write-Host "$Label — download concluído: 100% ($([Math]::Round($received / 1MB, 1)) MB)."
  } catch {
    if ($outputStream) { $outputStream.Dispose(); $outputStream = $null }
    Remove-Item $File -Force -ErrorAction SilentlyContinue
    throw "Falha ao baixar $Label. $($_.Exception.Message)"
  } finally {
    if ($outputStream) { $outputStream.Dispose() }
    if ($inputStream) { $inputStream.Dispose() }
    if ($response) { $response.Dispose() }
  }
}
function Expand-WithProgress([string]$Zip, [string]$Dest) {
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  $archive = [IO.Compression.ZipFile]::OpenRead($Zip)
  $root = [IO.Path]::GetFullPath($Dest).TrimEnd([IO.Path]::DirectorySeparatorChar) + [IO.Path]::DirectorySeparatorChar
  $clock = [Diagnostics.Stopwatch]::StartNew(); $done = 0; $last = -1.0
  Write-Host "Extraindo $([IO.Path]::GetFileName($Zip)) — $($archive.Entries.Count) itens..."
  try {
    foreach ($entry in $archive.Entries) {
      $target = [IO.Path]::GetFullPath((Join-Path $root $entry.FullName))
      if (-not $target.StartsWith($root, [StringComparison]::OrdinalIgnoreCase)) { throw 'Caminho inválido no ZIP.' }
      if ($entry.Name) {
        [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($target)) | Out-Null
        [IO.Compression.ZipFileExtensions]::ExtractToFile($entry, $target, $true)
      } else { [IO.Directory]::CreateDirectory($target) | Out-Null }
      $done++
      if (($clock.Elapsed.TotalSeconds - $last) -ge 1 -or $done -eq $archive.Entries.Count) {
        Write-Host "Extraindo — $([Math]::Floor(100 * $done / $archive.Entries.Count))% | $done de $($archive.Entries.Count) itens"
        $last = $clock.Elapsed.TotalSeconds
      }
    }
  } finally { $archive.Dispose() }
  if (Get-Command Register-TrustedExtraction -ErrorAction SilentlyContinue) { Register-TrustedExtraction $Zip $Dest }
}
function Copy-SourceWithProgress([string]$Source, [string]$Dest) {
  $files = @(); $sourceRoot = [IO.Path]::GetFullPath($Source).TrimEnd([IO.Path]::DirectorySeparatorChar)
  foreach ($item in (Get-ChildItem $Source -Force | Where-Object { $_.Name -notin @('.git','.env','node_modules','.output','dist') })) {
    if ($item.PSIsContainer) { $files += @(Get-ChildItem $item.FullName -Recurse -File -Force) }
    else { $files += $item }
  }
  $clock = [Diagnostics.Stopwatch]::StartNew(); $last = -1.0; $done = 0
  foreach ($file in $files) {
    $relative = $file.FullName.Substring($sourceRoot.Length + 1)
    $target = Join-Path $Dest $relative
    [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($target)) | Out-Null
    Copy-Item $file.FullName $target -Force
    $done++
    if (($clock.Elapsed.TotalSeconds - $last) -ge 1 -or $done -eq $files.Count) {
      Write-Host "Copiando aplicativo — $([Math]::Floor(100 * $done / $files.Count))% | $done de $($files.Count) arquivos"
      $last = $clock.Elapsed.TotalSeconds
    }
  }
}
function Invoke-InstallCommand([string]$Executable, [string]$Arguments, [string]$Label) {
  Write-Host "$Label — iniciando; acompanhe as mensagens abaixo."
  $clock = [Diagnostics.Stopwatch]::StartNew()
  $process = Start-InstallerProcess $Executable $Arguments
  try {
    while (-not $process.WaitForExit(10000)) {
      Write-Host "$Label — em execução há $([int]$clock.Elapsed.TotalSeconds)s (esta etapa não informa porcentagem)."
    }
    $process.WaitForExit()
    if ($process.ExitCode -ne 0) { throw "$Label falhou (código $($process.ExitCode)). Confira as mensagens acima." }
  } finally { $process.Dispose() }
  Write-Host "$Label — concluído."
}
