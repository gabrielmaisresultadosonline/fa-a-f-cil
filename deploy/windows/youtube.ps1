param([string]$Output,[string]$Url,[ValidateSet('firefox','chrome','edge')][string]$Browser='firefox')
$ErrorActionPreference='Stop'
try {
  $uri=[uri]$Url
  if ($uri.Scheme -notin @('http','https') -or $uri.Host -notin @('youtube.com','www.youtube.com','m.youtube.com','music.youtube.com','youtu.be')) { throw 'Link inválido.' }
  $tools=Join-Path $env:LOCALAPPDATA 'MotionMRO/tools'
  $common=@('--ignore-config','--js-runtimes',('node:'+(Join-Path $tools 'node.exe')),'--no-playlist','--socket-timeout','30','--retries','3','--max-filesize','300M','--restrict-filenames','--quiet','--progress','--newline','--progress-template','download:MROPCT %(progress._percent_str)s','--no-simulate','--print','after_move:%(title)s','-f','bestaudio/best','-o',$Output)
  # Try the authorized browser session first; Chrome/Edge often lock or encrypt it,
  # so fall back to an anonymous download from this home connection.
  $ErrorActionPreference='Continue'
  & (Join-Path $tools 'yt-dlp.exe') @common --cookies-from-browser $Browser -- $Url 2>$null
  if ($LASTEXITCODE -eq 0) { exit 0 }
  Get-ChildItem -Path (Split-Path $Output) -Filter 'download.*' -ErrorAction SilentlyContinue | Remove-Item -Force -ErrorAction SilentlyContinue
  & (Join-Path $tools 'yt-dlp.exe') @common -- $Url
  exit $LASTEXITCODE
} catch { Write-Error 'Não foi possível usar a sessão local. Feche o navegador, use Firefox ou adicione áudio por arquivo.'; exit 1 }
