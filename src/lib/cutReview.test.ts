import { describe, expect, it } from 'vitest';
import { cutReviewBlocks, parseCutReview, removeRedundantRetakes } from './cutReview';
import type { Segmento } from './overlays';
const speech = (texts:string[]):Segmento[] => texts.map((texto,i)=>({inicio:i*3,fim:i*3+2,texto}));
describe('Revisão das melhores falas',()=>{
  it('drops the broken first attempt and keeps its complete retake',()=>{
    const transcript=speech(['Hoje eu vou mostrar como funciona','Hoje eu vou mostrar como funciona o nosso editor de vídeos.']);
    expect(removeRedundantRetakes(transcript,[0,1])).toEqual([1]);
  });
  it('does not leave identical consecutive spoken phrases side by side',()=>{
    const transcript=speech(['Você pode editar o vídeo no seu computador.','Você pode editar o vídeo no seu computador.']);
    expect(removeRedundantRetakes(transcript,[0,1])).toEqual([1]);
  });
  it('recognizes an ellipsis-marked false start before its complete retake',()=>{
    expect(removeRedundantRetakes(speech(['Hoje eu vou mostrar como funciona...','Hoje eu vou mostrar como funciona o editor.']),[0,1])).toEqual([1]);
  });
  it('keeps the earlier complete take when the later attempt is broken',()=>{
    expect(removeRedundantRetakes(speech(['Hoje eu vou mostrar como funciona o editor.','Hoje eu vou mostrar como funciona...']),[0,1])).toEqual([0]);
  });
  it('preserves negations and corrected facts instead of treating them as identical takes',()=>{
    expect(removeRedundantRetakes(speech(['Você pode editar o vídeo no computador.','Você não pode editar o vídeo no computador.','O valor para este projeto é 97 reais.','O valor para este projeto é 197 reais.']),[0,1,2,3])).toEqual([0,1,2,3]);
  });
  it('preserves a complete useful phrase followed by a new complement',()=>{
    expect(removeRedundantRetakes(speech(['Hoje eu vou mostrar como funciona.','Hoje eu vou mostrar como funciona também a parte de áudio.']),[0,1])).toEqual([0,1]);
  });
  it('does not discard unique speech or blindly replace the take chosen by the review',()=>{
    const transcript=speech(['Você pode editar o vídeo no seu computador.','Você pode editar o vídeo no seu computador.','Depois você pode exportar o arquivo em MP4.']);
    expect(removeRedundantRetakes(transcript,[0,2])).toEqual([0,2]);
  });
  it('retains a later recap outside the nearby retake window',()=>{
    const transcript=[{inicio:0,fim:2,texto:'Você pode editar o vídeo no seu computador.'},{inicio:60,fim:62,texto:'Você pode editar o vídeo no seu computador.'}];
    expect(removeRedundantRetakes(transcript,[0,1])).toEqual([0,1]);
  });
  it('keeps a 101-segment video together instead of splitting its repeated takes at index 100',()=>{
    const transcript=Array.from({length:101},(_,i)=>({inicio:i*2,fim:i*2+1,texto:`Fala ${i}.`}));
    expect(cutReviewBlocks(transcript)).toHaveLength(1);
    expect(cutReviewBlocks(transcript)[0]?.indices).toEqual(transcript.map((_,i)=>i));
  });
  it('bounds long requests by characters without losing or reordering any segment',()=>{
    const transcript=speech(Array.from({length:20},(_,i)=>`${i}: ${'fala '.repeat(20)}`));
    const blocks=cutReviewBlocks(transcript,500);
    expect(blocks.length).toBeGreaterThan(1);
    expect(blocks.every(b=>b.contexto.length<=500)).toBe(true);
    expect(blocks.flatMap(b=>b.indices)).toEqual(transcript.map((_,i)=>i));
  });
  it('rejects invented indices and preserves the exact reviewed narrative order',()=>{
    expect(()=>parseCutReview('{"manter":[3]}',[0,1])).toThrow('original');
    expect(parseCutReview('{"manter":[1,0,1]}',[0,1]).selected).toEqual([1,0]);
  });
  it('does not silently truncate the whole-discourse map',()=>{
    expect(()=>parseCutReview(JSON.stringify({manter:[0],resumo:'x'.repeat(5001)}),[0])).toThrow('original');
  });
});
import { speechSegments } from './speechSegments';
describe('restarted greeting inside one breath', () => {
  const text = 'Olá seja muito bem vindo para você que está aqui Olá muito bem vindo para você que está aqui agora na Zap MRO.';
  const words = text.split(' ').map((word, i) => ({ start: i * 0.3, end: i * 0.3 + 0.25, word }));
  it('splits the retake and drops the first attempt', () => {
    const segs = speechSegments(words);
    expect(segs.length).toBe(2);
    expect(removeRedundantRetakes(segs, [0, 1])).toEqual([1]);
  });
});
import { ensureClosing as closing } from './cutReview';
describe('ensureClosing', () => {
  const seg = (t: string, i: number) => ({ inicio: i * 3, fim: i * 3 + 2, texto: t });
  it('restores the recorded conclusion dropped by the reviewer', () => {
    const t = ['Olá, bem vindo.', 'Primeiro passo é conectar.', 'Segundo passo é enviar.', 'Obrigado e até o próximo vídeo.'].map(seg);
    expect(closing(t, [0, 1])).toEqual([0, 1, 2, 3]);
  });
  it('completes a kept sentence cut before its end', () => {
    const t = ['Olá, bem vindo.', 'Agora você vai', 'conectar o número.', 'Tchau.'].map(seg);
    expect(closing(t, [0, 1, 3])).toEqual([0, 1, 2, 3]);
  });
  it('moves a complete WhatsApp call to action to the ending without changing its words', () => {
    const t = ['Olá, bem vindo.', 'Agora conecte o número.', 'Falo com vocês no WhatsApp para qualquer dúvida.', 'Esse é o passo principal.'].map(seg);
    expect(closing(t, [0, 3, 1, 2])).toEqual([0, 3, 1, 2]);
  });
  it('inserts a restored continuation next to its moved sentence', () => {
    const t = ['Olá, bem vindo.', 'Agora você vai', 'conectar o número.', 'Tchau.'].map(seg);
    expect(closing(t, [3, 0, 1])).toEqual([3, 0, 1, 2]);
  });
});
describe('ordem narrativa protegida contra retomadas',()=>{
  it('mantém a sequência escolhida depois da conferência de segurança',()=>{
    const t=speech(['Abertura completa.','Explicação principal completa.','Falo com vocês no WhatsApp para qualquer dúvida.']);
    expect(removeRedundantRetakes(t,closing(t,[2,0,1]))).toEqual([2,0,1]);
  });
});
