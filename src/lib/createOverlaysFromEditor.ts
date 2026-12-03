import { finalizeVideo } from './finalizeVideo';
import { getOrCreateEditor, saveEditor, type EditorProject } from './editor';
import { saveOverlay, type OverlayProject } from './overlays';
import { runOverlayPipeline } from './overlayPipeline';
import { pipelineLog } from './pipelineLog';

/** One "Criar overlays" flow for preview and editor: apply the reviewed edits, then generate and sync the effects track. */
export async function createOverlaysFromEditor(editor: EditorProject, input: OverlayProject, update: (p: OverlayProject) => void, signal: AbortSignal, hooks: { onProgress?: (n: number) => void; onFinalized?: (e: EditorProject) => void } = {}) {
  pipelineLog(`Criar overlays: início (${input.id.slice(0, 8)})`);
  await saveEditor(editor);
  const completed = await finalizeVideo(editor, input, signal, n => hooks.onProgress?.(n));
  hooks.onFinalized?.(completed.editor);
  Object.assign(input, completed.overlay, { awaitingReview: false, cortesAutomaticos: false });
  await saveOverlay(input, undefined, { motivo: "criar overlays a partir do editor" }); await runOverlayPipeline(input, update, signal);
  if (input.status === 'erro') throw new Error(input.log.at(-1)?.msg ?? 'Não foi possível criar overlays.');
  if (input.status !== 'pronto') return null;
  const generated = await getOrCreateEditor('overlay', input.id, true);
  const synced = { ...completed.editor, tracks: completed.editor.tracks.map(t => t.tipo === 'efeitos' ? generated.tracks.find(g => g.tipo === 'efeitos') ?? t : t) };
  await saveEditor(synced);
  return synced;
}
