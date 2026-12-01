import { win32 } from 'node:path';
export function nativeYoutubeCommand(systemRoot = process.env.SystemRoot || 'C:\\Windows') {
  return win32.join(systemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
}
export function youtubeFailureKind(error) {
  const m=String(error?.message||error);
  if(/decrypt|DPAPI|cookie database|could not copy|browser|sessão local|firefox|chrome|edge/i.test(m))return 'browser';
  if(/javascript runtime|js runtimes|challenge solving|ejs|ENOENT|não está instalado/i.test(m))return 'runtime';
  if(/confirm you.?re not a bot|sign in|cookies.*(expired|invalid)|login required|private video|unavailable/i.test(m))return 'restricao';
  return 'download';
}
/** Shared options: download and metadata must use the same runtime and session. */
export function youtubeArguments(output, url, cookieFile) {
  const args = ["--ignore-config", "--no-playlist", "--js-runtimes", `node:${process.execPath}`,
    "--socket-timeout", "30", "--retries", "3", "--max-filesize", "300M",
    "--restrict-filenames", "--quiet", "--progress", "--newline", "--progress-template", "download:MROPCT %(progress._percent_str)s", "--no-simulate", "--print", "after_move:%(title)s",
    "-f", "bestaudio/best", "-o", output];
  if (cookieFile) args.push("--cookies", cookieFile);
  args.push("--", url);
  return args;
}

/** Never send extractor diagnostics (which can include session data) to customers. */
export function youtubeError(error, local = false) {
  const message = String(error?.message || error);
  if(local){
    const kind=youtubeFailureKind(error);
    if(kind==='browser')return new Error('Não foi possível ler a sessão deste navegador no Windows. Feche-o e tente com Firefox instalado e conectado ao YouTube; Chrome e Edge podem bloquear a leitura. Você também pode enviar um arquivo de áudio autorizado.');
    if(kind==='runtime')return new Error('A ferramenta do YouTube não iniciou corretamente neste PC. Execute ATUALIZAR e consulte Logs para verificar o download.');
    if(kind==='restricao')return new Error('O YouTube recusou este link ou exigiu confirmação de acesso. Confira o vídeo no navegador escolhido; se persistir, use outro link autorizado ou envie o áudio por arquivo.');
  }
  if (/cookies are no longer valid|rotated in the browser/i.test(message)) {
    return new Error("Os cookies do YouTube configurados no servidor expiraram. O administrador precisa exportar um cookies.txt novo (em janela anônima, fechando-a logo depois) e importar novamente.");
  }
  if (/confirm you.?re not a bot|sign in|cookies.*(expired|invalid)|login required/i.test(message)) {
    return new Error("O YouTube exigiu confirmação de acesso para este link. O administrador precisa configurar ou renovar os cookies do YouTube no servidor. Você também pode adicionar um arquivo de áudio autorizado pelo editor.");
  }
  if (/javascript runtime|js runtimes|challenge solving|ejs/i.test(message)) {
    return new Error("O download do YouTube precisa ser atualizado no servidor. Peça ao administrador para executar o atualizador do MotionMRO.");
  }
  if (/private video|video unavailable|not available|removed|copyright/i.test(message)) {
    return new Error("Este vídeo está privado, indisponível ou restrito pelo YouTube. Use outro link autorizado ou adicione o arquivo de áudio.");
  }
  return new Error("Não foi possível baixar este áudio do YouTube. Confira o link e tente novamente; se continuar, adicione um arquivo de áudio autorizado ou procure o administrador.");
}