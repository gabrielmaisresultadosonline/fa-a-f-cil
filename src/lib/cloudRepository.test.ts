import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks=vi.hoisted(()=>({getUser:vi.fn(),from:vi.fn(),download:vi.fn()}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{auth:{getUser:mocks.getUser},from:mocks.from,storage:{from:()=>({download:mocks.download})}}}));
import { listCloudMetadata, getCloud } from './cloudRepository';
beforeEach(()=>vi.clearAllMocks());
describe('histórico leve e privado',()=>{
  it('mostra projetos mesmo com mídia indisponível sem baixar vídeos, originais ou áudios',async()=>{
    mocks.getUser.mockResolvedValue({data:{user:{id:'owner'}},error:null});
    const row={id:'video',nome:'Meu vídeo',status:'produzindo',video:{__asset:'owner/video'},originalVideo:{__asset:'owner/original'},log:[{msg:'Ouvindo'}]};
    const chain={select:vi.fn(),eq:vi.fn(),order:vi.fn(),limit:vi.fn()};
    chain.select.mockReturnValue(chain);chain.eq.mockReturnValue(chain);chain.order.mockReturnValue(chain);chain.limit.mockResolvedValue({data:[{data:row}],error:null});mocks.from.mockReturnValue(chain);
    mocks.download.mockRejectedValue(new Error('Disco lento'));
    expect(await listCloudMetadata('overlay')).toEqual([row]);
    expect(mocks.download).not.toHaveBeenCalled();expect(chain.eq).toHaveBeenCalledWith('user_id','owner');expect(chain.limit).toHaveBeenCalledWith(100);
  });
  it('continua buscando o vídeo privado ao abrir um projeto específico',async()=>{
    mocks.getUser.mockResolvedValue({data:{user:{id:'owner'}},error:null});
    const chain={select:vi.fn(),eq:vi.fn(),maybeSingle:vi.fn()};chain.select.mockReturnValue(chain);chain.eq.mockReturnValue(chain);
    chain.maybeSingle.mockResolvedValue({data:{data:{id:'video',video:{__asset:'owner/video'}}},error:null});mocks.from.mockReturnValue(chain);
    const video=new Blob(['video']);mocks.download.mockResolvedValue({data:video,error:null});
    expect(await getCloud('overlay','video')).toEqual({id:'video',video});expect(mocks.download).toHaveBeenCalledWith('owner/video');
  });
  it('junta validações concorrentes mas revalida a próxima leitura',async()=>{
    mocks.getUser.mockResolvedValue({data:{user:{id:'owner'}},error:null});
    const chain={select:vi.fn(),eq:vi.fn(),order:vi.fn(),limit:vi.fn()};chain.select.mockReturnValue(chain);chain.eq.mockReturnValue(chain);chain.order.mockReturnValue(chain);chain.limit.mockResolvedValue({data:[],error:null});mocks.from.mockReturnValue(chain);
    await Promise.all([listCloudMetadata('overlay'),listCloudMetadata('motion'),listCloudMetadata('job')]);
    expect(mocks.getUser).toHaveBeenCalledTimes(1);
    await listCloudMetadata('overlay');expect(mocks.getUser).toHaveBeenCalledTimes(2);
  });
});