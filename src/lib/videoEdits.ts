import { createId } from "./uuid";
import type { EditorClip, EditorProject } from "./editor";
import type { Segmento } from "./overlays";

export interface VideoPart {
  offset: number;
  duration: number;
  speed: number;
}
export const videoParts = (clip: EditorClip): VideoPart[] =>
  clip.videoParts ?? [{ offset: clip.offset, duration: clip.duracao, speed: 1 }];
export const partLength = (part: VideoPart) => part.duration / part.speed;
export function videoClips(project: EditorProject) {
  return project.tracks.find((t) => t.tipo === "video" && !t.originalVideo)?.clips ?? [];
}
export function videoAssembly(project: EditorProject) {
  return [...videoClips(project)].sort((a, b) => a.inicio - b.inicio).flatMap(videoParts);
}
export function videoPoint(project: EditorProject, time: number) {
  let elapsed = 0;
  for (const clip of videoClips(project))
    for (const part of videoParts(clip)) {
      const end = elapsed + partLength(part);
      if (time < end)
        return {
          source: part.offset + Math.max(0, time - elapsed) * part.speed,
          speed: part.speed,
          clip,
        };
      elapsed = end;
    }
  const clip = videoClips(project).at(-1),
    part = clip ? videoParts(clip).at(-1) : undefined;
  return { source: part ? part.offset + part.duration : time, speed: part?.speed ?? 1, clip };
}
function repack(project: EditorProject, clips: EditorClip[]): EditorProject {
  let elapsed = 0;
  const packed = clips.map((c) => {
    const duracao = videoParts(c).reduce((n, p) => n + partLength(p), 0);
    const result = { ...c, inicio: elapsed, duracao };
    elapsed += duracao;
    return result;
  });
  return {
    ...project,
    duracao: elapsed,
    videoDirty: true,
    tracks: project.tracks.map((t) =>
      t.tipo === "video" && !t.originalVideo ? { ...t, clips: packed } : t,
    ),
  };
}
export function speedVideo(project: EditorProject, ids: string[], speed: number) {
  if (!Number.isFinite(speed) || speed < 0.25 || speed > 4)
    throw new Error("Escolha velocidade entre 0,25× e 4×.");
  return repack(
    project,
    videoClips(project).map((c) =>
      ids.includes(c.id) ? { ...c, videoParts: videoParts(c).map((p) => ({ ...p, speed })) } : c,
    ),
  );
}
export function sliceVideoParts(parts: VideoPart[], from: number, to: number) {
  let elapsed = 0;
  const result: VideoPart[] = [];
  for (const p of parts) {
    const end = elapsed + partLength(p),
      a = Math.max(from, elapsed),
      b = Math.min(to, end);
    if (b > a)
      result.push({
        ...p,
        offset: p.offset + (a - elapsed) * p.speed,
        duration: (b - a) * p.speed,
      });
    elapsed = end;
  }
  return result;
}
export function splitVideo(project: EditorProject, id: string, time: number) {
  const c = videoClips(project).find((c) => c.id === id);
  if (!c) return project;
  const at = time - c.inicio;
  if (at < 0.05 || at > c.duracao - 0.05) return project;
  return repack(
    project,
    videoClips(project).flatMap((x) =>
      x.id === id
        ? (({ transicaoEntrada, transicaoSaida, ...base }) => [
            // The entry animation stays on the first half, the exit on the second.
            { ...base, ...(transicaoEntrada ? { transicaoEntrada } : {}), videoParts: sliceVideoParts(videoParts(x), 0, at) },
            {
              ...base,
              ...(transicaoSaida ? { transicaoSaida } : {}),
              id: createId(),
              nome: `${x.nome} (2)`,
              videoParts: sliceVideoParts(videoParts(x), at, x.duracao),
            },
          ])(x)
        : [x],
    ),
  );
}
export function trimVideo(
  project: EditorProject,
  id: string,
  edge: "inicio" | "fim",
  time: number,
) {
  return repack(
    project,
    videoClips(project).map((c) => {
      if (c.id !== id) return c;
      const at = Math.max(0, Math.min(c.duracao, time - c.inicio));
      return {
        ...c,
        videoParts: sliceVideoParts(
          videoParts(c),
          edge === "inicio" ? Math.min(at, c.duracao - 0.1) : 0,
          edge === "fim" ? Math.max(0.1, at) : c.duracao,
        ),
      };
    }),
  );
}
export function deleteVideo(project: EditorProject, ids: string[]) {
  const clips = videoClips(project).filter((c) => !ids.includes(c.id));
  if (!clips.length) throw new Error("Mantenha pelo menos um trecho de vídeo.");
  return repack(project, clips);
}
export function duplicateVideo(project: EditorProject, ids: string[]) {
  const clips = videoClips(project);
  const selected = new Set(ids);
  if (!clips.some((clip) => selected.has(clip.id))) throw new Error("Selecione pelo menos um trecho de vídeo.");
  return repack(
    project,
    clips.flatMap((clip) => selected.has(clip.id)
      ? [clip, { ...clip, id: createId(), nome: `${clip.nome} (cópia)`, videoParts: videoParts(clip).map((part) => ({ ...part })) }]
      : [clip]),
  );
}

