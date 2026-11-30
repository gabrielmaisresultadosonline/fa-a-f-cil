# Only stop a database that is initialized and actually running; never modify its data.
. (Join-Path $PSScriptRoot 'process.ps1')
function Invoke-PostgresControl([string]$Executable, [string]$Arguments) {
  $process = Start-InstallerProcess $Executable $Arguments
  try { $process.WaitForExit(); return $process.ExitCode }
  finally { $process.Dispose() }
}
function Stop-ExistingPostgres([string]$Executable, [string]$Data) {
  if (-not (Test-Path -LiteralPath $Executable -PathType Leaf) -or
      -not (Test-Path -LiteralPath (Join-Path $Data 'PG_VERSION') -PathType Leaf)) {
    Write-Host 'Banco local ainda não criado; será preparado nas próximas etapas.'
    return
  }
  Write-Host 'Verificando se o banco local está em execução...'
  $status = Invoke-PostgresControl $Executable ('status -D "' + $Data + '"')
  if ($status -eq 3) { Write-Host 'Banco local já está parado; dados preservados.'; return }
  if ($status -ne 0) { throw "Não foi possível verificar o banco local (código $status). Os dados não foram alterados." }
  Write-Host 'Parando o banco local antes da atualização...'
  $result = Invoke-PostgresControl $Executable ('stop -w -t 120 -D "' + $Data + '" -m fast')
  if ($result -ne 0) { throw "Não foi possível parar o banco local (código $result). Feche o MotionMRO e tente novamente; não apague a pasta de dados." }
  Write-Host 'Banco local parado; dados preservados.'
}
# A supervisor killed before its children leaves old services holding MotionMRO's ports
# with old code; stop only processes whose executable lives in MotionMRO's own tools folder.
function Select-MotionMROProcesses($Processes, [string]$Tools) {
  $prefix = [IO.Path]::GetFullPath($Tools).TrimEnd('\', '/') + [IO.Path]::DirectorySeparatorChar
  return @($Processes | Where-Object {
    $_.ExecutablePath -and ([string]$_.Name) -in @('node.exe', 'postgrest.exe') -and $_.ProcessId -ne $PID -and
    ([string]$_.ExecutablePath).StartsWith($prefix, [StringComparison]::OrdinalIgnoreCase)
  })
}
function Get-MotionMROProcesses([string]$Tools) {
  Select-MotionMROProcesses (Get-CimInstance Win32_Process -Filter "Name='node.exe' OR Name='postgrest.exe'") $Tools
}
function Stop-MotionMROProcesses([string]$Tools) {
  $found = Get-MotionMROProcesses $Tools
  if (-not $found.Count) { Write-Host 'Nenhum serviço antigo do MotionMRO em execução.'; return }
  Write-Host "Encerrando $($found.Count) serviço(s) antigo(s) do MotionMRO..."
  foreach ($p in $found) { Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue }
  foreach ($p in $found) { Wait-Process -Id $p.ProcessId -Timeout 15 -ErrorAction SilentlyContinue }
  $left = Get-MotionMROProcesses $Tools
  if ($left.Count) { throw "Não foi possível encerrar serviços antigos do MotionMRO (PID $(($left | ForEach-Object ProcessId) -join ', ')). Reinicie o computador e execute ATUALIZAR; seus dados estão preservados." }
  Write-Host 'Serviços antigos encerrados.'
}
function Assert-MotionMROPortsFree([int[]]$Ports) {
  foreach ($port in $Ports) {
    $owner = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($owner) {
      $name = (Get-Process -Id $owner.OwningProcess -ErrorAction SilentlyContinue).ProcessName
      throw "A porta $port, usada pelo MotionMRO, está ocupada por outro programa ($name, PID $($owner.OwningProcess)). Feche esse programa ou reinicie o computador e execute ATUALIZAR."
    }
  }
}
function Show-MotionMROLogs([string]$State) {
  $files = @((Join-Path $State 'logs\postgrest.log'), (Join-Path $State 'logs\gateway.log'), (Join-Path $State 'logs\bridge.log'), (Join-Path $State 'postgres.log'))
  foreach ($file in $files) {
    if (-not (Test-Path -LiteralPath $file -PathType Leaf)) { Write-Host "--- $(Split-Path $file -Leaf): ainda não existe ---"; continue }
    Write-Host "--- Últimas linhas de $(Split-Path $file -Leaf) ---" -ForegroundColor Yellow
    Get-Content -LiteralPath $file -Tail 15 -ErrorAction SilentlyContinue | ForEach-Object { Write-Host $_ }
  }
}
