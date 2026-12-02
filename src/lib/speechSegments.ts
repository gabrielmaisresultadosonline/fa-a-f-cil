import type { Segmento } from './overlays';
/** Word timestamps split long silences while punctuation preserves coherent spoken phrases. */
export function speechSegments(words: { start: number; end: number; word: string }[]): Segmento[] {
  const result: Segmento[] = [];
  for (const word of words) {
    if (!Number.isFinite(word.start) || !Number.isFinite(word.end) || word.end <= word.start || !word.word.trim()) continue;
    const previous = result.at(-1);
    if (previous && word.start - previous.fim <= 0.6 && !/[.!?]$/.test(previous.texto)) {
      previous.fim = word.end; previous.texto += ' ' + word.word.trim();
    } else result.push({ inicio: word.start, fim: word.end, texto: word.word.trim() });
  }
  return result;
}
