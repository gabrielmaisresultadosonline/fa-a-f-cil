import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { wipeOwnedFiles } from './wipe.mjs';
const me = '11111111-1111-4111-8111-111111111111', other = '22222222-2222-4222-8222-222222222222';
const exists = (p) => access(p).then(() => true, () => false);
async function seed(status = 'concluido') {
  const state = await mkdtemp(join(tmpdir(), 'mro-wipe-'));
  const put = async (p, v = 'x') => { await mkdir(join(state, p, '..'), { recursive: true }); await writeFile(join(state, p), v); };
  await put('renders/00000000-0000-4000-8000-000000000001/job.json', JSON.stringify({ userId: me, status }));
  await put('renders/00000000-0000-4000-8000-000000000001/final.mp4', 'video');
  await put('renders/00000000-0000-4000-8000-000000000002/job.json', JSON.stringify({ userId: other, status: 'concluido' }));
  await put('renders/media/00000000-0000-4000-8000-000000000003/owner.json', JSON.stringify({ user_id: me }));
  await put('renders/media/00000000-0000-4000-8000-000000000004/owner.json', JSON.stringify({ user_id: other }));
  await put(`storage/customer-assets/${me}/projetos/a/video.mp4`, 'video');
  await put(`storage/customer-assets/${me}/rosto/referencia`, 'rosto');
  await put(`storage/.meta/customer-assets/${me}/rosto/referencia.json`, '{"type":"image/png"}');
  await put(`storage/.meta/customer-assets/${me}/projetos/a/video.mp4.json`, '{}');
  await put(`storage/customer-assets/${other}/projetos/b/video.mp4`, 'video');
  await put('settings-key', 'chave'); await put('desktop-session.enc', 'sessao'); await put('native.json', '{}');
  await put('pgdata/PG_VERSION', '17');
  return state;
}
test('limpar tudo remove as criações da conta e preserva tokens, sessão, rosto e outras contas', async () => {
  const state = await seed();
  try {
    const r = await wipeOwnedFiles(state, me);
    assert.equal(r.renders, 1); assert.equal(r.media, 1); assert.ok(r.freedBytes > 0);
    assert.equal(await exists(join(state, 'renders/00000000-0000-4000-8000-000000000001')), false);
    assert.equal(await exists(join(state, 'renders/media/00000000-0000-4000-8000-000000000003')), false);
    assert.equal(await exists(join(state, `storage/customer-assets/${me}/projetos`)), false);
    assert.equal(await exists(join(state, `storage/.meta/customer-assets/${me}/projetos`)), false);
    assert.equal(await readFile(join(state, `storage/customer-assets/${me}/rosto/referencia`), 'utf8'), 'rosto');
    assert.equal(await exists(join(state, `storage/.meta/customer-assets/${me}/rosto/referencia.json`)), true);
    for (const kept of ['renders/00000000-0000-4000-8000-000000000002/job.json', 'renders/media/00000000-0000-4000-8000-000000000004/owner.json', `storage/customer-assets/${other}/projetos/b/video.mp4`, 'settings-key', 'desktop-session.enc', 'native.json', 'pgdata/PG_VERSION'])
      assert.equal(await exists(join(state, kept)), true, kept);
  } finally { await rm(state, { recursive: true, force: true }); }
});
test('limpar tudo recusa enquanto há renderização em andamento e não apaga nada', async () => {
  const state = await seed('renderizando');
  try {
    await assert.rejects(wipeOwnedFiles(state, me), /renderização em andamento/);
    assert.equal(await exists(join(state, `storage/customer-assets/${me}/projetos/a/video.mp4`)), true);
    assert.equal(await exists(join(state, 'renders/00000000-0000-4000-8000-000000000001/final.mp4')), true);
  } finally { await rm(state, { recursive: true, force: true }); }
});
test('conta inválida nunca vira caminho de pasta', async () => {
  await assert.rejects(wipeOwnedFiles(tmpdir(), '../..'), /Conta inválida/);
});
