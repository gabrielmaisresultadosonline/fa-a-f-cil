import { saveCloud, getCloud, getCloudJson, deleteCloud, listCloudMetadata, type LoadProgress } from "./cloudRepository";
import { adoptFinished, protectFinished } from "./overlayMerge";
import { pipelineLog } from "./pipelineLog";
import { activeOverlay, forgetOverlay, rememberOverlay } from './overlayProduction';
import type { Som } from "./sfx";

export interface Segmento { inicio: number; fim: number; texto: string }
export interface Overlay { id: string; inicio: number; fim: number; tipo: string; texto: string; posicao: string; modo?: "texto" | "escurecido" | "tela-cheia"; descricao: string; camera: string; sons?: Som[]; html?: string; buscaImagem?: string; gerarComRosto?: string; imagens?: import('./imageSearch').ImageCredit[] }
export interface OverlayProject {
  id: string; nome: string; criadoEm: number; atualizadoEm: number;
  generationDurationMs?: number;
  video: Blob; largura: number; altura: number; duracao: number; sons: boolean; imagens?: boolean; rosto?: boolean;
  transcricao?: Segmento[]; estilo?: string; observacoes?: string; overlays: Overlay[];
  cortesAutomaticos?: boolean;
  awaitingReview?: boolean;
  videoRevision?: string;
  /** Same timeline as `video` before the whole-video look was baked, so looks never stack. */
  videoSemEfeitos?: Blob;
  originalVideo?: Blob; originalDuration?: number; originalTranscricao?: Segmento[];
  cutRanges?: import('./autoCuts').CutRange[];
  cutProgress?: import('./autoCuts').CutProgress;
  status: "rascunho" | "produzindo" | "pronto" | "erro"; log: { t: number; msg: string }[];
}
/** Fills pending overlays (in place) with animations another screen, tab or production already saved. */
async function storedOverlayLists(id: string) {
  const [live, saved] = await Promise.all([
    Promise.resolve().then(() => activeOverlay(id)).then(entry => entry?.value).catch(() => undefined),
    Promise.resolve().then(() => getCloudJson<Pick<OverlayProject, 'overlays'>>("overlay", id)).catch(() => null),
  ]);
  return { live: live?.overlays, saved: saved?.overlays };
}
const tag = (p: Pick<OverlayProject, 'id'>) => `Overlay ${p.id.slice(0, 8)}`;
/** "3/19 prontos" — finished vs planned, the number every overlay log line reports. */
export const overlayCount = (items: Overlay[]) => `${items.filter(item => !!item.html).length}/${items.length} prontos`;
export async function adoptSavedOverlays(p: OverlayProject) {
  if (!p.overlays.some(item => !item.html)) return;
  const { live, saved } = await storedOverlayLists(p.id);
  const merged = adoptFinished(p.overlays, live, saved);
  if (merged !== p.overlays) { pipelineLog(`${tag(p)}: recuperados ${merged.filter(o => o.html).length - p.overlays.filter(o => o.html).length} overlays prontos de outra tela/cópia salva (${overlayCount(merged)})`); p.overlays = merged; }
}
/** An empty in-memory list never triggers a new plan while a stored list exists. */
export async function restoreStoredOverlays(p: OverlayProject) {
  if (p.overlays.length) return false;
  const { live, saved } = await storedOverlayLists(p.id);
  const source = [live, saved].find(list => list?.some(item => item.html)) ?? [live, saved].find(list => list?.length);
  if (!source?.length) return false;
  p.overlays = source.map(item => ({ ...item }));
  pipelineLog(`${tag(p)}: PROTEGIDO — lista vazia em memória; ${overlayCount(p.overlays)} recuperados da cópia salva, nada foi replanejado`);
  return true;
}
export interface SaveOverlayOptions {
  /** Why this save happens; written to the live logs. */
  motivo?: string;
  /** Finished overlays this save may drop: ids the customer deleted, or "corte" after a real cut retimed the list. */
  remover?: "corte" | string[];
}
export async function saveOverlay(p: OverlayProject, onUpload?: (percent: number) => void, opts: SaveOverlayOptions = {}) {
  const before = overlayCount(p.overlays);
  const { live, saved } = await storedOverlayLists(p.id);
  // A stale copy may never overwrite finished animations with an empty slot.
  const adopted = adoptFinished(p.overlays, live, saved);
  if (adopted !== p.overlays) { pipelineLog(`${tag(p)}: recuperados ${adopted.filter(o => o.html).length - p.overlays.filter(o => o.html).length} overlays prontos de outra tela/cópia salva (${overlayCount(adopted)})`); p.overlays = adopted; }
  const guard = protectFinished(p.overlays, [live, saved], opts.remover ?? []);
  if (guard.restored) {
    pipelineLog(`${tag(p)}: PROTEGIDO — salvamento (${opts.motivo ?? 'sem motivo'}) com ${before} apagaria ${guard.lost.length} overlays prontos; lista salva mantida (${overlayCount(guard.overlays)})`);
    p.overlays = guard.overlays;
  } else if (guard.lost.length) {
    pipelineLog(`${tag(p)}: AVISO — salvamento (${opts.motivo ?? 'sem motivo'}) não contém ${guard.lost.length} overlays prontos salvos antes (ids ${guard.lost.map(o => o.id.slice(0, 6)).join(',')})`);
  }
  const removed = opts.remover && opts.remover !== 'corte' ? ` · excluídos ${opts.remover.length}` : opts.remover === 'corte' ? ' · após corte' : '';
  p.atualizadoEm = Date.now();
  // saveGuard: a newer stamp tells the database this is a current client, not a stale old tab.
  try { await saveCloud("overlay",p.id,p.nome,{ ...p, saveGuard: Date.now() },onUpload); }
  catch (e) { pipelineLog(`${tag(p)}: ERRO ao salvar (${opts.motivo ?? 'sem motivo'}) — ${e instanceof Error ? e.message : 'desconhecido'}`); throw e; }
  pipelineLog(`${tag(p)}: salvo ${overlayCount(p.overlays)} · status ${p.status}${removed} · ${opts.motivo ?? 'sem motivo'} · antes salvo ${saved ? overlayCount(saved) : 'nenhum'}`);
  // A completed save is authoritative even after the production task leaves its busy state.
  await rememberOverlay(p).catch(() => {});
}
export async function getOverlay(id: string, onProgress?: (p: LoadProgress) => void) {
  const active = await activeOverlay(id);
  const p = active ? { ...active.value } : await getCloud<OverlayProject>("overlay",id,onProgress);
  if (p) pipelineLog(`${tag(p)}: aberto da ${active ? 'memória desta aba' : 'cópia salva'} · ${overlayCount(p.overlays)} · status ${p.status}`);
  return p;
}
export async function deleteOverlay(id: string) { await deleteCloud("overlay",id); await forgetOverlay(id).catch(() => {}); }
export async function listOverlays() {
  return listCloudMetadata<OverlaySummary>("overlay");
}
export type OverlaySummary = Pick<OverlayProject, 'id' | 'nome' | 'atualizadoEm' | 'criadoEm' | 'duracao' | 'status' | 'overlays' | 'generationDurationMs'>;
