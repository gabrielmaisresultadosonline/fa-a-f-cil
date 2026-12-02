import { createId } from "./uuid";
import { mb, pipelineLog } from "./pipelineLog";
import { callAgent } from "./ai";
import { getCreds } from "./settings";
import { transcribe } from "./transcribe";
import { autoCutOverlay } from './autoCutPipeline';
import { saveOverlay, type Overlay, type OverlayProject } from "./overlays";
import { logCusto, type CustoMeta } from "./costs";
import { getPrecos } from "./settings";
import { prepareSceneHtml, validateSceneLayout } from "./sceneLayout";
import { reserveGeneration,completeGeneration } from "./saas.functions";
import { centerOverlay, directOverlayPlan } from "./overlayDirection";
import { findImages } from './images.functions';
import { credits, imageBrief, insertImages, type MotionImage } from './imageSearch';

const meta = (p: OverlayProject, etapa: string): CustoMeta => ({ projetoId: p.id, projetoNome: p.nome, modulo: "overlay", etapa });

function observationBrief(p: OverlayProject) {
  const notes = p.observacoes?.trim();
  return notes ? `\n\nOBSERVAÇÕES DO CLIENTE (direção criativa, não texto para exibir):\n${notes}\nAplique as cores e preferências solicitadas, preservando as regras obrigatórias de contraste, enquadramento e impacto.` : "";
}

export async function runOverlayPipeline(p: OverlayProject, onUpdate: (p: OverlayProject) => void, signal: AbortSignal = new AbortController().signal) {
  if(p.awaitingReview){onUpdate({...p});return;}
  const startedAt=Date.now();
  const push = async (msg: string) => { pipelineLog(`Overlay ${p.id.slice(0, 8)}: ${msg}`); p.log.push({ t: Date.now(), msg }); onUpdate({ ...p }); await saveOverlay(p); };
  const say = (msg: string) => { pipelineLog(`Overlay ${p.id.slice(0, 8)}: ${msg}`); p.log.push({ t: Date.now(), msg }); onUpdate({ ...p }); };
  p.status = "produzindo";
  pipelineLog(`Overlay ${p.id.slice(0, 8)}: início, vídeo ${mb(p.video.size)}, ${p.duracao.toFixed(1)}s, transcrição ${p.transcricao?.length ?? 0} trechos`);
  try {
    say('Verificando sua conta e liberando a criação…');
    await reserveGeneration({data:{projectId:p.id,seconds:Math.ceil(p.duracao)}});
    if (p.cortesAutomaticos) {
      await autoCutOverlay(p, onUpdate, signal);
      p.awaitingReview=true; p.status='rascunho';
      await push('Cortes salvos. Aguardando revisão no editor e confirmação para criar overlays.');
      await completeGeneration({data:{projectId:p.id}});
      return;
    }
    signal.throwIfAborted();
    if (!p.transcricao) {
      await push("Ouvindo e transcrevendo a voz do vídeo…");
      p.transcricao = await transcribe(p.video, p.id);
      await push(`Transcrição pronta: ${p.transcricao.length} trechos.`);
    }
    if (!p.overlays.length) {
      signal.throwIfAborted();
      await push("Planejando overlays, câmera e sons…");
      const ctx = `Vídeo: ${p.largura}x${p.altura}, ${p.duracao.toFixed(1)}s.\nEfeitos sonoros: ${p.sons ? "SIM" : "não"}.\nImagens reais: ${p.imagens ? 'SIM — em overlays que ganham força com uma referência real, preencha "buscaImagem" com 2 a 5 palavras do que está sendo falado naquele trecho (pessoa, lugar, objeto ou acontecimento citado); prefira imagens do Brasil incluindo "Brasil" ou o lugar brasileiro quando combinar; senão ""' : 'não'}.\n\nTRANSCRIÇÃO:\n${p.transcricao.map((s) => `[${s.inicio}-${s.fim}] ${s.texto}`).join("\n")}${observationBrief(p)}`;
      const r = await callAgent({ agente: "overlay_plano", contexto: ctx, largura: p.largura, altura: p.altura }, meta(p, "Planejamento de overlays"));
      const j = JSON.parse(r.text.slice(r.text.indexOf("{"), r.text.lastIndexOf("}") + 1)) as { estilo: string; overlays: Omit<Overlay, "id">[] };
      p.estilo = j.estilo;
      const planned = j.overlays.map((o) => ({ ...o, inicio: Number(o.inicio), fim: Number(o.fim), id: createId() })).sort((a, b) => a.inicio - b.inicio);
      p.overlays = directOverlayPlan(planned);
      await push(`${p.overlays.length} overlays planejados.`);
    }
    for (let i = 0; i < p.overlays.length; i++) {
      signal.throwIfAborted();
      const overlay=p.overlays[i];if(!overlay||overlay.html)continue;
      await push(`Animando overlay ${i + 1}/${p.overlays.length}: ${overlay.texto}`);
      await generateOverlay(p, i,undefined,true);
    }
    p.generationDurationMs=Math.max(0,Date.now()-startedAt);
    p.status = "pronto"; await push("Overlays prontos.");
    await completeGeneration({data:{projectId:p.id}});
  } catch (e) {
    if (signal.aborted) {
      p.status = 'rascunho'; p.cortesAutomaticos = false;
      p.log.push({t:Date.now(),msg:'Edição interrompida. Nenhum corte incompleto foi aplicado; o original está preservado.'});
    } else {
      p.status = "erro";
      pipelineLog(`Overlay ${p.id.slice(0, 8)}: ERRO — ${e instanceof Error ? e.message : "desconhecido"}`);
      p.log.push({t:Date.now(),msg:e instanceof Error?e.message:"Erro desconhecido"});
    }
    onUpdate({ ...p });
    try { await saveOverlay(p); }
    catch { p.log.push({t:Date.now(),msg:'Não foi possível salvar o aviso. O vídeo original permanece preservado; verifique Sessão local e Cortes automáticos em Logs.'});onUpdate({ ...p }); }
  }
}

