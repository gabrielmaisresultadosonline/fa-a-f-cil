/** One continuous script, bounded before any paid synthesis. */
export function narrationBudget(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 1 || seconds > 600) throw new Error("Duração de narração inválida.");
  // ElevenLabs speaks ~2.7 words/s at natural speed: the script must fill the video, not only stay under it.
  return { minWords: Math.max(1, Math.floor(seconds * 2.4)), target: Math.max(1, Math.round(seconds * 2.7)), words: Math.min(850, Math.max(2, Math.floor(seconds * 3.2))), characters: 5000 };
}
export function validateNarration(text: string, seconds: number) {
  // Always close with a final full stop so the voice lands with a conclusive tone.
  const trimmed = text.trim().replace(/[\s,;:—–-]+$/u, '');
  const normalized = trimmed && !/[.!?…]["'”»)]*$/u.test(trimmed) ? `${trimmed}.` : trimmed;
  const budget = narrationBudget(seconds);
  if (!normalized) throw new Error("A narração não contém texto.");
  if (normalized.length > budget.characters || normalized.split(/\s+/u).length > budget.words) throw new Error("A fala ficou longa para a duração do vídeo. Continue a produção para ajustar o roteiro.");
  return normalized;
}
/** True when the script is too short to fill the video duration. */
export function narrationTooShort(text: string, seconds: number) {
  return text.trim().split(/\s+/u).filter(Boolean).length < narrationBudget(seconds).minWords;
}
/** Bounded narrator input: the user's idea is the source; scenes give the timing of each spoken part. */
export function narratorContext(brief: string, scenes: { narracao?: string; textoPrincipal?: string; duracao: number }[], seconds: number, draft?: string) {
  const budget = narrationBudget(seconds);
  let start = 0;
  const timing = scenes.map((s, i) => { const from = start; start += s.duracao; return `Cena ${i + 1} (${from.toFixed(1)}s a ${start.toFixed(1)}s, ~${Math.max(1, Math.round(s.duracao * 2.7))} palavras): ${(s.narracao || s.textoPrincipal || '').slice(0, 600)}`; }).join('\n');
  return `${brief.slice(0, 40000)}\n\nTEMPO TOTAL: ${seconds}s. A fala precisa durar o vídeo inteiro: escreva entre ${budget.minWords} e ${budget.words} palavras (ideal ${budget.target}). Fala curta demais deixa silêncio no final e é rejeitada. A última frase é um encerramento conclusivo e curto (conclusão ou chamada final), terminando com ponto final; nunca termine em vírgula, reticências, pergunta solta ou frase pela metade.\nDISTRIBUIÇÃO POR CENA:\n${timing}${draft ? `\n\nRASCUNHO ANTERIOR (revise; não acrescente ideias):\n${draft.slice(0, 5000)}` : ''}`;
}
