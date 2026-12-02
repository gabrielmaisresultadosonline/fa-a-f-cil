import type { Segmento } from "./overlays";
import { transcribeAudio } from "./transcribe.functions";

function encodeWav(data: Float32Array, rate: number) {
  const buf = new ArrayBuffer(44 + data.length * 2); const v = new DataView(buf);
  const w = (o: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, "RIFF"); v.setUint32(4, 36 + data.length * 2, true); w(8, "WAVE"); w(12, "fmt "); v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, "data"); v.setUint32(40, data.length * 2, true);
  for (let i = 0; i < data.length; i++) { const s = Math.max(-1, Math.min(1, data[i] ?? 0)); v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true); }
  return new Blob([buf], { type: "audio/wav" });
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

export async function transcribe(video: Blob, projectId: string, onSegments?: (segments: Segmento[]) => void, signal?: AbortSignal): Promise<Segmento[]> {
  const wav = await extractWav(video);
  const bytes = new Uint8Array(await wav.arrayBuffer());
  const pcm = bytes.subarray(44), chunkBytes = 16000 * 2 * 60; // one-minute chunks: bounded requests and visible listening progress
  const result: Segmento[] = [];
  for (let start = 0; start < pcm.length; start += chunkBytes) {
    signal?.throwIfAborted();
    const data = pcm.slice(start, start + chunkBytes);
    const header = bytes.slice(0, 44), view = new DataView(header.buffer);
    view.setUint32(4, 36 + data.length, true); view.setUint32(40, data.length, true);
    const fd = new FormData(); fd.append('file', new Blob([header, data], { type: 'audio/wav' }), 'audio.wav'); fd.append('projectId', projectId);
    if (onSegments) fd.append('words', 'true');
    const offset = start / 32000;
    const segments = await transcribeAudio({ data: fd });
    signal?.throwIfAborted();
    result.push(...segments.map(s => ({ ...s, inicio: s.inicio + offset, fim: s.fim + offset })));
    onSegments?.([...result]);
  }
  return result;
}