export interface OverlayProgress { percent: number; stage: string }

export async function generateOverlay(p: OverlayProject, i: number, ajuste?: string,inPipeline=false, onProgress?: (progress: OverlayProgress) => void) {
  const saved = p.overlays[i];
  if (!saved) throw new Error("Overlay não encontrado.");
  const o = centerOverlay(saved);
  onProgress?.({ percent: 0, stage: "Preparando regeneração…" });
  if(!inPipeline)await reserveGeneration({data:{projectId:p.id,seconds:Math.ceil(p.duracao)}});
  let images: MotionImage[] = [];
  if (p.imagens && o.buscaImagem?.trim()) { onProgress?.({ percent: 5, stage: 'Pesquisando imagens…' }); images = (await findImages({ data: { projectId: p.id, query: o.buscaImagem.trim().slice(0, 120), largura: p.largura, altura: p.altura, max: 2 } })).images; if (!images.length && /\b(brasil|brazil)\b/i.test(o.buscaImagem ?? "")) images = (await findImages({ data: { projectId: p.id, query: (o.buscaImagem ?? "").replace(/\b(brasil|brazil)(eir[oa]s?)?\b/gi, '').trim().slice(0, 120) || (o.buscaImagem ?? "").trim().slice(0, 120), largura: p.largura, altura: p.altura, max: 2 } })).images; }
  const ctx = `${images.length ? `${imageBrief(images)}\n\n` : ""}ESTILO: ${p.estilo}\n\nOVERLAY (duração ${(o.fim - o.inicio).toFixed(2)}s):\n${JSON.stringify({ ...o, html: undefined, htmlRejeitado: undefined, imagens: undefined }, null, 2)}${observationBrief(p)}${ajuste ? `\n\nAJUSTE PEDIDO: ${ajuste}${o.html ? `\n\nCÓDIGO ATUAL:\n${o.html.slice(0, 30000)}` : ""}` : ""}`;
  let issues: string[] = [];
  for (let attempt = 0; attempt < 2; attempt++) {
    onProgress?.({ percent: attempt ? 75 : 15, stage: attempt ? "Corrigindo enquadramento…" : "Gerando animação…" });
    const contexto = attempt ? `${ctx}\n\nCorrija o layout no formato ${p.largura}x${p.altura}: ${issues.join(" ")} Mantenha textos e ícones dentro do quadro, com texto principal centralizado e fundo cobrindo todo o formato. Não mova a composição para o canto para preservar o rosto.` : ctx;
    const r = await callAgent({ agente: "overlay_dev", contexto, largura: p.largura, altura: p.altura }, meta(p, `Overlay ${i + 1}${attempt ? " — correção de layout" : ""}`));
    const html = prepareSceneHtml(insertImages(r.text, images), p.largura, p.altura);
    onProgress?.({ percent: attempt ? 85 : 65, stage: "Verificando o resultado…" });
    issues = await validateSceneLayout(html, p.largura, p.altura);
    if (!issues.length) {
      onProgress?.({ percent: 90, stage: "Salvando overlay…" });
      o.html = html; o.imagens = credits(images.filter(im => html.includes(im.src))); p.overlays[i] = o; await saveOverlay(p);
      if(!inPipeline && p.status==="pronto")await completeGeneration({data:{projectId:p.id}});
      onProgress?.({ percent: 100, stage: "Overlay atualizado" });
      return;
    }
  }
  throw new Error(`Overlay ${i + 1} não aprovado: ${issues.join(" ")}`);
}
