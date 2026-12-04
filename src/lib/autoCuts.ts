import type { Segmento } from './overlays';
export interface CutRange { inicio: number; fim: number; texto: string; motivo: string; duracaoEditada?: number }
export interface CutProgress { fase: string; progresso: number; concluidos: number; ranges: CutRange[] }
/** Keep whole spoken segments with a 1 s lead-in; never bridge rejected speech. */
const CUT_LEAD_IN_SECONDS = 1;
export function planCutRanges(segments: Segmento[], selected: number[], duration: number): CutRange[] {
  const keep = new Set(selected);
  if (!keep.size) throw new Error('Não há fala coerente selecionada. O original foi preservado.');
  const ranges: CutRange[] = [];
  let previousIndex = -2;
  if (!Number.isFinite(duration) || duration <= 0 || selected.some(i => !Number.isInteger(i) || i < 0 || i >= segments.length)) throw new Error('A seleção contém tempos ou índices inválidos.');
  for (const [i, s] of segments.entries()) {
    if (!keep.has(i)) continue;
    if (!Number.isFinite(s.inicio) || !Number.isFinite(s.fim) || s.fim <= s.inicio || s.inicio < 0 || s.fim > duration + 0.1) throw new Error('A transcrição contém tempos inválidos.');
    const before = segments[i - 1], after = segments[i + 1];
    const inicio = Math.round(Math.max(0, s.inicio - CUT_LEAD_IN_SECONDS, before && !keep.has(i - 1) ? Math.min(s.inicio, before.fim) : 0) * 1000) / 1000;
    const fim = Math.round(Math.min(duration, s.fim + 0.18, after && !keep.has(i + 1) ? Math.max(s.fim, after.inicio) : duration) * 1000) / 1000;
    const prev = ranges.at(-1);
    if (prev && previousIndex === i - 1 && inicio <= prev.fim + 0.25) { prev.fim = Math.max(prev.fim, fim); prev.texto += ' ' + s.texto; }
    else ranges.push({ inicio, fim, texto: s.texto, motivo: 'Frase revisada e mantida inteira; tentativas descartadas e pausas longas ficam fora.' });
    previousIndex = i;
  }
  if (!ranges.length) throw new Error('Nenhum corte válido.');
  return ranges;
}
export function retimeTranscript(segments: Segmento[], ranges: CutRange[], selected?: number[]): Segmento[] {
  let elapsed = 0; const result: Segmento[] = [];
  const keep = selected ? new Set(selected) : undefined;
  for (const r of ranges) {
    for (const [i, s] of segments.entries()) {
      if (keep && !keep.has(i)) continue;
      if (s.inicio >= r.inicio && s.fim <= r.fim) result.push({ ...s, inicio: Math.round((elapsed + s.inicio - r.inicio) * 1000) / 1000, fim: Math.round((elapsed + s.fim - r.inicio) * 1000) / 1000 });
    }
    elapsed += r.duracaoEditada ?? r.fim - r.inicio;
  }
  return result;
}
