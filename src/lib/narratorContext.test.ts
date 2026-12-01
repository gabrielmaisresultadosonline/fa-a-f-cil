import { describe, it, expect } from 'vitest';
import { narratorContext } from './narrationPolicy';
import { imageBrief } from './imageSearch';
describe('roteiro da fala e imagens',()=>{
 it('distribui o tempo de cada cena e limita palavras pela duração',()=>{const t=narratorContext('Ideia: x',[{duracao:4,narracao:'a'},{duracao:6,narracao:'b'}],10);expect(t).toContain('Cena 1 (0.0s a 4.0s, ~8 palavras)');expect(t).toContain('Cena 2 (4.0s a 10.0s, ~12 palavras)');expect(t).toContain('Limite: 21 palavras');});
 it('mantém o pedido limitado mesmo com briefing enorme',()=>{expect(narratorContext('x'.repeat(500000),[{duracao:5}],5).length).toBeLessThan(50000);});
 it('exige fundo preenchendo o quadro e ilustração inteira com moldura',()=>{const b=imageBrief([{src:'s',width:1000,height:800,titulo:'t',credito:'',licenca:'',pagina:''}]);expect(b).toContain('object-fit:cover');expect(b).toContain('object-fit:contain');});
});
