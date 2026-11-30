param([string]$Output,[string]$Url,[ValidateSet('firefox','chrome','edge')][string]$Browser='firefox')
$ErrorActionPreference='Stop'
try {
  $uri=[uri]$Url
  if ($uri.Scheme -notin @('http','https') -or $uri.Host -notin @('youtube.com','www.youtube.com','m.youtube.com','music.youtube.com','youtu.be')) { throw 'Link inválido.' }
  $tools=Join-Path $env:LOCALAPPDATA 'MotionMRO/tools'
  & (Join-Path $tools 'yt-dlp.exe') --ignore-config --cookies-from-browser $Browser --js-runtimes ('node:'+(Join-Path $tools 'node.exe')) --no-playlist --socket-timeout 30 --retries 3 --max-filesize 300M --restrict-filenames --quiet --progress --newline --progress-template 'download:MROPCT %(progress._percent_str)s' --no-simulate --print 'after_move:%(title)s' -f 'bestaudio/best' -o $Output -- $Url
  exit $LASTEXITCODE
} catch { Write-Error 'Não foi possível usar a sessão local. Feche o navegador, use Firefox ou adicione áudio por arquivo.'; exit 1 }
