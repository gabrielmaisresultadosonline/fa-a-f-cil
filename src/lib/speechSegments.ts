import type { Segmento } from './overlays';

const norm = (w: string) => w.toLocaleLowerCase('pt-BR').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]/gu, '');

/** True when the words starting at `at` restart the phrase that began at `start` (a retake inside one breath). */
export function restartsPhrase(words: string[], start: number, at: number) {
  if (at - start < 3 || !words[at] || words[at] !== words[start]) return false;
  const opening = new Set(words.slice(start, Math.min(at, start + 6)));
  const next = words.slice(at, at + 4);
  return next.length >= 3 && next.filter(w => opening.has(w)).length >= 3;
}

export function speechSegments(words: { start: number; end: number; word: string }[]): Segmento[] {
  const valid = words.filter(w => Number.isFinite(w.start) && Number.isFinite(w.end) && w.end > w.start && w.word.trim());
  const keys = valid.map(w => norm(w.word));
  const result: Segmento[] = [];
  let segStart = 0;
  valid.forEach((word, i) => {
    const previous = result.at(-1);
    if (previous && word.start - previous.fim <= 0.6 && !/[.!?]$/.test(previous.texto) && !restartsPhrase(keys, segStart, i)) {
      previous.fim = word.end; previous.texto += ' ' + word.word.trim();
    } else { result.push({ inicio: word.start, fim: word.end, texto: word.word.trim() }); segStart = i; }
  });
  return result;
}

/** Older saved transcripts merged a restart into one segment; those must be heard again with word timing. */
export function hasInnerRetake(segments: Segmento[]) {
  return segments.some(s => { const k = s.texto.split(/\s+/).map(norm).filter(Boolean); return k.some((_, i) => restartsPhrase(k, 0, i)); });
}
