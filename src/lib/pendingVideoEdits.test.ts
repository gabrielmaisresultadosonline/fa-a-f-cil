import { expect, it } from 'vitest';
import { discardPendingVideoEdits } from './pendingVideoEdits';
import type { EditorProject } from './editor';
import type { OverlayProject } from './overlays';

const clip = { id: 'c', assetId: 'p', nome: 'Trecho cortado', inicio: 0, offset: 2, duracao: 4, sourceDuration: 12, volume: 0.8, grave: 0, agudo: 0, videoParts: [{ offset: 2, duration: 8, speed: 2 }] };
const audio = { id: 'a', tipo: 'audio' as const, nome: 'Narração IA', volume: 1, grave: 0, agudo: 0, mudo: false, clips: [{ ...clip, id: 'audio', blob: new Blob(['audio']) }] };
const editor: EditorProject = { id: 'e', modulo: 'overlay', alvoId: 'p', nome: 'Teste', largura: 320, altura: 180, duracao: 4, criadoEm: 1, atualizadoEm: 1, videoDirty: true, tracks: [{ ...audio, id: 'v', tipo: 'video', nome: 'Vídeo', clips: [clip] }, audio] };
const overlay: OverlayProject = { id: 'p', nome: 'Teste', criadoEm: 1, atualizadoEm: 1, largura: 320, altura: 180, duracao: 12, video: new Blob(['saved-video']), sons: false, status: 'pronto', log: [], overlays: [{ id: 'o', inicio: 0, fim: 3, tipo: 'titulo', texto: 'Pronto', posicao: 'centro', descricao: '', camera: '', html: '<html>ok</html>' }] };

it('discard restores the complete saved video and unlocks overlays without regenerating or mutating them', () => {
  const result = discardPendingVideoEdits(editor, overlay);
  expect(result.videoDirty).toBe(false);
  expect(result.duracao).toBe(12);
  expect(result.tracks[0]?.clips[0]?.videoParts).toEqual([{ offset: 0, duration: 12, speed: 1 }]);
  expect(result.tracks[0]?.clips[0]?.duracao).toBe(12);
  expect(overlay.overlays[0]?.html).toBe('<html>ok</html>');
  expect(editor.videoDirty).toBe(true);
  expect(editor.tracks[0]?.clips[0]?.offset).toBe(2);
});

it('discard preserves separate audio, narration and original comparison tracks', () => {
  const original = { ...editor.tracks[0], ...audio, id: 'original', tipo: 'video' as const, originalVideo: true, oculto: true };
  const result = discardPendingVideoEdits({ ...editor, tracks: [...editor.tracks, original] }, overlay);
  expect(result.tracks[1]).toBe(audio);
  expect(result.tracks[2]).toBe(original);
  expect(result.tracks[1]?.clips[0]?.blob).toBe(audio.clips[0]?.blob);
});