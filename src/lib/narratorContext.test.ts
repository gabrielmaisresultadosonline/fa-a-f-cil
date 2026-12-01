import { describe, it, expect } from 'vitest';
import { narratorContext, narrationTooShort, validateNarration } from './narrationPolicy';
import { imageBrief } from './imageSearch';
describe('roteiro da fala e imagens',()=>{
 it('distribui o tempo de cada cena e limita palavras pela duração',()=>{const t=narratorContext('Ideia: x',[{duracao:4,narracao:'a'},{duracao:6,narracao:'b'}],10);expect(t).toContain('Cena 1 (0.0s a 4.0s, ~11 palavras)');expect(t).toContain('Cena 2 (4.0s a 10.0s, ~16 palavras)');expect(t).toContain('entre 24 e 32 palavras');});
 it('rejeita roteiro que deixaria metade do vídeo em silêncio',()=>{expect(narrationTooShort('palavra '.repeat(27),20)).toBe(true);expect(narrationTooShort('palavra '.repeat(50),20)).toBe(false);});
 it('mantém o pedido limitado mesmo com briefing enorme',()=>{expect(narratorContext('x'.repeat(500000),[{duracao:5}],5).length).toBeLessThan(50000);});
 it('exige fundo preenchendo o quadro e ilustração inteira com moldura',()=>{const b=imageBrief([{src:'s',width:1000,height:800,titulo:'t',credito:'',licenca:'',pagina:''}]);expect(b).toContain('object-fit:cover');expect(b).toContain('object-fit:contain');});
 it('fecha a fala com ponto final',()=>{expect(validateNarration('Obrigado por assistir,',5)).toBe('Obrigado por assistir.');expect(validateNarration('Fim!',5)).toBe('Fim!');});
});
