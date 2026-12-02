/** Upload to an owner-authorized, short-lived storage URL using real byte progress. */
export function uploadSignedBlob(url: string, blob: Blob, onProgress: (percent: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("x-upsert", "false");
    // Raw body (not multipart) so the local storage service can stream multi-GB files to disk.
    xhr.setRequestHeader("content-type", blob.type || "application/octet-stream");
    xhr.setRequestHeader("cache-control", "max-age=3600");
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress(Math.min(100, Math.max(0, Math.round(event.loaded / event.total * 100))));
      }
    };
    xhr.onerror = () => reject(new Error("O envio do vídeo falhou. Confira sua conexão e tente novamente."));
    xhr.onabort = () => reject(new Error("Envio do vídeo cancelado."));
    xhr.onload = () => {
      if (xhr.status === 413) {
        reject(new Error("O vídeo é maior que o limite aceito pelo armazenamento. Reduza o arquivo ou atualize o MotionMRO pelo ATUALIZAR."));
        return;
      }
      if (xhr.status < 200 || xhr.status >= 300) {
        reject(new Error("Não foi possível enviar o vídeo. Confira o tamanho do arquivo e tente novamente."));
        return;
      }
      onProgress(100);
      resolve();
    };
    onProgress(0);
    xhr.send(blob);
  });
}