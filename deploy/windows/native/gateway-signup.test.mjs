// Run: node --test deploy/windows/native/gateway-signup.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'mro-gw-'));
process.env.MRO_STATE_DIR = dir;
const { signJwt, PORTS } = await import('./common.mjs');
const jwtSecret = 'fixture-secret-for-tests-only';
const anon = signJwt({ role: 'anon', exp: Math.floor(Date.now() / 1000) + 600 }, jwtSecret);
writeFileSync(join(dir, 'native.json'), JSON.stringify({ jwtSecret, superPassword: 'x', authenticatorPassword: 'x', anon, service: 'unused' }));

async function withGateway(fn) {
  const child = spawn(process.execPath, [new URL('./gateway.mjs', import.meta.url).pathname], { env: { ...process.env, MRO_STATE_DIR: dir }, stdio: ['ignore', 'pipe', 'pipe'] });
  await new Promise((ok, no) => { child.stdout.on('data', ok); child.on('exit', no); });
  try { await fn(`http://127.0.0.1:${PORTS.gateway}`); } finally { child.kill(); }
}

test('local installation refuses self-signup; accounts come from the central domain', () => withGateway(async (base) => {
  const r = await fetch(`${base}/auth/v1/signup`, { method: 'POST', headers: { apikey: anon, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'novo@example.com', password: 'segredo123' }) });
  assert.equal(r.status, 403);
  const s = await (await fetch(`${base}/auth/v1/settings`, { headers: { apikey: anon } })).json();
  assert.equal(s.disable_signup, true);
}));

test('studio and renderer never share the common developer ports', () => {
  assert.notEqual(PORTS.app, 8080);
  assert.notEqual(PORTS.render, 4400);
  assert.equal(new Set(Object.values(PORTS)).size, Object.values(PORTS).length);
});
