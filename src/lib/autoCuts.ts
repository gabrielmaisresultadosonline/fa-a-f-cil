import type { Segmento } from './overlays';
export interface CutRange { inicio: number; fim: number; texto: string; motivo: string; duracaoEditada?: number }
export interface CutProgress { fase: string; progresso: number; concluidos: number; ranges: CutRange[] }
/** Keep full spoken segments, pad natural breaths, never reorder or invent words. */
export function planCutRanges(segments: Segmento[], selected: number[], duration: number): CutRange[] {
  const keep = new Set(selected);
  if (!keep.size) throw new Error('Não há fala coerente selecionada. O original foi preservado.');
  const ranges: CutRange[] = [];
  for (const [i, s] of segments.entries()) {
    if (!keep.has(i)) continue;
    if (!Number.isFinite(s.inicio) || !Number.isFinite(s.fim) || s.fim <= s.inicio || s.inicio < 0 || s.fim > duration + 0.1) throw new Error('A transcrição contém tempos inválidos.');
    const inicio = Math.round(Math.max(0, s.inicio - 0.12) * 1000) / 1000;
    const fim = Math.round(Math.min(duration, s.fim + 0.18) * 1000) / 1000;
    const prev = ranges.at(-1);
    if (prev && inicio <= prev.fim + 0.25) { prev.fim = Math.max(prev.fim, fim); prev.texto += ' ' + s.texto; }
    else ranges.push({ inicio, fim, texto: s.texto, motivo: 'Fala mantida; pausas longas e trechos descartados ficam fora.' });
  }
  if (!ranges.length) throw new Error('Nenhum corte válido.');
  return ranges;
}
export function retimeTranscript(segments: Segmento[], ranges: CutRange[]): Segmento[] {
  let elapsed = 0; const result: Segmento[] = [];
  for (const r of ranges) {
    for (const s of segments) {
      if (s.inicio >= r.inicio && s.fim <= r.fim) result.push({ ...s, inicio: Math.round((elapsed + s.inicio - r.inicio) * 1000) / 1000, fim: Math.round((elapsed + s.fim - r.inicio) * 1000) / 1000 });
    }
    elapsed += r.duracaoEditada ?? r.fim - r.inicio;
  }
  return result;
}
