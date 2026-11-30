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
  assert.equal(session.allowPublic, false);
});

test('returning to an account reuses that account installation', async () => {
  const session = { installationId: 'b-id', userId: 'user-b', installations: { 'a@x.com': 'a-id', 'b@x.com': 'b-id' } };
  const used = [];
  await loginWithInstallation(session, 'a@x.com', async (id) => { used.push(id); return { userId: 'user-a' }; }, () => 'unused');
  assert.deepEqual(used, ['a-id']);
  assert.equal(session.installationId, 'a-id');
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
