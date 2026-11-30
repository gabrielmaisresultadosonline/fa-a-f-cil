import { test } from 'node:test';
import assert from 'node:assert/strict';
import { desktopBuildOptions } from './desktop-build.mjs';

const status = { API_URL: 'http://127.0.0.1:54321', ANON_KEY: 'machine-public-fixture', SERVICE_ROLE_KEY: 'machine-private-fixture' };
test('desktop builds use the license bridge, not a stale hosted auth address', () => {
  const options = desktopBuildOptions(status, 'encryption-fixture', { VITE_SUPABASE_URL: 'https://old.example', VITE_SUPABASE_PUBLISHABLE_KEY: 'old-public-fixture' });
  assert.equal(options.envDefine, false);
  assert.equal(JSON.parse(options.vite.define['import.meta.env.VITE_SUPABASE_URL']), 'http://localhost:8085');
  assert.equal(JSON.parse(options.vite.define['import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY']), status.ANON_KEY);
});
test('desktop entry cannot be changed to hosted signup by stale build variables', () => {
  const options = desktopBuildOptions(status, 'encryption-fixture', { VITE_MRO_DEPLOYMENT_MODE: 'cloud' });
  assert.equal(JSON.parse(options.vite.define['import.meta.env.VITE_MRO_DEPLOYMENT_MODE']), 'desktop');
});
test('explicit desktop defines never contain machine service credentials', () => {
  const options = desktopBuildOptions(status, 'encryption-fixture');
  assert.ok(!JSON.stringify(options).includes(status.SERVICE_ROLE_KEY));
  assert.ok(!JSON.stringify(options).includes('encryption-fixture'));
});
test('the actual Vite configuration retains the local key and login-only mode', async () => {
  const { defineConfig } = await import('@lovable.dev/vite-tanstack-config');
  const config = await defineConfig(desktopBuildOptions(status, 'encryption-fixture'))({ command: 'serve', mode: 'development' });
  assert.equal(config.define['import.meta.env.VITE_MRO_DEPLOYMENT_MODE'], '"desktop"');
  assert.equal(config.define['import.meta.env.VITE_SUPABASE_URL'], '"http://localhost:8085"');
  assert.equal(config.define['import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY'], JSON.stringify(status.ANON_KEY));
});