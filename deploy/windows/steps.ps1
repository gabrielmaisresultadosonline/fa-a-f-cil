# Install-step markers: ATUALIZAR skips every step whose inputs did not change since it last succeeded,
# so an update only copies the new code and rebuilds the app. INSTALAR (no -Update) redoes everything as a repair.
$script:StepDir = $null
$script:StepForce = $false
function Initialize-InstallSteps([string]$Dir, [bool]$Force) {
  $script:StepDir = $Dir; $script:StepForce = $Force
  New-Item -ItemType Directory -Force -Path $Dir | Out-Null
}
# Key from file contents plus a free text (version, command line): any change makes the step run again.
function Get-StepKey([string[]]$Files, [string]$Extra = '') {
  $parts = @($Extra)
  foreach ($f in $Files) { $parts += $(if (Test-Path -LiteralPath $f -PathType Leaf) { (Get-FileHash -LiteralPath $f -Algorithm SHA256).Hash } else { 'ausente' }) }
  $bytes = [Text.Encoding]::UTF8.GetBytes(($parts -join '|'))
  $sha = [Security.Cryptography.SHA256]::Create()
  try { return ([BitConverter]::ToString($sha.ComputeHash($bytes)) -replace '-', '').ToLower() } finally { $sha.Dispose() }
}
function Test-StepDone([string]$Name, [string]$Key) {
  if ($script:StepForce -or -not $script:StepDir) { return $false }
  $f = Join-Path $script:StepDir "$Name.txt"
  if (-not (Test-Path -LiteralPath $f -PathType Leaf)) { return $false }
  return ([string](Get-Content -LiteralPath $f -Raw -ErrorAction SilentlyContinue)).Trim() -eq $Key
}
function Set-StepDone([string]$Name, [string]$Key) {
  if (-not $script:StepDir) { return }
  [IO.File]::WriteAllText((Join-Path $script:StepDir "$Name.txt"), $Key, (New-Object Text.UTF8Encoding $false))
}
function Write-StepSkipped([string]$Label) { Write-Host "${Label}: já está pronto nesta máquina, pulando." -ForegroundColor DarkGray }
