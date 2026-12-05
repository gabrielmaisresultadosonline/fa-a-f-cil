import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { CREATION_RULES } from "./projectBrief";
import { OVERLAY_PLAN_PROMPT, OVERLAY_DEV_PROMPT } from "./overlayDirection";
import { CUT_REVIEW_PROMPT } from './cutReview';
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { modelForAgent, OPENAI_ENDPOINTS, reasoningForAgent, structuredAgent } from './agentModels';

const CAMERA = `MOVIMENTO DE CÂMERA (obrigatório, com qualidade cinematográfica): envolva todas as camadas num contêiner "câmera" com perspective e aplique movimentos contínuos ao longo da cena conforme o campo movimentoCamera (push-in/dolly lento, pan, tilt 3D, órbita, rack de profundidade com parallax entre camadas de frente/meio/fundo, whip-pan nas transições, shake sutil em impactos). Movimentos suaves com easing (power2/expo), nunca bruscos sem motivo.`;

const PROMPTS: Record<string, string> = {
  cortes: CUT_REVIEW_PROMPT,
  narrador_editor: `Você é o REDATOR DE NARRAÇÃO de um vídeo já editado. Você recebe a transcrição com tempos (ou o roteiro das cenas) do vídeo principal. Escreva UMA narração contínua, em português do Brasil salvo se o conteúdo estiver em outro idioma, que cubra o vídeo do início ao fim: frases curtas, objetivas e impactantes, com dados e fatos que aparecem no conteúdo, ganchos fortes no começo e uma conclusão ou chamada final curta terminando com ponto final. Use somente informações do conteúdo recebido; nunca invente números, nomes ou promessas. Siga a ordem do vídeo para que a fala acompanhe o que aparece. Use pontuação completa para guiar a locução. Responda APENAS com o texto da fala, sem títulos, marcações, aspas ou indicação de tempo.`,
  narrador: `Você é o REDATOR DE NARRAÇÃO de Motion. Escreva o ROTEIRO COMPLETO DA FALA: uma única fala contínua no idioma solicitado, com pontuação completa (vírgulas, pontos, reticências para pausas) que guie a locução. Use como fonte o que o usuário escreveu na ideia: quando ele forneceu um texto para falar, mantenha suas palavras e ordem, corrigindo só gramática e pontuação; não troque o conteúdo, não invente frases nem informações. Distribua a fala na ordem das cenas, respeitando o número de palavras de cada trecho para que cada parte seja falada no tempo da sua cena e termine junto com o vídeo. Não leia títulos, descrições de animações nem o nome organizacional do projeto. Preserve fatos e intenções; revise gramática e pronúncia escrita. Respeite rigorosamente o limite de palavras e caracteres do briefing e reserve tempo para pausas. Não acrescente conteúdo para encher tempo. Responda somente com o texto a ser falado, sem markdown ou instruções de locução.`,
  diretor: `Você é o DIRETOR CRIATIVO de um estúdio de motion graphics. Interprete a ideia e produza um documento curto de direção criativa em português com: Conceito, Objetivo, Público, Fundo, Paleta (com códigos hex), Tipografia (Google Fonts reais), Estilo de movimento, Linguagem de câmera (movimentos de câmera virtuais), Transições, Elementos visuais, Impacto esperado. Nunca repita a mesma estética genérica: adapte ao assunto. Responda em markdown conciso.`,
  roteirista: `Você é o ROTEIRISTA. Com base na direção criativa, crie o roteiro dividido em cenas cuja soma de durações seja igual à duração pedida (cenas de 3 a 7 s). Cada cena tem um movimentoCamera (ex.: "push-in lento com parallax", "pan lateral", "órbita 3D", "whip-pan de saída"). Se o briefing pedir efeitos sonoros, preencha "sons" com os momentos ideais (t = segundos desde o início da cena; tipo um de: whoosh, impacto, pop, riser, click, ding, glitch), sincronizados com entradas, impactos e transições; caso contrário deixe "sons": []. Se o briefing pedir narração por voz, escreva em "narracao" o texto falado da cena no idioma pedido, natural e envolvente, que caiba na duração (cerca de 2,5 palavras por segundo); caso contrário "narracao": "". Responda SOMENTE JSON válido no formato {"cenas":[{"titulo":"","duracao":4,"textoPrincipal":"","textoSecundario":"","descricaoVisual":"","animacao":"","movimentoCamera":"","transicaoEntrada":"","transicaoSaida":"","narracao":"","sons":[{"t":0.2,"tipo":"whoosh"}]}]}`,
  desenvolvedor: `Você é o DESENVOLVEDOR DE MOTION GRAPHICS sênior. Escreva UM documento HTML completo e autocontido para UMA cena de vídeo, com CSS e JavaScript inline (pode carregar Google Fonts e GSAP via CDN https://cdn.jsdelivr.net/npm/gsap@3.12.5/dist/gsap.min.js). Regras: o body deve ter exatamente WIDTHxHEIGHT px, margin 0, overflow hidden. As animações começam automaticamente ao carregar e devem preencher toda a duração indicada, terminando com a transição de saída. Use tipografia cinética, camadas, profundidade, partículas/canvas/SVG quando fizer sentido, easing profissional. ${CAMERA} Siga fielmente a paleta e tipografia da direção criativa. Não use imagens externas. ANIMAÇÃO DETERMINÍSTICA (para renderizar em vídeo): construa todo o movimento numa única timeline GSAP criada de forma síncrona num <script> no fim do body: const tl = gsap.timeline(); window.__tl = tl; sem CSS @keyframes, setTimeout, setInterval ou requestAnimationFrame para o movimento (canvas só desenhado no onUpdate da tl). Responda SOMENTE com o HTML, sem markdown.`,
  overlay_plano: OVERLAY_PLAN_PROMPT,
  overlay_dev: OVERLAY_DEV_PROMPT,
};

