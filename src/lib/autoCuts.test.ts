import { describe, expect, it } from 'vitest';
import { planCutRanges, retimeTranscript } from './autoCuts';
import { speechSegments } from './speechSegments';
const segments = [{ inicio: 1.123, fim: 2.5, texto: 'Começo.' }, { inicio: 5, fim: 6, texto: 'Tentativa repetida.' }, { inicio: 8, fim: 9, texto: 'Conclusão.' }];
describe('Cortes inteligentes', () => {
  it('preserves millisecond timing and follows the reviewed narrative order', () => {
    const ranges = planCutRanges(segments, [2, 0], 10);
    expect(ranges).toEqual([{ inicio: 7, fim: 9.18, texto: 'Conclusão.', motivo: expect.any(String) }, { inicio: 0.123, fim: 2.68, texto: 'Começo.', motivo: expect.any(String) }]);
    expect(retimeTranscript(segments, ranges, [2, 0]).map(s => s.texto)).toEqual(['Conclusão.', 'Começo.']);
  });
  it('retimes transcript for overlays on the single edited video', () => {
    expect(retimeTranscript(segments, planCutRanges(segments, [0, 2], 10))).toEqual([{ inicio: 1, fim: 2.377, texto: 'Começo.' }, { inicio: 3.557, fim: 4.557, texto: 'Conclusão.' }]);
  });
  it('rejects an empty selection instead of deleting the entire video', () => { expect(() => planCutRanges(segments, [], 10)).toThrow('original'); });
  it('rejects out-of-source timestamps', () => { expect(() => planCutRanges([{ inicio: 9, fim: 13, texto: 'Fim' }], [0], 10)).toThrow('tempos inválidos'); });
  it('preserves natural short pauses by merging adjacent ranges', () => { expect(planCutRanges([{ inicio: 1, fim: 2, texto: 'Olá' }, { inicio: 2.3, fim: 3, texto: 'mundo.' }], [0, 1], 4)).toEqual([{ inicio: 0, fim: 3.18, texto: 'Olá mundo.', motivo: expect.any(String) }]); });
  it('uses word timestamps to exclude a two-second silence between spoken phrases', () => { expect(speechSegments([{ start: 0.123, end: 1, word: 'Olá' }, { start: 1.1, end: 2, word: 'mundo.' }, { start: 4, end: 5, word: 'Fim.' }])).toEqual([{ inicio: 0.123, fim: 2, texto: 'Olá mundo.' }, { inicio: 4, fim: 5, texto: 'Fim.' }]); });
  it('aligns later speech to measured rendered part durations instead of accumulating frame rounding', () => {
    const ranges = planCutRanges(segments, [0, 2], 10).map((r, i) => ({ ...r, duracaoEditada: i === 0 ? 1.7 : 1.3 }));
    expect(retimeTranscript(segments, ranges)[1]).toEqual({ inicio: 2.7, fim: 3.7, texto: 'Conclusão.' });
  });
  it('starts one second before a retained phrase so the first syllable is not clipped', () => {
    const range = planCutRanges([{inicio:2,fim:4,texto:'O mais importante vem agora.'}], [0], 5)[0];
    expect(range?.inicio).toBe(1); expect(range?.fim).toBeGreaterThanOrEqual(4);
  });
  it('never bridges a rejected false start even when the gap is short', () => {
    const speech = [{inicio:0,fim:1,texto:'Introdução.'},{inicio:1.02,fim:1.12,texto:'Eu, eu...'},{inicio:1.14,fim:2,texto:'Agora a frase completa.'}];
    const ranges = planCutRanges(speech,[0,2],3);
    expect(ranges).toHaveLength(2); expect(ranges[0]?.fim).toBe(1.02); expect(ranges[1]?.inicio).toBe(1.12);
    expect(retimeTranscript(speech,ranges,[0,2]).map(s=>s.texto)).toEqual(['Introdução.','Agora a frase completa.']);
  });
  it('does not resurrect a discarded take in a broad legacy range',()=>{
    expect(retimeTranscript(segments,[{inicio:0,fim:10,texto:'',motivo:''}],[0,2]).map(s=>s.texto)).toEqual(['Começo.','Conclusão.']);
  });
  it('splits the pause between moved neighbours without overlapping or duplicating their audio',()=>{
    const moved=[{inicio:0,fim:1,texto:'Primeira ideia.'},{inicio:1.1,fim:2,texto:'Segunda ideia.'}];
    const ranges=planCutRanges(moved,[1,0],3);
    expect(ranges).toEqual([{inicio:1.05,fim:2.18,texto:'Segunda ideia.',motivo:expect.any(String)},{inicio:0,fim:1.05,texto:'Primeira ideia.',motivo:expect.any(String)}]);
    expect(ranges[0]!.inicio).toBeGreaterThanOrEqual(ranges[1]!.fim);
  });
});
