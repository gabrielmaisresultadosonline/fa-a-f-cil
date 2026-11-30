// Run: node --test deploy/windows/native/cleanenv.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';

process.env.MRO_TOOLS_DIR = '/tools';
delete process.env.MRO_PG_BIN;
const { cleanEnv, pgBinDir } = await import('./common.mjs');

test('service PATH replaces the Windows Path instead of duplicating it', () => {
  const env = cleanEnv({ Path: 'C:\\Windows', PATH: 'C:\\pgsql\\bin;C:\\Windows', HOME: 'x' });
  assert.deepEqual(Object.keys(env).filter((k) => /^path$/i.test(k)), ['PATH']);
  assert.equal(env.PATH, 'C:\\pgsql\\bin;C:\\Windows');
});

test('PG variables from other PostgreSQL installs are dropped', () => {
  const env = cleanEnv({ PGHOST: 'other', PGPORT: '5432' });
  assert.equal(env.PGHOST, undefined);
  assert.equal(env.PGPORT, undefined);
});

test('PostgREST finds libpq in the bundled PostgreSQL bin folder', () => {
  assert.equal(pgBinDir(), join('/tools', 'pgsql', 'bin'));
});
