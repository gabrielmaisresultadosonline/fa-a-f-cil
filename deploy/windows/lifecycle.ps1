# Only stop a database that is initialized and actually running; never modify its data.
function Invoke-PostgresControl([string]$Executable, [string]$Arguments) {
  # Start-Process avoids PowerShell 5 treating native stderr as a terminating error.
  $process = Start-Process -FilePath $Executable -ArgumentList $Arguments -NoNewWindow -PassThru
  $process.WaitForExit()
  return $process.ExitCode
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