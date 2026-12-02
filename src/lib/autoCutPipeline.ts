import { transcribe } from './transcribe';
import { callAgent } from './ai';
import { planCutRanges, retimeTranscript, type CutProgress } from './autoCuts';
import { saveOverlay, type OverlayProject } from './overlays';
import { servidorUrl } from './serverRender';
import { renderFetch } from './renderAuth';

export async function autoCutOverlay(p: OverlayProject, update: (p: OverlayProject) => void, signal: AbortSignal) {
  const source = p.originalVideo ?? p.video;
  const report = (progress: CutProgress) => { p.cutProgress = progress; update({ ...p }); };
  report({ fase: 'Ouvindo e transcrevendo o vídeo inteiro…', progresso: 0, concluidos: 0, ranges: [] });
  const transcript = p.originalTranscricao ?? await transcribe(source, p.id, (segments) => {
    report({ fase: `Ouvido: ${segments.at(-1)?.fim.toFixed(3) ?? 0}s`, progresso: 0, concluidos: 0, ranges: segments.map(s => ({ ...s, motivo: 'Transcrito; aguardando análise.' })) });
  }, signal);
  signal.throwIfAborted();
  if (!transcript.length) throw new Error('Não foi encontrada fala no vídeo. O original foi preservado.');
  report({ fase: 'Analisando sentido, repetições e pausas…', progresso: 0, concluidos: 0, ranges: [] });
  // Bounded blocks avoid sending huge transcripts; indices always refer to the original order.
  const selected: number[] = [];
  for (let offset = 0; offset < transcript.length; offset += 100) {
    signal.throwIfAborted();
    const block = transcript.slice(offset, offset + 100);
    const r = await callAgent({ agente: 'cortes', contexto: block.map((s, i) => `[${offset + i}] ${s.inicio.toFixed(3)}–${s.fim.toFixed(3)}: ${s.texto}`).join('\n'), largura: p.largura, altura: p.altura }, { projetoId: p.id, projetoNome: p.nome, modulo: 'overlay', etapa: 'Cortes automáticos — análise' });
    const parsed: unknown = JSON.parse(r.text);
    const values = parsed && typeof parsed === 'object' && 'manter' in parsed ? parsed.manter : null;
    if (!Array.isArray(values) || values.some(n => !Number.isInteger(n) || n < offset || n >= offset + block.length)) throw new Error('A IA retornou cortes inválidos. O original foi preservado.');
    selected.push(...values as number[]);
  }
  signal.throwIfAborted();
  const duration = p.originalDuration ?? p.duracao;
  const ranges = planCutRanges(transcript, selected, duration);
  report({ fase: 'Enviando para cortar neste computador…', progresso: 0, concluidos: 0, ranges });
  const form = new FormData(); form.append('video', source, 'original'); form.append('cuts', JSON.stringify(ranges));
  const response = await renderFetch(`${servidorUrl()}/media/autocut`, { method: 'POST', body: form, signal });
  const start = await response.json() as { tarefa?: string; erro?: string };
  if (!response.ok || !start.tarefa) throw new Error(start.erro ?? 'Não foi possível iniciar os cortes.');
  const taskUrl = `${servidorUrl()}/media/autocut/${start.tarefa}`;
  const cancel = () => { void renderFetch(taskUrl, { method: 'DELETE' }).catch(() => {}); };
  signal.addEventListener('abort', cancel, { once: true });
  if (signal.aborted) cancel();
  try {
    for (;;) {
      signal.throwIfAborted();
      const status = await renderFetch(taskUrl, { signal });
      const data = await status.json() as { progresso: number; concluidos: number; fase: string; erro?: string; duracao?: number; durations?: number[] };
      if (!status.ok || data.erro) throw new Error(data.erro ?? 'Os cortes não puderam ser concluídos.');
      report({ ...data, ranges });
      if (data.fase === 'concluido') {
        if (!data.durations || data.durations.length !== ranges.length || data.durations.some(n => !Number.isFinite(n) || n <= 0)) throw new Error('O vídeo editado não confirmou os tempos dos cortes.');
        const timedRanges = ranges.map((r, i) => ({ ...r, duracaoEditada: data.durations?.[i] ?? r.fim - r.inicio }));
        const output = await renderFetch(`${taskUrl}/video`, { signal });
        if (!output.ok) throw new Error('Não foi possível ler o vídeo editado.');
        const edited = await output.blob(); signal.throwIfAborted();
        const completed: OverlayProject = { ...p, originalVideo:source, originalDuration:duration, originalTranscricao:transcript,
          video:edited, duracao:data.duracao ?? ranges.reduce((sum,r)=>sum+r.fim-r.inicio,0),
          transcricao:retimeTranscript(transcript,timedRanges), cutRanges:timedRanges, cortesAutomaticos:false, overlays:[] };
        // Commit the complete saved output before replacing the preview or its original blob.
        await saveOverlay(completed); Object.assign(p,completed); update({ ...p }); return;
      }
      await new Promise(resolve => setTimeout(resolve, 700));
    }
  } finally { signal.removeEventListener('abort', cancel); }
}
