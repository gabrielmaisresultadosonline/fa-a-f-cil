import { synthesizeNarration } from './voice.functions';
import { renderFetch } from './renderAuth';
import { servidorUrl } from './serverRender';

export async function gerarVoz(projectId: string) {
  const result = await synthesizeNarration({ data: { projectId } });
  const bytes = Uint8Array.from(atob(result.audio), char => char.charCodeAt(0));
  return new Blob([bytes], { type: 'audio/mpeg' });
}
export async function ajustarVoz(blob: Blob, projectId: string) {
  const form = new FormData(); form.append('audio', blob, 'narracao.mp3'); form.append('projectId', projectId);
  const response = await renderFetch(`${servidorUrl()}/media/narration`, { method: 'POST', body: form, signal: AbortSignal.timeout(120000) });
  if (!response.ok) {
    const data = await response.json().catch(() => ({})) as { erro?: string };
    throw new Error(data.erro || 'Não foi possível ajustar a duração da fala. Atualize o renderizador.');
  }
  return new Blob([await response.arrayBuffer()], { type: 'audio/wav' });
}
