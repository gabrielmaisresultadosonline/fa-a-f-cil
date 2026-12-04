import { servidorUrl } from "./serverRender";
import { renderFetch, renderHeaders } from "./renderAuth";

export interface RemoteAudio {
  id: string;
  nome: string;
  duracao: number;
  instrumentalDisponivel?: boolean;
  faixaSemVoz?: { inicio: number; fim: number };
}

async function responseJson(response: Response) {
  const data = await response.json().catch(() => ({})) as { erro?: string };
  if (!response.ok) throw new Error(data.erro || "O servidor não conseguiu processar o áudio");
  return data;
}

export type ProgressFn = (percent: number) => void;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function downloadYoutubeAudio(url: string, onProgress: ProgressFn = () => {}): Promise<RemoteAudio> {
  const response = await renderFetch(`${servidorUrl()}/media/youtube`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url }),
  });
  const start = await responseJson(response) as RemoteAudio & { tarefa?: string };
  if (!start.tarefa) return start; // older servers answer with the media directly
  onProgress(0);
  for (let i = 0; i < 1200; i++) {
    await wait(1500);
    const status = await responseJson(await renderFetch(`${servidorUrl()}/media/tarefa/${start.tarefa}`)) as { progresso?: number; resultado?: RemoteAudio };
    onProgress(status.progresso || 0);
    if (status.resultado) return status.resultado;
  }
  throw new Error("O download demorou demais. Tente novamente.");
}

export async function separateVocals(mediaId: string, onProgress: ProgressFn = () => {}, range?: { inicio: number; fim: number }): Promise<RemoteAudio> {
  // The server separates in the background; poll until the instrumental exists (up to ~40 min).
  for (let i = 0; i < 800; i++) {
    const response = await renderFetch(`${servidorUrl()}/media/${mediaId}/separate`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(range ?? {}) });
    const data = await responseJson(response) as RemoteAudio & { separando?: boolean; progresso?: number };
    if (!data.separando) { onProgress(100); return data; }
    onProgress(data.progresso || 0);
    await wait(3000);
  }
  throw new Error("A remoção de voz demorou demais. Tente novamente.");
}

/** Sends any audio or video file to the local server, which keeps only its sound as a media item (enables UVR and noise removal). */
export async function importMedia(source: Blob, nome: string, onProgress?: ProgressFn): Promise<RemoteAudio> {
  const form = new FormData(); form.append("audio", source, nome);
  if (onProgress) {
    // XHR exposes real upload bytes so long videos never look frozen.
    const auth = await renderHeaders();
    return await new Promise<RemoteAudio>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", `${servidorUrl()}/media/upload`);
      xhr.setRequestHeader("Authorization", auth.Authorization);
      xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(Math.min(99, Math.round((e.loaded / e.total) * 100))); };
      xhr.onload = () => {
        let data: { erro?: string } = {};
        try { data = JSON.parse(xhr.responseText); } catch { /* keep empty */ }
        if (xhr.status >= 200 && xhr.status < 300) { onProgress(100); resolve(data as RemoteAudio); }
        else reject(new Error(data.erro || "O servidor não conseguiu processar o áudio"));
      };
      xhr.onerror = () => reject(new Error("Sem conexão com o servidor local de mídia."));
      xhr.send(form);
    });
  }
  return await responseJson(await renderFetch(`${servidorUrl()}/media/upload`, { method: "POST", body: form })) as RemoteAudio;
}

/** Sends a voice clip to the local DeepFilterNet and returns the noise-free WAV. */
export async function denoiseVoice(source: Blob, motor: "economico" | "qualidade" = "qualidade", intensidade = 60): Promise<{ blob: Blob; modelo: string; ganho: number; ms: number }> {
  const form = new FormData(); form.append("audio", source, "audio"); form.append("motor", motor); form.append("intensidade", String(intensidade));
  const response = await renderFetch(`${servidorUrl()}/media/denoise`, { method: "POST", body: form });
  if (!response.ok) await responseJson(response);
  return { blob: new Blob([await response.arrayBuffer()], { type: "audio/wav" }), modelo: response.headers.get("X-Modelo") ?? "", ganho: Number(response.headers.get("X-Ganho") ?? 0), ms: Number(response.headers.get("X-Tempo-Ms") ?? 0) };
}

export function audioDuration(blob: Blob): Promise<number> {
  return new Promise((resolve, reject) => {
    const audio = document.createElement("audio");
    const url = URL.createObjectURL(blob);
    const done = () => URL.revokeObjectURL(url);
    audio.preload = "metadata";
    audio.onloadedmetadata = () => {
      const duration = audio.duration;
      done();
      if (Number.isFinite(duration) && duration > 0) resolve(duration);
      else reject(new Error("Não foi possível ler a duração do áudio"));
    };
    audio.onerror = () => { done(); reject(new Error("Formato de áudio não suportado pelo navegador")); };
    audio.src = url;
  });
}
