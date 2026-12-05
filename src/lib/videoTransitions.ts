import type { CSSProperties } from "react";
import type { EditorClip, EditorProject } from "./editor";
import { videoClips, videoParts } from "./videoEdits";

/** Entry/exit animations for video pieces. IDs are shared with render-server/transitions.mjs. */
export const TRANSITIONS = [
  { id: "dissolver", nome: "Dissolver" },
  { id: "branco", nome: "Dissolver no branco" },
  { id: "flash", nome: "Flash" },
  { id: "zoom_in", nome: "Zoom aproximar" },
  { id: "zoom_suave", nome: "Zoom + dissolver" },
  { id: "deslizar_esquerda", nome: "Deslizar da esquerda" },
  { id: "deslizar_direita", nome: "Deslizar da direita" },
  { id: "deslizar_cima", nome: "Deslizar de cima" },
  { id: "deslizar_baixo", nome: "Deslizar de baixo" },
  { id: "girar", nome: "Girar" },
] as const;
export type TransitionId = (typeof TRANSITIONS)[number]["id"];
export type TransitionEdge = "entrada" | "saida";
export const isTransition = (v: unknown): v is TransitionId => TRANSITIONS.some((t) => t.id === v);

/** Seconds the animation lasts, never more than half the piece. */
export function transitionLength(id: TransitionId, pieceDuration: number) {
  return Math.max(0.05, Math.min(id === "flash" ? 0.3 : 0.8, pieceDuration / 2));
}

/** 1 = fully "hidden" state of the animation, 0 = normal picture. */
export function transitionAmount(clip: Pick<EditorClip, "duracao" | "transicaoEntrada" | "transicaoSaida">, local: number): { id: TransitionId; amount: number; edge: TransitionEdge } | null {
  const inId = clip.transicaoEntrada, outId = clip.transicaoSaida;
  if (inId) { const T = transitionLength(inId, clip.duracao); if (local < T) return { id: inId, amount: Math.max(0, 1 - local / T), edge: "entrada" }; }
  if (outId) { const T = transitionLength(outId, clip.duracao), start = clip.duracao - T; if (local > start) return { id: outId, amount: Math.min(1, (local - start) / T), edge: "saida" }; }
  return null;
}

/** Live CSS approximation for the preview; the final MP4 is baked by FFmpeg. */
export function transitionCss(id: TransitionId, a: number, edge: TransitionEdge = "entrada"): { layer: CSSProperties; white: number } {
  const dir = edge === "entrada" ? 1 : -1;
  switch (id) {
    case "dissolver": return { layer: { opacity: 1 - a }, white: 0 };
    case "branco": case "flash": return { layer: {}, white: a };
    case "zoom_in": return { layer: { transform: `scale(${1 + 0.3 * a})` }, white: 0 };
    case "zoom_suave": return { layer: { transform: `scale(${1 + 0.3 * a})`, opacity: 1 - a }, white: 0 };
    case "deslizar_esquerda": return { layer: { transform: `translateX(${-100 * a * dir}%)` }, white: 0 };
    case "deslizar_direita": return { layer: { transform: `translateX(${100 * a * dir}%)` }, white: 0 };
    case "deslizar_cima": return { layer: { transform: `translateY(${-100 * a * dir}%)` }, white: 0 };
    case "deslizar_baixo": return { layer: { transform: `translateY(${100 * a * dir}%)` }, white: 0 };
    case "girar": return { layer: { transform: `rotate(${90 * a}deg) scale(${1 - 0.5 * a})`, opacity: 1 - a }, white: 0 };
  }
}

/** Set or clear one edge; the video must be re-assembled so the export bakes it. */
export function setClipTransition(project: EditorProject, clipId: string, edge: TransitionEdge, id: TransitionId | null): EditorProject {
  const key = edge === "entrada" ? "transicaoEntrada" : "transicaoSaida";
  return {
    ...project, videoDirty: true,
    tracks: project.tracks.map((t) => t.tipo !== "video" || t.originalVideo ? t : { ...t, clips: t.clips.map((c) => {
      if (c.id !== clipId) return c;
      const { [key]: _old, ...rest } = c;
      return id ? { ...rest, [key]: id } : rest;
    }) }),
  };
}

/** Assembly plan: entry on a piece's first part, exit on its last part. */
export function assemblyCuts(project: EditorProject) {
  return [...videoClips(project)].sort((a, b) => a.inicio - b.inicio).flatMap((clip) => {
    const parts = videoParts(clip);
    return parts.map((part, i) => ({
      inicio: part.offset, fim: part.offset + part.duration, speed: part.speed,
      ...(i === 0 && clip.transicaoEntrada ? { entrada: clip.transicaoEntrada } : {}),
      ...(i === parts.length - 1 && clip.transicaoSaida ? { saida: clip.transicaoSaida } : {}),
    }));
  });
}
