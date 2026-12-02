import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, copyFile, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { denoiseAudio, run, probeDuration } from './audio.mjs';

test('RNNoise inference works with a model source containing spaces and a drive colon', { skip: !process.env.RNNOISE_TEST_MODEL }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'mro-rnnoise-'));
  const old = process.env.RNNOISE_MODEL;
  try {
    const folder = join(root, 'C: audio tools'); await mkdir(folder);
    const model = join(folder, 'sh.rnnn'); await copyFile(process.env.RNNOISE_TEST_MODEL, model);
    process.env.RNNOISE_MODEL = model;
    const input = join(root, 'source.wav');
    await run('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1:sample_rate=48000', input], root, () => {});
    const clean = await denoiseAudio(root, await readFile(input), { motor: 'economico', intensidade: 40 });
    assert.equal(clean.modelo, 'RNNoise'); assert.equal(clean.intensidade, 40); assert.ok(clean.ganho >= 0);
    const output = join(root, 'clean.wav'); await writeFile(output, clean.wav);
    assert.ok(Math.abs(await probeDuration(output) - 1) < 0.02);
    process.env.DEEPFILTER_COMMAND = join(root, 'missing-deepFilter');
    const fallback = await denoiseAudio(root, await readFile(input), { motor: 'qualidade', intensidade: 40 });
    assert.equal(fallback.modelo, 'RNNoise');
  } finally {
    if (old === undefined) delete process.env.RNNOISE_MODEL; else process.env.RNNOISE_MODEL = old;
    delete process.env.DEEPFILTER_COMMAND;
    await rm(root, { recursive: true, force: true });
  }
});
