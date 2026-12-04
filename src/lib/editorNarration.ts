import { callAgent } from "./ai";
import { reserveGeneration, completeGeneration } from "./saas.functions";
import { synthesizeEditorNarration } from "./voice.functions";
import { narrationBudget, validateNarration } from "./narrationPolicy";
import { buildMotionBrief } from "./projectBrief";
import type { EditorProject } from "./editor";
import type { OverlayProject } from "./overlays";
import type { Project } from "./projects";

export const NARRATION_TRACK = "Narração IA";

/** What the narrator "hears": the main video's timed transcript (Overlay) or its scene script (Motion). */
export function narrationSource(editor: EditorProject, overlay: OverlayProject | null, motion: Project | null) {
  if (editor.modulo === "overlay") {
    const segs = overlay?.transcricao ?? [];
    if (!segs.length) throw new Error("O vídeo ainda não tem transcrição. Crie os overlays primeiro para a IA ouvir o vídeo.");
    return segs.map((s) => `[${s.inicio.toFixed(1)}s–${s.fim.toFixed(1)}s] ${s.texto}`).join("\n").slice(0, 60000);
  }
  if (!motion) throw new Error("Projeto Motion indisponível.");
  let t = 0;
  const cenas = motion.cenas.map((c, i) => { const a = t; t += c.duracao; return `Cena ${i + 1} (${a.toFixed(1)}s–${t.toFixed(1)}s): ${c.textoPrincipal}${c.textoSecundario ? ` — ${c.textoSecundario}` : ""}`; }).join("\n");
  return `${buildMotionBrief(motion.config).slice(0, 20000)}\n\nCENAS:\n${cenas}`;
}

export function narrationPrompt(source: string, seconds: number) {
  const b = narrationBudget(seconds);
  return `CONTEÚDO DO VÍDEO PRINCIPAL:\n${source}\n\nDURAÇÃO TOTAL: ${seconds.toFixed(1)}s. Escreva entre ${b.minWords} e ${b.words} palavras (ideal ${b.target}) para a fala preencher o vídeo inteiro.`;
}

/** AI calls need an active production reservation, sized by the saved project's own duration. */
async function withReservation<T>(editor: EditorProject, overlay: OverlayProject | null, motion: Project | null, run: () => Promise<T>) {
  const saved = editor.modulo === "overlay" ? overlay?.duracao : motion?.config.duracao;
  await reserveGeneration({ data: { projectId: editor.alvoId, seconds: Math.min(600, Math.max(1, Math.ceil(saved ?? editor.duracao))) } });
  try { return await run(); } finally { await completeGeneration({ data: { projectId: editor.alvoId } }).catch(() => {}); }
}

export async function writeNarrationScript(editor: EditorProject, overlay: OverlayProject | null, motion: Project | null) {
  const seconds = Math.min(600, Math.max(1, editor.duracao));
  const source = narrationSource(editor, overlay, motion);
  return withReservation(editor, overlay, motion, () => writeScript(editor, source, seconds));
}

async function writeScript(editor: EditorProject, source: string, seconds: number) {
  const r = await callAgent(
    { agente: "narrador_editor", contexto: narrationPrompt(source, seconds), largura: editor.largura, altura: editor.altura },
    { projetoId: editor.alvoId, projetoNome: editor.nome, modulo: editor.modulo, etapa: "Roteiro de narração do editor" },
  );
  return r.text.trim().replace(/^["“]|["”]$/g, "");
}

export async function voiceNarration(editor: EditorProject, text: string, overlay: OverlayProject | null = null, motion: Project | null = null) {
  const seconds = Math.min(600, Math.max(1, editor.duracao));
  const clean = validateNarration(text, seconds);
  const { audio } = await withReservation(editor, overlay, motion, () => synthesizeEditorNarration({ data: { projectId: editor.alvoId, text: clean, seconds } }));
  const bytes = Uint8Array.from(atob(audio), (c) => c.charCodeAt(0));
  return new Blob([bytes], { type: "audio/mpeg" });
}
