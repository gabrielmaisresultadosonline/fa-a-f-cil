import { transcribe } from './transcribe';
import { callAgent } from './ai';
import { planCutRanges, retimeTranscript, type CutProgress } from './autoCuts';
import { saveOverlay, type OverlayProject } from './overlays';
import { servidorUrl } from './serverRender';
import { renderFetch } from './renderAuth';
import { cutReviewBlocks, ensureClosing, parseCutReview, removeRedundantRetakes } from './cutReview';
import { createId } from './uuid';
import { hasInnerRetake } from './speechSegments';
import { retimeOverlays } from './videoEdits';
import { mb, pipelineLog } from './pipelineLog';

export async function autoCutOverlay(p: OverlayProject, update: (p: OverlayProject) => void, signal: AbortSignal) {
  const source = p.originalVideo ?? p.video;
  let lastFase = '';
  const report = (progress: CutProgress) => { if (progress.fase !== lastFase && !progress.fase.startsWith('Ouvido:')) { lastFase = progress.fase; pipelineLog(`Cortes ${p.id.slice(0, 8)}: ${progress.fase}`); } p.cutProgress = progress; update({ ...p }); };
  pipelineLog(`Cortes ${p.id.slice(0, 8)}: início, vídeo ${mb(source.size)}`);
  report({ fase: 'Ouvindo e transcrevendo o vídeo inteiro…', progresso: 0, concluidos: 0, ranges: [] });
  const cached = p.originalTranscricao && !hasInnerRetake(p.originalTranscricao) ? p.originalTranscricao : undefined;
  const transcript = cached ?? await transcribe(source, p.id, (segments) => {
    report({ fase: `Ouvido: ${segments.at(-1)?.fim.toFixed(3) ?? 0}s`, progresso: 0, concluidos: 0, ranges: segments.map(s => ({ ...s, motivo: 'Transcrito; aguardando análise.' })) });
  }, signal);
  signal.throwIfAborted();
  if (!transcript.length) throw new Error('Não foi encontrada fala no vídeo. O original foi preservado.');
  report({ fase: 'Comparando frases completas, erros e tentativas repetidas…', progresso: 0, concluidos: 0, ranges: [] });
  const blocks = cutReviewBlocks(transcript);
  const provisional: number[] = [], summaries: string[] = [];
  for (const [i, block] of blocks.entries()) {
    signal.throwIfAborted();
    const r = await callAgent({ agente: 'cortes', contexto: `ANÁLISE INICIAL — parte ${i + 1} de ${blocks.length}. Ainda NÃO serão feitos cortes. Compare todas as tentativas presentes, preserve informação única e descreva no resumo as ideias e retomadas com seus índices para revisão do vídeo inteiro.\n\n${block.contexto}`, largura: p.largura, altura: p.altura }, { projetoId: p.id, projetoNome: p.nome, modulo: 'overlay', etapa: 'Cortes automáticos — análise das falas' });
    const review = parseCutReview(r.text, block.indices);
    if (blocks.length > 1 && !review.summary.trim()) throw new Error('A revisão não confirmou o contexto do vídeo inteiro. O original foi preservado.');
    provisional.push(...review.selected);
    summaries.push(`PARTE ${i + 1}, índices ${block.indices[0]}–${block.indices.at(-1)}:\n${review.summary}\nSeleção provisória: ${review.selected.join(',')}`);
  }
  signal.throwIfAborted();
  report({ fase: 'Conferindo o discurso inteiro antes dos cortes…', progresso: 0, concluidos: 0, ranges: [] });
  // A second, global pass can both discard inferior takes and restore useful speech.
  const fullTranscript = blocks.map(b => b.contexto).join('\n');
  // Up to ~20 min fits whole: the final pass reads every line, plus the per-part maps.
  const globalContext = blocks.length === 1 ? fullTranscript : fullTranscript.length + summaries.join('').length < 170000 ? `${summaries.join('\n\n')}\n\nTRANSCRIÇÃO COMPLETA:\n${fullTranscript}` : summaries.join('\n\n');
  const context = `REVISÃO FINAL OBRIGATÓRIA DO VÍDEO INTEIRO. Esta é a última conferência ANTES de executar qualquer corte. ${blocks.length > 1 ? 'Use o mapa de TODAS as partes para comparar retomadas entre elas. Os índices são globais; não aprove uma tentativa quebrada se existir sua versão completa em outra parte.' : 'Releia a transcrição COMPLETA, não apenas os trechos aprovados.'}\nSeleção provisória (pode corrigir, inclusive restaurar falas úteis): ${provisional.join(',')}\nLeia mentalmente o resultado em sequência: remova frases quebradas seguidas da mesma fala melhor, preserve negativos, fatos e complementos, não deixe uma oração incompleta. Escolha somente UMA tentativa clara por retomada redundante. Garanta início, meio e FIM: mantenha a conclusão/despedida gravada; o vídeo nunca pode terminar numa fala solta do meio. Você tem liberdade para REORGANIZAR os assuntos completos entre qualquer parte do vídeo para obter a narrativa mais clara e profissional: apresentação no início, explicações e exemplos numa ordem compreensível, conclusão/despedida/chamada para WhatsApp no final quando fizer sentido. A lista "manter" deve conter cada índice uma única vez e NA ORDEM EXATA DO VÍDEO FINAL. Não separe continuações nem dependências e não invente falas.\n\n${globalContext}`;
  if (context.length > 190000) throw new Error('O vídeo excede o limite de revisão global segura. Nenhum corte foi aplicado; o original foi preservado.');
  const reviewed = await callAgent({ agente:'cortes', contexto:context, largura:p.largura, altura:p.altura }, { projetoId:p.id, projetoNome:p.nome, modulo:'overlay', etapa:'Cortes automáticos — conferência do vídeo inteiro' });
  signal.throwIfAborted();
  const finalReview = parseCutReview(reviewed.text, transcript.map((_, i) => i));
  const selected = removeRedundantRetakes(transcript, ensureClosing(transcript, finalReview.selected));
  const duration = p.originalDuration ?? p.duracao;
  report({ fase: 'Organizando abertura, assuntos e encerramento…', progresso: 0, concluidos: 0, ranges: [] });
  const ranges = planCutRanges(transcript, selected, duration);
  const chronological = [...selected].sort((a, b) => a - b);
  const reordered = selected.some((index, position) => index !== chronological[position]);
  p.log.push({t:Date.now(),msg:`Cortes revisados antes da execução: ${transcript.length} trechos ouvidos; ${selected.length} mantidos; ${transcript.length - selected.length} descartados; ${ranges.length} cortes. Margem de 1 segundo antes de cada trecho; tentativas repetidas comparadas e frases preservadas.${reordered ? ' Assuntos completos reorganizados pela IA para formar a melhor narrativa.' : ''}`});
  report({ fase: 'Enviando para cortar neste computador…', progresso: 0, concluidos: 0, ranges });
  // Plan line + raw video, streamed to disk by the local server (same format as finalizeVideo).
  const body = new Blob([JSON.stringify({ cuts: ranges }) + '\n', source], { type: 'application/octet-stream' });
  const response = await renderFetch(`${servidorUrl()}/media/autocut`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body, signal });
  const start = await safeJson(response) as { tarefa?: string; erro?: string };
  if (!response.ok || !start.tarefa) throw new Error(start.erro ?? 'Não foi possível iniciar os cortes.');
  const taskUrl = `${servidorUrl()}/media/autocut/${start.tarefa}`;
  const cancel = () => { void renderFetch(taskUrl, { method: 'DELETE' }).catch(() => {}); };
  signal.addEventListener('abort', cancel, { once: true });
  if (signal.aborted) cancel();
  try {
    for (;;) {
      signal.throwIfAborted();
      const status = await renderFetch(taskUrl, { signal });
      const data = await safeJson(status) as { progresso: number; concluidos: number; fase: string; erro?: string; duracao?: number; durations?: number[] };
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
          transcricao:retimeTranscript(transcript,timedRanges,selected), cutRanges:timedRanges, cortesAutomaticos:false, videoRevision:createId(),
          // Finished overlays follow the cut timeline; only pending slots are dropped and later recreated.
          overlays:retimeOverlays(p.overlays.filter(o=>o.html),timedRanges.map(r=>({offset:r.inicio,duration:r.fim-r.inicio,speed:1})),data.durations) };
        // Commit the complete saved output before replacing the preview or its original blob.
        await saveOverlay(completed, undefined, { motivo: "cortes inteligentes concluídos", remover: "corte" }); Object.assign(p,completed); update({ ...p }); return;
      }
      await new Promise(resolve => setTimeout(resolve, 700));
    }
  } finally { signal.removeEventListener('abort', cancel); }
}

/** Empty replies (local service restarted) must surface as a clear error, never "Unexpected end of JSON input". */
async function safeJson(response: Response): Promise<Record<string, unknown>> {
  const text = await response.text();
  try { return text ? JSON.parse(text) : {}; } catch { /* below */ }
  return { erro: `O serviço local de vídeo parou durante os cortes (código ${response.status}). Rode o ATUALIZAR e tente de novo; o original foi preservado.` };
}
