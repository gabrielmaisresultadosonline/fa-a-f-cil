import { describe, expect, it } from 'vitest';
import { planCutRanges, retimeTranscript } from './autoCuts';
import { speechSegments } from './speechSegments';
const segments = [{ inicio: 1.123, fim: 2.5, texto: 'Começo.' }, { inicio: 5, fim: 6, texto: 'Tentativa repetida.' }, { inicio: 8, fim: 9, texto: 'Conclusão.' }];
describe('Cortes inteligentes', () => {
  it('preserves millisecond timing and removes silence and rejected speech without reordering', () => {
    const ranges = planCutRanges(segments, [2, 0], 10);
    expect(ranges).toEqual([{ inicio: 1.003, fim: 2.68, texto: 'Começo.', motivo: expect.any(String) }, { inicio: 7.88, fim: 9.18, texto: 'Conclusão.', motivo: expect.any(String) }]);
  });
  it('retimes transcript for overlays on the single edited video', () => {
    expect(retimeTranscript(segments, planCutRanges(segments, [0, 2], 10))).toEqual([{ inicio: 0.12, fim: 1.497, texto: 'Começo.' }, { inicio: 1.797, fim: 2.797, texto: 'Conclusão.' }]);
  });
  it('rejects an empty selection instead of deleting the entire video', () => { expect(() => planCutRanges(segments, [], 10)).toThrow('original'); });
  it('rejects out-of-source timestamps', () => { expect(() => planCutRanges([{ inicio: 9, fim: 13, texto: 'Fim' }], [0], 10)).toThrow('tempos inválidos'); });
  it('preserves natural short pauses by merging adjacent ranges', () => { expect(planCutRanges([{ inicio: 1, fim: 2, texto: 'Olá' }, { inicio: 2.3, fim: 3, texto: 'mundo.' }], [0, 1], 4)).toEqual([{ inicio: 0.88, fim: 3.18, texto: 'Olá mundo.', motivo: expect.any(String) }]); });
  it('uses word timestamps to exclude a two-second silence between spoken phrases', () => { expect(speechSegments([{ start: 0.123, end: 1, word: 'Olá' }, { start: 1.1, end: 2, word: 'mundo.' }, { start: 4, end: 5, word: 'Fim.' }])).toEqual([{ inicio: 0.123, fim: 2, texto: 'Olá mundo.' }, { inicio: 4, fim: 5, texto: 'Fim.' }]); });
  it('aligns later speech to measured rendered part durations instead of accumulating frame rounding', () => {
    const ranges = planCutRanges(segments, [0, 2], 10).map((r, i) => ({ ...r, duracaoEditada: i === 0 ? 1.7 : 1.3 }));
    expect(retimeTranscript(segments, ranges)[1]).toEqual({ inicio: 1.82, fim: 2.82, texto: 'Conclusão.' });
  });
});
