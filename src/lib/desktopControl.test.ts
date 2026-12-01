import { describe,it,expect } from 'vitest';
import { desktopControl,desktopOnline,type ControlLicense } from './desktopControl';
const now=Date.parse('2026-12-01T12:00:00Z');
const active:ControlLicense={enabled:true,plan_type:'anual',expires_at:'2027-12-01T12:00:00Z',access_status:'active',block_reason:'',message:'Aviso do administrador',message_id:'123'};
describe('controle central do localhost',()=>{
 it('libera plano ativo e entrega a mensagem',()=>{expect(desktopControl(active,false,now)).toEqual({allowed:true,reason:'',message:'Aviso do administrador',messageId:'123'});});
 it('pausa bloqueia inclusive administrador e preserva motivo',()=>{expect(desktopControl({...active,access_status:'paused',block_reason:'Pagamento pendente'},true,now)).toMatchObject({allowed:false,reason:'Pagamento pendente'});});
 it('cancelamento bloqueia plano vitalício',()=>{expect(desktopControl({...active,access_status:'cancelled',plan_type:'vitalicio'},false,now).allowed).toBe(false);});
 it('expiração bloqueia no instante do vencimento',()=>{expect(desktopControl({...active,expires_at:new Date(now).toISOString()},false,now).allowed).toBe(false);});
 it('desativação bloqueia acesso',()=>{expect(desktopControl({...active,enabled:false},false,now).allowed).toBe(false);});
 it('cliente sem licença não entra',()=>{expect(desktopControl(null,false,now).allowed).toBe(false);});
 it('presença exige atividade do estúdio nos últimos 30 segundos',()=>{expect(desktopOnline(new Date(now-29000).toISOString(),now)).toBe(true);expect(desktopOnline(new Date(now-30000).toISOString(),now)).toBe(false);});
});
