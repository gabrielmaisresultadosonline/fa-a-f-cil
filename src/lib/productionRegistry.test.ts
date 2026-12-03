import { describe, expect, it, vi } from 'vitest';
import { ProductionRegistry } from './productionRegistry';

describe('produção independente da página',()=>{
  it('mantém histórico atualizado ao sair e voltar sem abortar ou duplicar a produção',async()=>{
    const registry=new ProductionRegistry<{log:string[]}>();
    let finish:(()=>void)|undefined;let signal:AbortSignal|undefined;
    const execute=vi.fn(async (value:{log:string[]},update:(p:{log:string[]})=>void,s:AbortSignal)=>{
      signal=s;value.log.push('Ouvindo');update(value);
      await new Promise<void>(resolve=>{finish=resolve;});
      value.log.push('Pronto');update(value);
    });
    const firstPage=vi.fn(),secondPage=vi.fn();const off=registry.subscribe('owner:video',firstPage);
    const value={log:[] as string[]};const task=registry.run('owner:video',value,execute);
    await Promise.resolve();off();
    registry.subscribe('owner:video',secondPage);
    expect(registry.get('owner:video')?.value.log).toEqual(['Ouvindo']);
    expect(registry.get('owner:video')?.busy).toBe(true);expect(signal?.aborted).toBe(false);
    expect(registry.run('owner:video',value,execute)).toBe(task);
    if(!finish)throw new Error('Não iniciou');finish();await task;
    expect(execute).toHaveBeenCalledTimes(1);expect(secondPage).toHaveBeenCalled();
    expect(value.log).toEqual(['Ouvindo','Pronto']);expect(registry.get('owner:video')).toBeUndefined();
  });
  it('mantém o resultado mais recente depois de concluir quando a sincronização entre telas está ativa',async()=>{
    const registry=new ProductionRegistry<{overlays:string[]}>(true);
    const value={overlays:['primeiro']};
    await registry.run('owner:video',value,async(_value,update)=>update({overlays:['primeiro','segundo']}));
    expect(registry.get('owner:video')).toMatchObject({busy:false,value:{overlays:['primeiro','segundo']}});
    registry.remember('owner:video',{overlays:['primeiro']});
    expect(registry.get('owner:video')?.value.overlays).toEqual(['primeiro']);
  });
  it('interrompe apenas por comando explícito, isolado por conta',async()=>{
    const registry=new ProductionRegistry<string>();const signals:AbortSignal[]=[];
    const execute=async (_value:string,_update:(value:string)=>void,signal:AbortSignal)=>{signals.push(signal);await new Promise<void>(resolve=>signal.addEventListener('abort',()=>resolve(),{once:true}));};
    const a=registry.run('a:video','A',execute),b=registry.run('b:video','B',execute);
    await Promise.resolve();registry.stop('a:video');
    expect(signals[0]?.aborted).toBe(true);expect(signals[1]?.aborted).toBe(false);
    expect(registry.get('b:video')?.value).toBe('B');registry.clear();await Promise.all([a,b]);
    expect(signals[1]?.aborted).toBe(true);
  });
});