import { createId } from "./uuid";
import type { EditorClip, EditorProject } from "./editor";
import { deleteVideo, duplicateVideo, videoClips } from "./videoEdits";

/**
 * Moves every selected audio clip by the same amount while preserving their spacing.
 * Video pieces keep their ripple order and therefore are not moved independently.
 */
export function moveClipsBy(project: EditorProject, ids: string[], delta: number): EditorProject {
  if (!Number.isFinite(delta) || !ids.length) return project;
  const selected = new Set(ids);
  const movable = project.tracks
    .filter((track) => track.tipo !== "video" && !track.originalVideo)
    .flatMap((track) => track.clips)
    .filter((clip) => selected.has(clip.id));
  if (!movable.length) return project;

  const firstStart = Math.min(...movable.map((clip) => clip.inicio));
  const lastEnd = Math.max(...movable.map((clip) => clip.inicio + clip.duracao));
  const movement = Math.max(-firstStart, Math.min(delta, project.duracao - lastEnd));
  if (Math.abs(movement) < 0.000001) return project;

  return {
    ...project,
    tracks: project.tracks.map((track) =>
      track.tipo === "video" || track.originalVideo
        ? track
        : {
            ...track,
            clips: track.clips.map((clip) =>
              selected.has(clip.id) ? { ...clip, inicio: clip.inicio + movement } : clip,
            ),
          },
    ),
  };
}

/** Duplicates selected pieces in their own tracks and selects the copies for immediate editing. */
export function duplicateSelectedClips(project: EditorProject, ids: string[]): { project: EditorProject; ids: string[] } {
  if (!ids.length) return { project, ids: [] };
  const selected = new Set(ids);
  const selectedVideo = videoClips(project).filter((clip) => selected.has(clip.id)).map((clip) => clip.id);
  let next = selectedVideo.length ? duplicateVideo(project, selectedVideo) : project;
  const copies = new Map<string, EditorClip[]>();

  for (const track of project.tracks) {
    if (track.tipo === "video" || track.originalVideo) continue;
    const chosen = track.clips.filter((clip) => selected.has(clip.id)).sort((a, b) => a.inicio - b.inicio);
    if (!chosen.length) continue;
    let cursor = Math.max(...chosen.map((clip) => clip.inicio + clip.duracao));
    const duplicated = chosen.map((clip) => {
      const copy = { ...clip, id: createId(), nome: `${clip.nome} (cópia)`, inicio: cursor };
      cursor += clip.duracao;
      return copy;
    });
    if (cursor > next.duracao + 0.000001) {
      throw new Error(`Não há espaço depois da seleção em ${track.nome}. Mova os trechos ou libere espaço antes de duplicar.`);
    }
    copies.set(track.id, duplicated);
  }

  next = {
    ...next,
    tracks: next.tracks.map((track) => {
      const addition = copies.get(track.id);
      return addition ? { ...track, clips: [...track.clips, ...addition] } : track;
    }),
  };
  const originalIds = new Set(project.tracks.flatMap((track) => track.clips.map((clip) => clip.id)));
  return { project: next, ids: next.tracks.flatMap((track) => track.clips).filter((clip) => !originalIds.has(clip.id)).map((clip) => clip.id) };
}

/** Deletes a mixed selection in one undoable step, always keeping at least one video piece. */
export function deleteSelectedClips(project: EditorProject, ids: string[]): EditorProject {
  if (!ids.length) return project;
  const selected = new Set(ids);
  const selectedVideo = videoClips(project)
    .filter((clip) => selected.has(clip.id))
    .map((clip) => clip.id);
  const next = selectedVideo.length ? deleteVideo(project, selectedVideo) : project;
  return {
    ...next,
    tracks: next.tracks.map((track) =>
      track.tipo === "video"
        ? track
        : { ...track, clips: track.clips.filter((clip) => !selected.has(clip.id)) },
    ),
  };
}
