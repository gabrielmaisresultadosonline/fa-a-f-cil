import { describe,expect,it } from 'vitest';
import { updateRequired } from './appVersion';
describe('atualização obrigatória',()=>{
  it('versão anterior à exigida precisa atualizar',()=>expect(updateRequired('2026.12.01.0900-aaa1111','2026.12.01.1323-bbb2222')).toBe(true));
  it('mesma versão não precisa',()=>expect(updateRequired('2026.12.01.1323-bbb2222','2026.12.01.1323-bbb2222')).toBe(false));
  it('versão mais nova que a exigida não precisa',()=>expect(updateRequired('2026.12.02.0100-ccc3333','2026.12.01.1323-bbb2222')).toBe(false));
  it('instalação antiga precisa atualizar',()=>expect(updateRequired('2026.11.30.3','2026.12.01.1323-bbb2222')).toBe(true));
  it('sem atualização forçada ninguém é travado',()=>expect(updateRequired('2026.11.30.3','')).toBe(false));
});
