/** One continuous script, bounded before any paid synthesis. */
export function narrationBudget(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 1 || seconds > 600) throw new Error("Duração de narração inválida.");
  return { words: Math.min(850, Math.max(1, Math.floor(seconds * 2.1))), characters: 5000 };
}
export function validateNarration(text: string, seconds: number) {
  const normalized = text.trim();
  const budget = narrationBudget(seconds);
  if (!normalized) throw new Error("A narração não contém texto.");
  if (normalized.length > budget.characters || normalized.split(/\s+/u).length > budget.words) throw new Error("A fala ficou longa para a duração do vídeo. Continue a produção para ajustar o roteiro.");
  return normalized;
}
/** Bounded narrator input: the user's idea is the source; scenes give the timing of each spoken part. */
export function narratorContext(brief: string, scenes: { narracao?: string; textoPrincipal?: string; duracao: number }[], seconds: number, draft?: string) {
  const budget = narrationBudget(seconds);
  let start = 0;
  const timing = scenes.map((s, i) => { const from = start; start += s.duracao; return `Cena ${i + 1} (${from.toFixed(1)}s a ${start.toFixed(1)}s, ~${Math.max(1, Math.floor(s.duracao * 2.1))} palavras): ${(s.narracao || s.textoPrincipal || '').slice(0, 600)}`; }).join('\n');
  return `${brief.slice(0, 40000)}\n\nTEMPO TOTAL: ${seconds}s. Limite: ${budget.words} palavras.\nDISTRIBUIÇÃO POR CENA:\n${timing}${draft ? `\n\nRASCUNHO ANTERIOR (revise; não acrescente ideias):\n${draft.slice(0, 5000)}` : ''}`;
}
