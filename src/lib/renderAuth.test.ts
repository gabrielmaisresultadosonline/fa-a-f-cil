import { beforeEach, expect, it, vi } from 'vitest';
const m=vi.hoisted(()=>({getSession:vi.fn(),refreshSession:vi.fn()}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{auth:m}}));
import { renderFetch } from './renderAuth';
beforeEach(()=>{vi.resetAllMocks();m.getSession.mockResolvedValue({data:{session:{access_token:'expired-fixture'}}});m.refreshSession.mockResolvedValue({data:{session:{access_token:'renewed-fixture'}},error:null});});
it('renews 401 once and uses the new bearer to read a completed cut',async()=>{const f=vi.fn().mockResolvedValueOnce(new Response('',{status:401})).mockResolvedValueOnce(Response.json({fase:'concluido'}));vi.stubGlobal('fetch',f);try{expect((await renderFetch('/render/media/autocut/task')).status).toBe(200);expect(m.refreshSession).toHaveBeenCalledOnce();expect(new Headers(f.mock.calls[1]?.[1]?.headers).get('Authorization')).toBe('Bearer renewed-fixture');}finally{vi.unstubAllGlobals();}});
it('does not retry 403 central block or ownership refusal',async()=>{const f=vi.fn().mockResolvedValue(new Response('',{status:403}));vi.stubGlobal('fetch',f);try{expect((await renderFetch('/render/media/autocut/task')).status).toBe(403);expect(m.refreshSession).not.toHaveBeenCalled();expect(f).toHaveBeenCalledOnce();}finally{vi.unstubAllGlobals();}});
