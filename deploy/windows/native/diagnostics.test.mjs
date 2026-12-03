import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cleanCompleted, productionMetrics, safeYoutubeLog, safeCutLog, safeOverlayLog, operationName } from './diagnostics.mjs';
test('limpeza remove somente MP4 concluído do proprietário já sincronizado', async () => {
  const state = await mkdtemp(join(tmpdir(), 'mro-diag-'));
  try {
    const ids = [1,2,3,4].map(n => `00000000-0000-4000-8000-00000000000${n}`);
    for (const [i,id] of ids.entries()) {
      const dir = join(state,'renders',id); await mkdir(dir,{recursive:true});
      await writeFile(join(dir,'job.json'),JSON.stringify({userId:i===1?'other':'owner',status:i===2?'renderizando':'concluido'}));
      await writeFile(join(dir,'final.mp4'),'video');
    }
    assert.equal(await cleanCompleted(state,'owner',Object.fromEntries(ids.slice(0,3).map(id=>['mp4:'+id,true]))),5);
    for(const id of ids.slice(1))assert.equal(await readFile(join(state,'renders',id,'final.mp4'),'utf8'),'video');
    assert.ok(await readFile(join(state,'renders',ids[0],'job.json'),'utf8'));
  } finally { await rm(state,{recursive:true,force:true}); }
});
test('métricas usam conclusão e intervalos registrados, sem estimativas inventadas', () => {
  assert.deepEqual(productionMetrics([{data:{status:'pronto',generationDurationMs:3000,log:[{t:100},{t:10000000}]}},{data:{status:'erro'}}],[{job:{status:'concluido',inicio:1000,fim:6000}},{job:{status:'renderizando'}}]),{generated:1,rendered:1,generationMs:3000,renderMs:5000});
  assert.equal(productionMetrics([{data:{status:'pronto'}}],[]).generationMs,null);
});
test('logs não mostram sessões nem registros de outra conta', async () => {
  const state=await mkdtemp(join(tmpdir(),'mro-logs-'));
  try { await mkdir(join(state,'logs'));await writeFile(join(state,'logs','render.log'),'cookie=synthetic\nMRO_YOUTUBE other 2026-11-30T21:45:00.000Z concluido\nMRO_YOUTUBE owner 2026-11-30T21:45:00.000Z falha browser\nMRO_YOUTUBE owner token=synthetic\n');assert.deepEqual(await safeYoutubeLog(state,'owner'),['2026-11-30T21:45:00.000Z falha browser']); }
  finally {await rm(state,{recursive:true,force:true});}
});
test('overlay logs show only this owner and never credentials',async()=>{
  const state=await mkdtemp(join(tmpdir(),'mro-overlay-logs-'));
  try {
    await mkdir(join(state,'logs'));
    await writeFile(join(state,'logs','render.log'),'MRO_OVERLAY other 2026-12-03T23:00:00.000Z Overlay aaaa: salvo 1/2 prontos\nMRO_OVERLAY owner 2026-12-03T23:00:01.000Z Overlay bbbb: salvo 19/19 prontos · status pronto\nMRO_OVERLAY owner 2026-12-03T23:00:02.000Z token=fixture\nMRO_OVERLAY owner sem data\n');
    assert.deepEqual(await safeOverlayLog(state,'owner'),['2026-12-03T23:00:01.000Z Overlay bbbb: salvo 19/19 prontos · status pronto']);
  } finally {await rm(state,{recursive:true,force:true});}
});
test('cut logs include real stages and network codes but never credentials or another owner',async()=>{
  const state=await mkdtemp(join(tmpdir(),'mro-cut-logs-'));
  try {
    await mkdir(join(state,'logs'));
    await writeFile(join(state,'logs','render.log'),'MRO_CUT other 2026-12-02T04:00:00.000Z concluido\nMRO_CUT owner 2026-12-02T04:00:00.000Z cortando 1/3\nMRO_CUT owner 2026-12-02T04:00:01.000Z falha conexao ECONNREFUSED\nMRO_CUT owner token=fixture\nMRO_CUT owner 2026-12-02T04:00:01.000Z falha conexao Bearer fixture\n');
    assert.deepEqual(await safeCutLog(state,'owner'),['2026-12-02T04:00:00.000Z cortando 1/3','2026-12-02T04:00:01.000Z falha conexao ECONNREFUSED']);
    assert.equal(operationName('/render/media/autocut/task'),'Cortes automáticos');
    assert.equal(operationName('/auth/v1/user'),'Sessão local');
  } finally {await rm(state,{recursive:true,force:true});}
});