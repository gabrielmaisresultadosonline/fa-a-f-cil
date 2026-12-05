import { renderFetch } from "./renderAuth";
import { assemblyCuts } from './videoTransitions';
import { servidorUrl } from "./serverRender";
import { adoptSavedOverlays, overlayCount, restoreStoredOverlays, saveOverlay, type OverlayProject } from "./overlays";
import { saveEditor, type EditorProject } from "./editor";
import { videoAssembly, retimeVideoSpeech, retimeOverlays } from "./videoEdits";
import { isNeutral, normalizeEffects, sameEffects, type VideoEffects } from "./videoEffects";
import { createId } from "./uuid";
import { mb, pipelineLog } from "./pipelineLog";

interface Cut { inicio: number; fim: number; speed: number }
interface Assembled { video: Blob; duracao: number; durations: number[] }

/** Empty or non-JSON replies (local service restarted or out of memory) become a clear message instead of "Unexpected end of JSON input". */
async function readJson(response: Response, step: string): Promise<Record<string, unknown>> {
  const text = await response.text();
  try { return text ? JSON.parse(text) : {}; } catch { /* handled below */ }
  pipelineLog(`Montagem: resposta inválida ao ${step} (${response.status})`);
  return { erro: `O serviço local de vídeo parou ao ${step} (código ${response.status}). Rode o ATUALIZAR e tente de novo; o original foi preservado.` };
}

/** One local FFmpeg assembly through the render server; resolves only with the complete MP4. */
async function assemble(source: Blob, cuts: Cut[], effects: VideoEffects | undefined, signal: AbortSignal, onProgress: (n: number) => void, onStage?: (stage: string) => void): Promise<Assembled> {
  // Plan line + raw video: the local server streams it to disk instead of parsing a multi-GB form in memory.
  const body = new Blob([JSON.stringify({ cuts, ...(effects ? { effects } : {}) }) + "\n", source], { type: "application/octet-stream" });
  pipelineLog(`Montagem: enviando vídeo ${mb(source.size)} com ${cuts.length} trechos${effects ? " e efeitos" : ""}`);
  onStage?.('Enviando vídeo para edição');
  const response = await renderFetch(`${servidorUrl()}/media/autocut`, { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body, signal });
  const start = (await readJson(response, "enviar o vídeo")) as { tarefa?: string; erro?: string };
  if (!response.ok || !start.tarefa) { pipelineLog(`Montagem: recusada (${response.status}) ${start.erro ?? ""}`); throw new Error(start.erro ?? "Não foi possível aplicar a edição."); }
  pipelineLog("Montagem: vídeo recebido pelo servidor local; cortando");
  let lastLogged = -1;
  const url = `${servidorUrl()}/media/autocut/${start.tarefa}`;
  const cancel = () => { void renderFetch(url, { method: "DELETE" }).catch(() => {}); };
  signal.addEventListener("abort", cancel, { once: true });
  if (signal.aborted) cancel();
  try {
    for (;;) {
      signal.throwIfAborted();
      const status = await renderFetch(url, { signal });
      const data = (await readJson(status, "acompanhar a edição")) as { fase: string; progresso: number; erro?: string; duracao?: number; durations?: number[] };
      if (!status.ok || data.erro) { pipelineLog(`Montagem: falha — ${data.erro ?? status.status}`); throw new Error(data.erro ?? "Não foi possível montar o vídeo."); }
      const step = Math.floor(data.progresso / 25);
      if (step !== lastLogged) { lastLogged = step; pipelineLog(`Montagem: ${data.fase} ${Math.round(data.progresso)}%`); }
      onProgress(Math.min(100, data.progresso));
      onStage?.(data.fase === 'concluido' ? 'Abrindo vídeo editado' : effects ? 'Aplicando efeitos de cor' : 'Montando trechos e animações');
      if (data.fase === "concluido") {
        if (!data.durations || data.durations.length !== cuts.length || data.durations.some((n) => !Number.isFinite(n) || n <= 0) || !data.duracao)
          throw new Error("A montagem não confirmou os tempos.");
        const output = await renderFetch(`${url}/video`, { signal });
        if (!output.ok) throw new Error("Não foi possível abrir o vídeo montado.");
        pipelineLog("Montagem: baixando vídeo editado");
        const video = await output.blob();
        pipelineLog(`Montagem: vídeo editado recebido ${mb(video.size)}, ${data.duracao.toFixed(1)}s`);
        signal.throwIfAborted();
        return { video, duracao: data.duracao, durations: data.durations };
      }
      await new Promise((resolve) => setTimeout(resolve, 700));
    }
  } finally {
    signal.removeEventListener("abort", cancel);
  }
}

