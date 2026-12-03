import type { Segmento } from "./overlays";
import { transcribeAudio } from "./transcribe.functions";
import { isDesktopInstallation } from "./desktopEntry";
import { renderFetch } from "./renderAuth";
import { servidorUrl } from "./serverRender";
import { mb, pipelineLog } from "./pipelineLog";

function encodeWav(data: Float32Array, rate: number) {
  const buf = new ArrayBuffer(44 + data.length * 2); const v = new DataView(buf);
  const w = (o: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, "RIFF"); v.setUint32(4, 36 + data.length * 2, true); w(8, "WAVE"); w(12, "fmt "); v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, "data"); v.setUint32(40, data.length * 2, true);
  for (let i = 0; i < data.length; i++) { const s = Math.max(-1, Math.min(1, data[i] ?? 0)); v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true); }
  return new Blob([buf], { type: "audio/wav" });
}

/** Returns the PCM bytes of a 16-bit WAV, skipping extra chunks (FFmpeg adds a LIST chunk, so the header is not always 44 bytes). */
export function wavPcm(bytes: Uint8Array) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let o = 12;
  while (o + 8 <= bytes.length) {
    const id = String.fromCharCode(bytes[o]!, bytes[o + 1]!, bytes[o + 2]!, bytes[o + 3]!), size = v.getUint32(o + 4, true);
    if (id === "data") { const len = Math.min(size, bytes.length - o - 8); return bytes.subarray(o + 8, o + 8 + (len & ~1)); }
    o += 8 + size + (size & 1);
  }
  return bytes.subarray(44);
}

/** Clean 44-byte mono 16 kHz PCM header for one chunk. */
export function wavHeader(dataLength: number) {
  const h = new Uint8Array(44), v = new DataView(h.buffer);
  const w = (o: number, s: string) => { for (let i = 0; i < s.length; i++) h[o + i] = s.charCodeAt(i); };
  w(0, "RIFF"); v.setUint32(4, 36 + dataLength, true); w(8, "WAVE"); w(12, "fmt "); v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 16000, true); v.setUint32(28, 32000, true);
  v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, "data"); v.setUint32(40, dataLength, true);
  return h;
}

/** Extrai a voz do vídeo como WAV mono 16 kHz (até ~13 min cabem no limite de 25 MB). */
export async function extractWav(video: Blob) {
  const ac = new AudioContext();
  const decoded = await ac.decodeAudioData(await video.arrayBuffer()); void ac.close();
  const rate = 16000;
  const off = new OfflineAudioContext(1, Math.ceil(decoded.duration * rate), rate);
  const src = off.createBufferSource(); src.buffer = decoded; src.connect(off.destination); src.start();
  return encodeWav((await off.startRendering()).getChannelData(0), rate);
}

/** Desktop: FFmpeg on the local render server extracts audio from disk, so multi-GB videos never decode in browser memory. */
async function extractWavLocal(video: Blob, signal?: AbortSignal) {
  const response = await renderFetch(`${servidorUrl()}/media/extract-audio`, { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: video, ...(signal ? { signal } : {}) });
  if (!response.ok) {
    const erro = await response.json().then((d: { erro?: string }) => d.erro).catch(() => undefined);
    throw new Error(erro ?? `Não foi possível extrair o áudio do vídeo (código ${response.status}).`);
  }
  return response.blob();
}

export async function transcribe(video: Blob, projectId: string, onSegments?: (segments: Segmento[]) => void, signal?: AbortSignal): Promise<Segmento[]> {
  const started = Date.now();
  pipelineLog(`Transcrição: extraindo áudio de vídeo ${mb(video.size)}`);
  let wav: Blob;
  try {
    wav = isDesktopInstallation() ? await extractWavLocal(video, signal) : await extractWav(video);
  } catch (e) {
    pipelineLog(`Transcrição: falha ao extrair áudio — ${e instanceof Error ? e.message.split("\n")[0] : "erro"}`);
    throw e;
  }
  pipelineLog(`Transcrição: áudio pronto ${mb(wav.size)} em ${Math.round((Date.now() - started) / 1000)}s`);
  const bytes = new Uint8Array(await wav.arrayBuffer());
  const pcm = wavPcm(bytes), chunkBytes = 16000 * 2 * 60; // one-minute chunks: bounded requests and visible listening progress
  if (pcm.length < 16000 * 2) throw new Error("O vídeo não tem áudio suficiente para transcrever.");
  const result: Segmento[] = [];
  for (let start = 0; start < pcm.length; start += chunkBytes) {
    signal?.throwIfAborted();
    // A tail under 2s is merged into this chunk: OpenAI rejects very short audio with 400.
    const end = pcm.length - (start + chunkBytes) < 16000 * 2 * 2 ? pcm.length : start + chunkBytes;
    const data = pcm.slice(start, end);
    const header = wavHeader(data.length);
    const fd = new FormData(); fd.append('file', new Blob([header, data], { type: 'audio/wav' }), 'audio.wav'); fd.append('projectId', projectId);
    if (onSegments) fd.append('words', 'true');
    const offset = start / 32000;
    const total = Math.ceil(pcm.length / chunkBytes), part = start / chunkBytes + 1;
    pipelineLog(`Transcrição: enviando minuto ${part}/${total}`);
    let segments: Segmento[] = [];
    for (let attempt = 1; ; attempt++) {
      try { segments = await transcribeAudio({ data: fd }); break; }
      catch (e) {
        const msg = e instanceof Error ? e.message : "erro";
        pipelineLog(`Transcrição: falha no minuto ${part}/${total} (tentativa ${attempt}/4) — ${msg}`);
        if (attempt >= 4 || signal?.aborted || !/fetch failed|failed to fetch|network|conex|503|502|504|tempo/i.test(msg)) throw new Error(/fetch failed|failed to fetch/i.test(msg) ? `A conexão caiu ao transcrever o minuto ${part}/${total}. Confira a internet e clique em Continuar.` : msg);
        await new Promise(r => setTimeout(r, 2000 * attempt));
      }
    }
    signal?.throwIfAborted();
    result.push(...segments.map(s => ({ ...s, inicio: s.inicio + offset, fim: s.fim + offset })));
    onSegments?.([...result]);
    if (end === pcm.length) break;
  }
  pipelineLog(`Transcrição concluída: ${result.length} trechos em ${Math.round((Date.now() - started) / 1000)}s`);
  return result;
}
