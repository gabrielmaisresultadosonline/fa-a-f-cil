import { beforeEach, expect, it, vi } from 'vitest';
import type { OverlayProject } from './overlays';
const m=vi.hoisted(()=>({save:vi.fn(),fetch:vi.fn(),agent:vi.fn()}));
vi.mock('./overlays',()=>({saveOverlay:m.save}));
vi.mock('./renderAuth',()=>({renderFetch:m.fetch}));
vi.mock('./serverRender',()=>({servidorUrl:()=>'/render'}));
vi.mock('./ai',()=>({callAgent:m.agent}));
vi.mock('./transcribe',()=>({transcribe:vi.fn()}));
import { autoCutOverlay } from './autoCutPipeline';
import { cutReviewBlocks } from './cutReview';
const project=():OverlayProject=>({id:'p',nome:'Teste',criadoEm:1,atualizadoEm:1,video:new Blob(['original']),largura:320,altura:180,duracao:4,sons:true,status:'produzindo',overlays:[],log:[],cortesAutomaticos:true,originalTranscricao:[{inicio:0,fim:1,texto:'Uma frase completa.'},{inicio:2,fim:3,texto:'Conclusão.'}]});
beforeEach(()=>{vi.resetAllMocks();m.agent.mockResolvedValue({text:'{"manter":[0,1]}'});m.save.mockResolvedValue(undefined);m.fetch.mockResolvedValueOnce(Response.json({tarefa:'task'})).mockResolvedValueOnce(Response.json({fase:'concluido',progresso:100,concluidos:1,durations:[3.18],duracao:3.18})).mockResolvedValueOnce(new Response(new Blob(['edited'],{type:'video/mp4'})));});
it('does not replace the original when saving the complete edited video fails',async()=>{const p=project(),source=p.video;m.save.mockRejectedValueOnce(new Error('Entre na sua conta'));await expect(autoCutOverlay(p,vi.fn(),new AbortController().signal)).rejects.toThrow('Entre na sua conta');expect(p.video).toBe(source);expect(p.duracao).toBe(4);expect(p.cortesAutomaticos).toBe(true);});
it('saves edited output and original before updating the preview',async()=>{const p=project(),source=p.video,update=vi.fn();await autoCutOverlay(p,update,new AbortController().signal);expect(p.video).not.toBe(source);expect(p.originalVideo).toBe(source);expect(p.duracao).toBe(3.18);expect(p.cortesAutomaticos).toBe(false);expect(m.save).toHaveBeenCalledWith(expect.objectContaining({originalVideo:source,duracao:3.18}),undefined,expect.objectContaining({remover:"corte"}));});
it('reviews before rendering and restores a good phrase incorrectly removed in the first pass',async()=>{
  m.agent.mockReset();m.agent.mockResolvedValueOnce({text:'{"manter":[0]}'}).mockResolvedValueOnce({text:'{"manter":[0,1]}'});
  const p=project();await autoCutOverlay(p,vi.fn(),new AbortController().signal);
  expect(m.agent).toHaveBeenCalledTimes(2);
  expect(m.agent.mock.invocationCallOrder[1]).toBeLessThan(m.fetch.mock.invocationCallOrder[0]??0);
  expect(p.transcricao?.map(s=>s.texto)).toEqual(['Uma frase completa.','Conclusão.']);
});
it('uses the globally reviewed better take instead of both broken and repeated phrases',async()=>{
  m.agent.mockReset();m.agent.mockResolvedValueOnce({text:'{"manter":[0,1]}'}).mockResolvedValueOnce({text:'{"manter":[1]}'});
  m.fetch.mockReset();m.fetch.mockResolvedValueOnce(Response.json({tarefa:'task'})).mockResolvedValueOnce(Response.json({fase:'concluido',progresso:100,concluidos:1,durations:[2.18],duracao:2.18})).mockResolvedValueOnce(new Response(new Blob(['edited'])));
  const p=project();p.originalTranscricao=[{inicio:0,fim:1,texto:'Hoje eu vou mostrar como funciona'},{inicio:2,fim:3,texto:'Hoje eu vou mostrar como funciona o editor.'}];
  await autoCutOverlay(p,vi.fn(),new AbortController().signal);
  expect(p.transcricao?.map(s=>s.texto)).toEqual(['Hoje eu vou mostrar como funciona o editor.']);
  expect(p.cutRanges?.[0]?.inicio).toBe(1);
});
it('does not start cutting when the final whole-video review is invalid',async()=>{
  m.agent.mockReset();m.agent.mockResolvedValueOnce({text:'{"manter":[0,1]}'}).mockResolvedValueOnce({text:'{"manter":[999]}'});
  const p=project(),original=p.video;
  await expect(autoCutOverlay(p,vi.fn(),new AbortController().signal)).rejects.toThrow('original');
  expect(m.fetch).not.toHaveBeenCalled();expect(p.video).toBe(original);expect(m.save).not.toHaveBeenCalled();
});
it('allows cancellation during the final review before any cut is sent',async()=>{
  const controller=new AbortController();m.agent.mockReset();m.agent.mockResolvedValueOnce({text:'{"manter":[0,1]}'}).mockImplementationOnce(async()=>{controller.abort();return {text:'{"manter":[0,1]}'};});
  await expect(autoCutOverlay(project(),vi.fn(),controller.signal)).rejects.toThrow();
  expect(m.fetch).not.toHaveBeenCalled();
});
it('reviews every chapter together and can keep a better take from a later chapter',async()=>{
  const p=project();p.duracao=500;p.originalTranscricao=Array.from({length:160},(_,i)=>({inicio:i*3,fim:i*3+2,texto:`Ideia ${i}: ${'explicação '.repeat(60)}.`}));
  const blocks=cutReviewBlocks(p.originalTranscricao);expect(blocks).toHaveLength(2);
  m.agent.mockReset();for(const [i,block] of blocks.entries())m.agent.mockResolvedValueOnce({text:JSON.stringify({manter:[block.indices[0]],resumo:`A parte ${i} contém explicações completas e suas retomadas.`})});
  m.agent.mockResolvedValueOnce({text:'{"manter":[159]}'});
  m.fetch.mockReset();m.fetch.mockResolvedValueOnce(Response.json({tarefa:'task'})).mockResolvedValueOnce(Response.json({fase:'concluido',progresso:100,concluidos:1,durations:[3.18],duracao:3.18})).mockResolvedValueOnce(new Response(new Blob(['edited'])));
  await autoCutOverlay(p,vi.fn(),new AbortController().signal);
  expect(m.agent).toHaveBeenCalledTimes(3);expect(p.transcricao?.map(s=>s.texto)).toEqual([p.originalTranscricao[159]?.texto]);
  expect(m.agent.mock.invocationCallOrder[2]).toBeLessThan(m.fetch.mock.invocationCallOrder[0]??0);
});
it('does not cut a long video if any chapter has no complete-discourse map',async()=>{
  const p=project();p.duracao=500;p.originalTranscricao=Array.from({length:160},(_,i)=>({inicio:i*3,fim:i*3+2,texto:`Ideia ${i}: ${'explicação '.repeat(60)}`}));
  m.agent.mockReset();m.agent.mockResolvedValueOnce({text:'{"manter":[0]}'});
  await expect(autoCutOverlay(p,vi.fn(),new AbortController().signal)).rejects.toThrow('contexto do vídeo inteiro');
  expect(m.fetch).not.toHaveBeenCalled();
});
it('moves a complete WhatsApp call to action to the end and retimes speech and overlays in that order',async()=>{
  const p=project();p.duracao=8;p.originalTranscricao=[
    {inicio:0,fim:1,texto:'Olá, bem vindo.'},
    {inicio:2,fim:3,texto:'Agora conecte o número.'},
    {inicio:4,fim:5,texto:'Falo com vocês no WhatsApp para qualquer dúvida.'},
    {inicio:6,fim:7,texto:'Esse é o passo principal.'},
  ];
  m.agent.mockReset();m.agent.mockResolvedValueOnce({text:'{"manter":[0,1,2,3]}'}).mockResolvedValueOnce({text:'{"manter":[0,3,1,2]}'});
  m.fetch.mockReset();m.fetch.mockResolvedValueOnce(Response.json({tarefa:'task'})).mockResolvedValueOnce(Response.json({fase:'concluido',progresso:100,concluidos:3,durations:[1.18,1.68,3.68],duracao:6.54})).mockResolvedValueOnce(new Response(new Blob(['edited'])));
  await autoCutOverlay(p,vi.fn(),new AbortController().signal);
  expect(p.transcricao?.map(s=>s.texto)).toEqual(['Olá, bem vindo.','Esse é o passo principal.','Agora conecte o número.','Falo com vocês no WhatsApp para qualquer dúvida.']);
  expect(p.cutRanges?.map(r=>r.inicio)).toEqual([0,5.5,1.5]);
  expect(p.log.at(-1)?.msg).toContain('reorganizados');
});
it('cortes inteligentes mantêm os overlays já prontos na nova linha do tempo',async()=>{
  const p=project();const base={tipo:'titulo',texto:'A',posicao:'centro',descricao:'',camera:'punch'};
  p.overlays=[{...base,id:'pronto',inicio:2.1,fim:2.9,html:'<html>ok</html>'},{...base,id:'pendente',inicio:0.1,fim:0.9}];
  await autoCutOverlay(p,vi.fn(),new AbortController().signal);
  expect(p.overlays.map(o=>[o.id,o.html])).toEqual([['pronto','<html>ok</html>']]);
  expect(p.overlays[0]!.fim).toBeLessThanOrEqual(p.duracao);
});
