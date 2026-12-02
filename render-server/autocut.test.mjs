import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cutVideo, validateCuts } from './autocut.mjs';
import { run, probeDuration, hasAudio } from './audio.mjs';
test('cut validation rejects overlaps and out-of-source ranges', () => {
  assert.throws(() => validateCuts([{ inicio: 0, fim: 2 }, { inicio: 1, fim: 3 }], 4));
  assert.throws(() => validateCuts([{ inicio: 0, fim: 5 }], 4));
});
test('local cuts produce one complete MP4 with audio, real per-cut progress, and untouched original', async () => {
  const root = await mkdtemp(join(tmpdir(), 'mro-cut-'));
  try {
    const source = join(root, 'source.mp4');
    await run('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=30:duration=4', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=4', '-c:v', 'libx264', '-threads', '2', '-c:a', 'aac', '-shortest', source], root, () => {});
    const bytes = await readFile(source), progress = [], dir = join(root, 'edit');
    const result = await cutVideo(dir, bytes, [{ inicio: 0.123, fim: 1.123 }, { inicio: 2.123, fim: 3.123 }], new AbortController().signal, p => progress.push(p));
    assert.ok(Math.abs(result.duracao - 2) < 0.15, String(result.duracao));
    assert.ok(await hasAudio(join(dir, 'editado.mp4')));
    assert.deepEqual(progress.map(p => p.concluidos), [1, 2, 2]);
    assert.equal(progress.at(-1).progresso, 100);
    assert.deepEqual(await readFile(source), bytes);
    assert.deepEqual(await readdir(dir), ['editado.mp4']);
  } finally { await rm(root, { recursive: true, force: true }); }
});
test('interrupting after the first cut prevents publishing partial output', async () => {
  const root = await mkdtemp(join(tmpdir(), 'mro-stop-'));
  try {
    const source = join(root, 'source.mp4');
    await run('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'testsrc2=size=160x90:rate=30:duration=2', '-c:v', 'libx264', '-threads', '2', source], root, () => {});
    const controller = new AbortController(), dir = join(root, 'edit');
    await assert.rejects(cutVideo(dir, await readFile(source), [{ inicio: 0, fim: 0.5 }, { inicio: 1, fim: 1.5 }], controller.signal, () => controller.abort()));
    assert.deepEqual(await readdir(dir), []);
    assert.ok(await probeDuration(source) > 1.9);
  } finally { await rm(root, { recursive: true, force: true }); }
});
