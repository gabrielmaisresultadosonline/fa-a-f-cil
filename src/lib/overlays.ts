import { saveCloud, getCloud, deleteCloud, listCloudMetadata, type LoadProgress } from "./cloudRepository";
import { activeOverlay, forgetOverlay, rememberOverlay } from './overlayProduction';
import type { Som } from "./sfx";

export interface Segmento { inicio: number; fim: number; texto: string }
export interface Overlay { id: string; inicio: number; fim: number; tipo: string; texto: string; posicao: string; modo?: "texto" | "escurecido" | "tela-cheia"; descricao: string; camera: string; sons?: Som[]; html?: string; buscaImagem?: string; imagens?: import('./imageSearch').ImageCredit[] }
export interface OverlayProject {
  id: string; nome: string; criadoEm: number; atualizadoEm: number;
  generationDurationMs?: number;
  video: Blob; largura: number; altura: number; duracao: number; sons: boolean; imagens?: boolean;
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
export async function saveOverlay(p: OverlayProject, onUpload?: (percent: number) => void) {
  p.atualizadoEm = Date.now();
  await saveCloud("overlay",p.id,p.nome,p,onUpload);
  // A completed save is authoritative even after the production task leaves its busy state.
  await rememberOverlay(p).catch(() => {});
}
export async function getOverlay(id: string, onProgress?: (p: LoadProgress) => void) { const active = await activeOverlay(id); return active ? { ...active.value } : getCloud<OverlayProject>("overlay",id,onProgress); }
export async function deleteOverlay(id: string) { await deleteCloud("overlay",id); await forgetOverlay(id).catch(() => {}); }
export async function listOverlays() {
  return listCloudMetadata<OverlaySummary>("overlay");
}
export type OverlaySummary = Pick<OverlayProject, 'id' | 'nome' | 'atualizadoEm' | 'criadoEm' | 'duracao' | 'status' | 'overlays' | 'generationDurationMs'>;
