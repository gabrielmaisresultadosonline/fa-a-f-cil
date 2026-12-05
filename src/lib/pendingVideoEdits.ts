import type { EditorProject } from './editor';
import type { OverlayProject } from './overlays';

/** Discard only the unbaked video assembly; keep audio, narration and the saved overlay project. */
export function discardPendingVideoEdits(editor: EditorProject, overlay: OverlayProject): EditorProject {
  return {
    ...editor,
    duracao: overlay.duracao,
    videoDirty: false,
    tracks: editor.tracks.map(track => {
      if (track.tipo !== 'video' || track.originalVideo) return track;
      const first = track.clips[0];
      if (!first) return track;
      const { transicaoEntrada: _in, transicaoSaida: _out, ...clip } = first;
      return { ...track, clips: [{ ...clip, nome: 'Trecho 1', inicio: 0, offset: 0, duracao: overlay.duracao, sourceDuration: overlay.duracao, videoParts: [{ offset: 0, duration: overlay.duracao, speed: 1 }] }] };
    }),
  };
}