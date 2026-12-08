import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { countsAsActivity, createActivityTracker, isIdle, rendersInProgress, IDLE_LIMIT_MS } from './activity.mjs';

test('uma hora sem uso encerra; menos que isso não', () => {
  assert.equal(IDLE_LIMIT_MS, 3600000);
  assert.equal(isIdle(0, 3600000), true);
  assert.equal(isIdle(0, 3599999), false);
});
test('consultas automáticas de uma aba aberta não contam como uso', () => {
  for (const p of ['/desktop/control', '/desktop/health', '/desktop/status', '/desktop/logs']) assert.equal(countsAsActivity(p, 'GET'), false);
  assert.equal(countsAsActivity('/auth/v1/token', 'POST', true), false);
  assert.equal(countsAsActivity('/rest/v1/customer_projects', 'GET'), false);
});
test('mexer, criar, salvar e renderizar contam como uso', () => {
  assert.equal(countsAsActivity('/desktop/activity', 'POST'), true);
  assert.equal(countsAsActivity('/_serverFn/abc', 'POST'), true);
  assert.equal(countsAsActivity('/rest/v1/customer_projects', 'POST'), true);
  assert.equal(countsAsActivity('/render/jobs/x', 'POST'), true);
});
test('renderização em andamento mantém o uso mesmo sem pedidos', async () => {
  const state = await mkdtemp(join(tmpdir(), 'mro-act-'));
  try {
    const id = '00000000-0000-4000-8000-000000000001', dir = join(state, 'renders', id);
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, 'job.json'), JSON.stringify({ status: 'renderizando' }));
    assert.equal(await rendersInProgress(state), 1);
    let t = 1000;
    const tracker = createActivityTracker(state, { now: () => t });
    t += IDLE_LIMIT_MS; await tracker.tick();
    assert.equal(isIdle(tracker.last(), t), false);
    await writeFile(join(dir, 'job.json'), JSON.stringify({ status: 'concluido' }));
    assert.equal(await rendersInProgress(state), 0);
    t += IDLE_LIMIT_MS; await tracker.tick();
    assert.equal(isIdle(tracker.last(), t), true);
    assert.equal(JSON.parse(await readFile(tracker.file, 'utf8')).last, new Date(1000 + IDLE_LIMIT_MS).toISOString());
  } finally { await rm(state, { recursive: true, force: true }); }
});
test('pedido longo ainda aberto mantém o uso até terminar', async () => {
  const state = await mkdtemp(join(tmpdir(), 'mro-act-'));
  try {
    let t = 0;
    const tracker = createActivityTracker(state, { now: () => t, busy: () => 0 });
    const end = tracker.begin();
    t = IDLE_LIMIT_MS * 2; await tracker.tick();
    assert.equal(isIdle(tracker.last(), t), false);
    end(); t += IDLE_LIMIT_MS; await tracker.tick();
    assert.equal(isIdle(tracker.last(), t), true);
  } finally { await rm(state, { recursive: true, force: true }); }
});