export const runAgent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      agente: z.enum(["diretor", "roteirista", "desenvolvedor", "narrador", "narrador_editor", "overlay_plano", "overlay_dev", "cortes"]),
      contexto: z.string().min(1).max(200000),
      largura: z.number().int().min(100).max(8000),
      altura: z.number().int().min(100).max(8000),
      projectId: z.uuid(),
      stage: z.string().min(1).max(160),
      modelo: z.string().max(80).optional(),
    }),
  )
  .handler(async ({ data, context }) => {
    const { assertDesktopAccess } = await import("./desktopAccess");
    await assertDesktopAccess(context.userId);
    const { openaiToken } = await import("./saas.server");
    const model = modelForAgent(data.agente);
    const token = await openaiToken();
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data:generationId,error:denied } = await supabaseAdmin.rpc("generation_call",{p_user:context.userId,p_project:data.projectId});
    if (denied) throw new Error(denied.message);
    const prompt = PROMPTS[data.agente];
    if (!prompt) throw new Error("Agente desconhecido.");
    const system = `${prompt}\n\n${CREATION_RULES}`.replaceAll("WIDTH", String(data.largura)).replaceAll("HEIGHT", String(data.altura));
    let text = "", entrada = 0, saida = 0;
    if (token) {
      const { fetchWithRetry } = await import("./netRetry.server");
      const r = await fetchWithRetry("a OpenAI", OPENAI_ENDPOINTS.text, () => ({
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ model, store: false, reasoning: { effort: reasoningForAgent(data.agente) }, input: [{ role: "system", content: system }, { role: "user", content: data.contexto }], ...(structuredAgent(data.agente) ? { text: { format: { type: 'json_object' } } } : {}) }),
      }), 1, 300000).catch(async (e: unknown) => { await supabaseAdmin.rpc("finish_generation",{p_user:context.userId,p_project:data.projectId,p_failed:true}); throw e; });
      if (!r.ok) {
        await supabaseAdmin.rpc("finish_generation",{p_user:context.userId,p_project:data.projectId,p_failed:true});
        const t = await r.text();
        if (r.status === 401) throw new Error("Token da OpenAI inválido. Confira em Administração.");
        if (r.status === 404) throw new Error("O modelo configurado não está disponível na conta OpenAI do estúdio. Avise a administração.");
        if (r.status === 429) throw new Error("A OpenAI recusou por limite ou falta de saldo na sua conta.");
        throw new Error(`OpenAI ${r.status}: ${t.slice(0, 200)}`);
      }
      const j = (await r.json()) as { status?: string; output?: { content?: { type: string; text?: string }[] }[]; usage?: { input_tokens?: number; output_tokens?: number; input_tokens_details?: { cached_tokens?: number } } };
      text = j.output?.flatMap(item => item.content ?? []).filter(item => item.type === 'output_text').map(item => item.text ?? '').join('') ?? '';
      entrada = j.usage?.input_tokens ?? 0; saida = j.usage?.output_tokens ?? 0;
      const { error:costError } = await supabaseAdmin.from("usage_costs").insert({user_id:context.userId,project_id:data.projectId,generation_id:generationId,kind:"ia",stage:data.stage,model,input_tokens:entrada,output_tokens:saida,cached_input_tokens:j.usage?.input_tokens_details?.cached_tokens ?? 0,units:entrada+saida});
      if (costError) throw new Error("Consumo recebido, mas o registro de custos falhou. Avise a administração.");
      if (!text.trim() || (j.status && j.status !== 'completed')) throw new Error('A OpenAI não concluiu esta etapa. O trabalho salvo foi preservado.');
    } else {
      throw new Error("Cadastre seu token da OpenAI em Administração.");
    }
    text = text.replace(/^```[a-z]*\s*/i, "").replace(/```\s*$/i, "").trim();
    return { text, entrada, saida };
  });