export function compactVideo(project: EditorProject, ids: string[]) {
  const clips = videoClips(project),
    selected = clips.filter((c) => ids.includes(c.id)),
    first = selected[0];
  if (!first || selected.length < 2) throw new Error("Selecione pelo menos dois trechos.");
  const indices = selected.map((c) => clips.indexOf(c));
  if (indices.some((n, i) => i > 0 && n !== (indices[i - 1] ?? 0) + 1))
    throw new Error("Selecione trechos consecutivos para manter a ordem da fala.");
  return repack(
    project,
    clips.flatMap((c) =>
      c.id === first.id
        ? [{ ...first, nome: "Trechos compactados", videoParts: selected.flatMap(videoParts) }]
        : ids.includes(c.id)
          ? []
          : [c],
    ),
  );
}
export function retimeVideoSpeech(
  segments: Segmento[],
  parts: VideoPart[],
  durations?: number[],
): Segmento[] {
  let elapsed = 0;
  const result: Segmento[] = [];
  for (const [i, p] of parts.entries()) {
    for (const s of segments) {
      const a = Math.max(s.inicio, p.offset),
        b = Math.min(s.fim, p.offset + p.duration);
      if (b > a) {
        const inicio = elapsed + (a - p.offset) / p.speed,
          fim = elapsed + (b - p.offset) / p.speed,
          previous = result.at(-1);
        if (previous && previous.texto === s.texto && Math.abs(previous.fim - inicio) < 0.1)
          previous.fim = fim;
        else result.push({ ...s, inicio, fim });
      }
    }
    elapsed += durations?.[i] ?? partLength(p);
  }
  return result;
}

/** Keeps already-created overlays after a cut: each one follows the kept part it overlaps most; overlays whose speech was cut out are dropped. */
export function retimeOverlays<T extends { inicio: number; fim: number }>(overlays: T[], parts: VideoPart[], durations?: number[]): T[] {
  const starts: number[] = []; let elapsed = 0;
  for (const [i, p] of parts.entries()) { starts.push(elapsed); elapsed += durations?.[i] ?? partLength(p); }
  return overlays.flatMap((o) => {
    let best = -1, overlap = 0;
    parts.forEach((p, i) => { const n = Math.min(o.fim, p.offset + p.duration) - Math.max(o.inicio, p.offset); if (n > overlap) { overlap = n; best = i; } });
    if (best < 0 || overlap < 0.3) return [];
    const p = parts[best]!, a = Math.max(o.inicio, p.offset), b = Math.min(o.fim, p.offset + p.duration);
    return [{ ...o, inicio: starts[best]! + (a - p.offset) / p.speed, fim: starts[best]! + (b - p.offset) / p.speed }];
  });
}

/** Undoes a cut: joins a video piece back with its neighbour, keeping every source part and speed. */
export function joinVideo(project: EditorProject, id: string, dir: "anterior" | "proximo") {
  const clips = [...videoClips(project)].sort((a, b) => a.inicio - b.inicio);
  const i = clips.findIndex((c) => c.id === id), j = dir === "anterior" ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= clips.length) throw new Error(dir === "anterior" ? "Não há trecho antes deste para juntar." : "Não há trecho depois deste para juntar.");
  const [a, b] = i < j ? [clips[i]!, clips[j]!] : [clips[j]!, clips[i]!];
  const merged = { ...a, nome: a.nome.replace(/ \(2\)$/, ""), videoParts: [...videoParts(a), ...videoParts(b)] };
  return repack(project, clips.flatMap((c) => (c.id === b.id ? [] : c.id === a.id ? [merged] : [c])));
}
