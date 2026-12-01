import { test } from 'node:test';
import assert from 'node:assert/strict';
import { youtubeArguments, youtubeError, nativeYoutubeCommand, youtubeFailureKind } from './youtube.mjs';
test('Windows local resolves PowerShell through SystemRoot instead of a stale PATH',()=>{
  assert.equal(nativeYoutubeCommand('D:\\Windows'),'D:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe');
});
test('Windows browser protections return a local message without session data',()=>{
  assert.equal(youtubeFailureKind(new Error('could not decrypt cookie DPAPI session=synthetic')),'browser');
  const m=youtubeError(new Error('could not decrypt cookie DPAPI session=synthetic'),true).message;
  assert.match(m,/Firefox/);assert.ok(!m.includes('synthetic'));
});

test('YouTube explicitly uses the current Node executable with local EJS', () => {
  const args = youtubeArguments('/tmp/download.%(ext)s', 'https://youtu.be/im45iuYwIZg');
  assert.equal(args[args.indexOf('--js-runtimes') + 1], `node:${process.execPath}`);
  assert.ok(args.includes('--ignore-config'));
  assert.ok(!args.includes('--remote-components'));
});

test('title is printed after downloading, not obtained through a second simulated extraction', () => {
  const args = youtubeArguments('/tmp/download.%(ext)s', 'https://youtu.be/im45iuYwIZg', '/tmp/private-cookie-jar');
  assert.equal(args[args.indexOf('--print') + 1], 'after_move:%(title)s');
  assert.ok(args.includes('--no-simulate'));
  assert.equal(args[args.indexOf('--cookies') + 1], '/tmp/private-cookie-jar');
  assert.equal(args.at(-2), '--');
});

test('download preserves the 300 MB and single-video limits', () => {
  const args = youtubeArguments('/tmp/download.%(ext)s', 'https://youtu.be/im45iuYwIZg');
  assert.equal(args[args.indexOf('--max-filesize') + 1], '300M');
  assert.ok(args.includes('--no-playlist'));
});

test('bot confirmation takes priority over the accompanying JS runtime warning', () => {
  const message = youtubeError(new Error("No supported JavaScript runtime could be found. Sign in to confirm you’re not a bot. cookie=synthetic-test-marker")).message;
  assert.match(message, /configurar ou renovar os cookies/);
  assert.ok(!message.includes('synthetic-test-marker'));
});

test('unknown extractor errors do not expose diagnostics', () => {
  const message = youtubeError(new Error('unknown failure session=synthetic-test-marker')).message;
  assert.ok(!message.includes('synthetic-test-marker'));
  assert.match(message, /arquivo de áudio autorizado/);
});
test('rotated cookies get a specific renewal message', async () => {
  const { youtubeError } = await import('./youtube.mjs');
  const e = youtubeError(new Error('WARNING: The provided YouTube account cookies are no longer valid.\nERROR: Sign in to confirm you’re not a bot'));
  assert.match(e.message, /expiraram/);
});
