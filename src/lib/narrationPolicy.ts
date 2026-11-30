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