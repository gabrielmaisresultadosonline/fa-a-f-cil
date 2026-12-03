// Run: node --test deploy/windows/desktop-account.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loginWithInstallation, isOwnerConflict, normalizeEmail, LOCAL_PLAN } from './desktop-account.mjs';

const conflict = () => Object.assign(new Error('Esta instalação pertence a outro cliente.'), { codigo: 'installation_owner' });

test('a second customer on the same PC logs in with a fresh installation instead of being refused', async () => {
  const owners = { old: 'user-a' };
  const session = { installationId: 'old', userId: 'user-a', allowPublic: true };
  const attempt = async (id) => { if (owners[id] && owners[id] !== 'user-b') throw conflict(); owners[id] = 'user-b'; return { userId: 'user-b' }; };
  const { accepted, switched } = await loginWithInstallation(session, 'Cliente@Example.com ', attempt, () => 'new');
  assert.equal(accepted.userId, 'user-b');
  assert.equal(switched, true);
  assert.equal(session.installationId, 'new');
  assert.equal(session.installations['cliente@example.com'], 'new');
  assert.equal(session.allowPublic, true);
});

test('returning to an account reuses that account installation', async () => {
  const session = { installationId: 'b-id', userId: 'user-b', installations: { 'a@x.com': 'a-id', 'b@x.com': 'b-id' } };
  const used = [];
  await loginWithInstallation(session, 'a@x.com', async (id) => { used.push(id); return { userId: 'user-a' }; }, () => 'unused');
  assert.deepEqual(used, ['a-id']);
  assert.equal(session.installationId, 'a-id');
});

test('a reinstalled copy on the same machine adopts the canonical installation returned by the VPS', async () => {
  const session = { installationId: 'new-local-id', installations: {} };
  await loginWithInstallation(session, 'cliente@example.com', async () => ({ userId: 'user-a', installationId: 'existing-central-id' }), () => 'unused');
  assert.equal(session.installationId, 'existing-central-id');
  assert.equal(session.installations['cliente@example.com'], 'existing-central-id');
});

test('other central refusals are not retried', async () => {
  let calls = 0;
  await assert.rejects(loginWithInstallation({}, 'a@x.com', async () => { calls++; throw new Error('E-mail ou senha inválidos.'); }, () => 'n'), /senha/);
  assert.equal(calls, 1);
});

test('local plan is always one the local database accepts', () => {
  assert.ok(['none', 'starter', 'creator', 'pro', 'agency'].includes(LOCAL_PLAN));
  assert.notEqual(LOCAL_PLAN, 'none');
  assert.equal(normalizeEmail(' MRO@Gmail.COM '), 'mro@gmail.com');
  assert.equal(isOwnerConflict(new Error('outra coisa')), false);
});

import { centralLoginError, waitUntilReady } from './desktop-account.mjs';

test('a wrong password from the domain is reported as a domain refusal, not a local one', () => {
  const e = centralLoginError(new Error('E-mail ou senha inválidos.'));
  assert.equal(e.status, 401);
  assert.equal(e.stage, 'central');
  assert.match(e.message, /motionmro\.com\.br recusou o acesso: E-mail ou senha inválidos/);
});

test('an unreachable domain is reported as a connection problem', () => {
  const e = centralLoginError(Object.assign(new Error('fetch failed'), { codigo: 'central_unreachable' }));
  assert.equal(e.status, 502);
  assert.match(e.message, /conectar a https:\/\/motionmro\.com\.br/);
});

test('login waits for the local data service that is still starting', async () => {
  let t = 0, calls = 0;
  const ok = await waitUntilReady(async () => ++calls >= 3, { timeoutMs: 10000, intervalMs: 1000, sleep: async (ms) => { t += ms; }, now: () => t });
  assert.equal(ok, true);
  assert.equal(calls, 3);
});

test('login gives up when the local data service never starts', async () => {
  let t = 0;
  const ok = await waitUntilReady(async () => { throw new Error('down'); }, { timeoutMs: 3000, intervalMs: 1000, sleep: async (ms) => { t += ms; }, now: () => t });
  assert.equal(ok, false);
});
