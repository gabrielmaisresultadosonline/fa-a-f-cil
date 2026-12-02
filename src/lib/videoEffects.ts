/** Whole-video look: previewed with CSS filters and baked by the local FFmpeg assembly. */
export const VIDEO_FILTERS = ["nenhum", "quente", "frio", "pb", "sepia", "vintage"] as const;
export type VideoFilter = (typeof VIDEO_FILTERS)[number];
export interface VideoEffects { brilho: number; contraste: number; saturacao: number; exposicao: number; filtro: VideoFilter }
export const FILTER_LABELS: Record<VideoFilter, string> = { nenhum: "Sem filtro", quente: "Quente", frio: "Frio", pb: "Preto e branco", sepia: "Sépia", vintage: "Vintage" };
export const NEUTRAL_EFFECTS: VideoEffects = { brilho: 0, contraste: 1, saturacao: 1, exposicao: 0, filtro: "nenhum" };
export const EFFECT_LIMITS = { brilho: [-0.5, 0.5], contraste: [0.5, 2], saturacao: [0, 3], exposicao: [-2, 2] } as const;

const clamp = (n: number, [min, max]: readonly [number, number]) => Math.min(max, Math.max(min, Number.isFinite(n) ? n : 0));
export function normalizeEffects(e?: Partial<VideoEffects>): VideoEffects {
  return {
    brilho: clamp(e?.brilho ?? 0, EFFECT_LIMITS.brilho),
    contraste: clamp(e?.contraste ?? 1, EFFECT_LIMITS.contraste),
    saturacao: clamp(e?.saturacao ?? 1, EFFECT_LIMITS.saturacao),
    exposicao: clamp(e?.exposicao ?? 0, EFFECT_LIMITS.exposicao),
    filtro: VIDEO_FILTERS.includes(e?.filtro as VideoFilter) ? (e?.filtro as VideoFilter) : "nenhum",
  };
}
export function sameEffects(a?: Partial<VideoEffects>, b?: Partial<VideoEffects>) {
  const x = normalizeEffects(a), y = normalizeEffects(b);
  return Math.abs(x.brilho - y.brilho) < 0.005 && Math.abs(x.contraste - y.contraste) < 0.005 && Math.abs(x.saturacao - y.saturacao) < 0.005 && Math.abs(x.exposicao - y.exposicao) < 0.005 && x.filtro === y.filtro;
}
export const isNeutral = (e?: Partial<VideoEffects>) => sameEffects(e, NEUTRAL_EFFECTS);

const CSS_FILTERS: Record<VideoFilter, string> = {
  nenhum: "", quente: "sepia(0.25) hue-rotate(-12deg) saturate(1.15)", frio: "hue-rotate(12deg) saturate(1.05) brightness(1.02)",
  pb: "grayscale(1)", sepia: "sepia(1)", vintage: "sepia(0.45) contrast(1.08) saturate(0.85)",
};
/** CSS approximation of the FFmpeg chain, used only for the live preview. */
export function effectsCss(e?: Partial<VideoEffects>) {
  if (isNeutral(e)) return undefined;
  const v = normalizeEffects(e);
  const brightness = (1 + v.brilho) * 2 ** v.exposicao;
  return [`brightness(${brightness.toFixed(3)})`, `contrast(${v.contraste.toFixed(3)})`, `saturate(${v.saturacao.toFixed(3)})`, CSS_FILTERS[v.filtro]].filter(Boolean).join(" ");
}
