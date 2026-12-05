import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createNoticeRelay, gadgetLink } from './notices.mjs';
const id = '11111111-2222-4333-8444-555555555555';
test('gadget links: https or local studio paths only', () => {
  assert.equal(gadgetLink('/aulas'), 'http://localhost:8085/aulas');
  assert.equal(gadgetLink('http://evil.com'), '');
  assert.equal(gadgetLink('file:///c:/x.exe'), '');
});
test('shown notices leave the pending file after the server confirms; offline events retry', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'mro-notice-'));
  let online = false; const sent = [];
  const relay = createNoticeRelay(dir, async (n, e) => { if (!online) throw new Error('offline'); sent.push(`${n}:${e}`); });
  await relay.update([{ id, title: 'Oi', buttonUrl: 'javascript:x' }, { id: 'bad' }]);
  let pending = JSON.parse(await readFile(join(dir, 'notices/pending.json'), 'utf8'));
  assert.equal(pending.length, 1); assert.equal(pending[0].buttonUrl, '');
  await writeFile(join(dir, `notices/events/${id}-shown.evt`), 'x');
  await relay.flush(); assert.equal(sent.length, 0);
  online = true; await relay.flush();
  assert.deepEqual(sent, [`${id}:shown`]);
  pending = JSON.parse(await readFile(join(dir, 'notices/pending.json'), 'utf8'));
  assert.equal(pending.length, 0);
});