/** Bake only completed local edits; generation and rendering consume this same saved MP4. */
/** Color effects stay a live preview while editing; pass bakeEffects only right before the final render. */
export async function finalizeVideo(editor: EditorProject, p: OverlayProject, signal: AbortSignal, onProgress: (n: number) => void, opts: { bakeEffects?: boolean; onStage?: (stage: string) => void } = {}) {
  signal.throwIfAborted();
  const cutPending = !!editor.videoDirty;
  const look = opts.bakeEffects ? normalizeEffects(editor.efeitosVideo) : normalizeEffects(undefined);
  const lookPending = opts.bakeEffects ? !sameEffects(look, editor.efeitosAplicados) : false;
  if (!cutPending && !lookPending) return { editor, overlay: p };
  const withLook = !isNeutral(look);
  const cutShare = withLook ? 60 : 95;
  // Looks are always applied to the unfiltered video so they never stack.
  let base = p.videoSemEfeitos ?? p.video;
  let next: OverlayProject = { ...p };
  let updated: EditorProject = { ...editor };
  if (cutPending) {
    // The editor may hold an older copy: retime the freshest list (live or saved), never an empty/stale one.
    const fresh: OverlayProject = { ...p, overlays: p.overlays };
    await restoreStoredOverlays(fresh); await adoptSavedOverlays(fresh);
    pipelineLog(`Overlay ${p.id.slice(0, 8)}: corte no editor · overlays antes do corte ${overlayCount(fresh.overlays)} (editor tinha ${overlayCount(p.overlays)})`);
    p = { ...p, overlays: fresh.overlays };
    const parts = videoAssembly(editor);
    if (!parts.length) throw new Error("Não há trechos de vídeo.");
    const cut = await assemble(base, assemblyCuts(editor), undefined, signal, (n) => onProgress(Math.min(cutShare, (n * cutShare) / 100)), opts.onStage);
    base = cut.video;
    next = {
      ...next,
      originalVideo: p.originalVideo ?? p.video,
      originalDuration: p.originalDuration ?? p.duracao,
      originalTranscricao: p.originalTranscricao ?? p.transcricao ?? [],
      duracao: cut.duracao,
      transcricao: retimeVideoSpeech(p.transcricao ?? [], parts, cut.durations),
      // Overlays already created are never discarded: they follow the new timeline.
      ...(() => {
        const kept = retimeOverlays(p.overlays, parts, cut.durations);
        if (p.status === "pronto" && kept.length) return { overlays: kept, awaitingReview: false, status: "pronto" as const };
        // Partially created overlays also survive; generation later continues only the pending ones.
        if (kept.some((o) => o.html)) return { overlays: kept, awaitingReview: false, status: "rascunho" as const };
        return { overlays: [], awaitingReview: true, status: "rascunho" as const };
      })(),
      cutRanges: [],
    };
    let index = 0, elapsed = 0;
    updated = {
      ...updated,
      videoDirty: false,
      duracao: cut.duracao,
      tracks: editor.tracks.map((t) => t.tipo === "video" && !t.originalVideo ? {
        ...t,
        clips: t.clips.map((c) => {
          const durations = cut.durations.slice(index, index + (c.videoParts?.length ?? 1));
          index += c.videoParts?.length ?? 1;
          const duracao = durations.reduce((n, d) => n + d, 0), offset = elapsed;
          elapsed += duracao;
          // Transitions are now in the pixels; clearing them keeps a later assembly from applying them twice.
          const { transicaoEntrada: _in, transicaoSaida: _out, ...clean } = c;
          return { ...clean, inicio: offset, offset, duracao, sourceDuration: cut.duracao, videoParts: [{ offset, duration: duracao, speed: 1 }] };
        }),
      } : t),
    };
  }
  let video = base;
  if (withLook) {
    const styled = await assemble(base, [{ inicio: 0, fim: next.duracao, speed: 1 }], look, signal, (n) => onProgress(Math.min(95, cutPending ? cutShare + (n * (95 - cutShare)) / 100 : (n * 95) / 100)), opts.onStage);
    video = styled.video;
  }
  const { videoSemEfeitos: _previous, ...rest } = next;
  // A look changes pixels, not the timeline. Keep its revision so reopening the editor
  // cannot rebuild tracks or invalidate overlays; only real cuts/speed changes do that.
  next = { ...rest, ...(withLook ? { videoSemEfeitos: base } : {}), video, ...(cutPending ? { videoRevision: createId() } : {}) };
  updated = { ...updated, efeitosAplicados: look, ...(next.videoRevision ? { videoRevision: next.videoRevision } : {}) };
  pipelineLog(`Salvando vídeo editado ${mb(video.size)}${cutPending ? " com nova linha do tempo" : "; overlays preservados"}`);
  signal.throwIfAborted();
  opts.onStage?.('Salvando vídeo e camadas');
  await saveOverlay(next, undefined, cutPending ? { motivo: "vídeo cortado no editor", remover: "corte" } : { motivo: "efeitos de cor aplicados" });
  await saveEditor(updated);
  pipelineLog("Vídeo editado salvo");
  onProgress(100);
  return { editor: updated, overlay: next };
}
