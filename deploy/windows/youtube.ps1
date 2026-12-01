param([string]$Output,[string]$Url)
$ErrorActionPreference='Stop'
try {
  $uri=[uri]$Url
  if ($uri.Scheme -notin @('http','https') -or $uri.Host -notin @('youtube.com','www.youtube.com','m.youtube.com','music.youtube.com','youtu.be')) { throw 'Link inválido.' }
  $tools=Join-Path $env:LOCALAPPDATA 'MotionMRO/tools'
  $common=@('--ignore-config','--js-runtimes',('node:'+(Join-Path $tools 'node.exe')),'--no-playlist','--socket-timeout','30','--retries','3','--max-filesize','300M','--restrict-filenames','--quiet','--progress','--newline','--progress-template','download:MROPCT %(progress._percent_str)s','--no-simulate','--print','after_move:%(title)s','-f','bestaudio/best','-o',$Output)
  # Plain download from the customer's residential connection; no browser session is read.
  $ErrorActionPreference='Continue'
  & (Join-Path $tools 'yt-dlp.exe') @common -- $Url
  exit $LASTEXITCODE
} catch { Write-Error 'Não foi possível baixar este vídeo do YouTube. Confira o link ou adicione o áudio por arquivo.'; exit 1 }
