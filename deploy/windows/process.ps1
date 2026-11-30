# Own the native process handle so Windows PowerShell always retains the real exit code.
function New-InstallerProcessInfo([string]$Executable, [string]$Arguments, [switch]$Elevated) {
  $info = New-Object Diagnostics.ProcessStartInfo
  $info.FileName = $Executable
  $info.Arguments = $Arguments
  $info.UseShellExecute = [bool]$Elevated
  $info.WorkingDirectory = (Get-Location).ProviderPath
  if ($Elevated) { $info.Verb = 'runas' }
  elseif ([IO.Path]::GetExtension($Executable) -in @('.cmd', '.bat')) {
    $info.FileName = $env:ComSpec
    if (-not $info.FileName) { $info.FileName = Join-Path $env:SystemRoot 'System32\cmd.exe' }
    $info.Arguments = '/d /s /c ""' + $Executable + '" ' + $Arguments + '"'
  }
  return $info
}
function Start-InstallerProcess([string]$Executable, [string]$Arguments, [switch]$Elevated) {
  $process = New-Object Diagnostics.Process
  $process.StartInfo = New-InstallerProcessInfo $Executable $Arguments -Elevated:$Elevated
  try {
    if (-not $process.Start()) { throw 'Não foi possível iniciar o programa solicitado.' }
    # Acquire the handle before waiting; fast exits must not lose their exit status.
    [void]$process.Handle
    return $process
  } catch { $process.Dispose(); throw }
}