import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { withFfmpegArgs } from './ffmpeg-command.mjs';
import { run, probeDuration } from './audio.mjs';

test('large overlay graphs leave the command line intact and shorten job paths', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'motion command spaces-'));
  try {
    const graph = '[0:v]null[b0];' + Array.from({ length: 200 }, (_, i) => `[b${i}]null[b${i + 1}]`).join(';');
    const huge = graph.repeat(4);
    assert.ok(huge.length > 8191);
    await withFfmpegArgs(['-i', join(dir, 'video principal.mp4'), '-filter_complex', huge, join(dir, 'final.mp4')], dir, async args => {
      assert.equal(args[1], 'video principal.mp4');
      assert.equal(args[2], '-/filter_complex');
      assert.equal(await readFile(join(dir, args[3]), 'utf8'), huge);
      assert.equal(args[4], 'final.mp4');
      assert.ok(args.join(' ').length < 200);
    });
    assert.deepEqual(await readdir(dir), []);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('concurrent filter files are independent and removed on failure', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'motion-filters-'));
  try {
    const paths = new Set();
    await Promise.all(['[0:v]null[a]', '[0:v]null[b]'].map(graph =>
      assert.rejects(withFfmpegArgs(['-filter_complex', graph], dir, async args => {
        paths.add(args[1]);
        assert.equal(await readFile(join(dir, args[1]), 'utf8'), graph);
        throw new Error('interrupted');
      }), /interrupted/)));
    assert.equal(paths.size, 2);
    assert.deepEqual(await readdir(dir), []);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('FFmpeg 9 accepts file-valued graphs without the removed filter_complex_script option', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'motion-ffmpeg9-'));
  try {
    await withFfmpegArgs(['-filter_complex', '[0:v]null[out]'], dir, async args => {
      if (args.includes('-filter_complex_script')) throw new Error("Unrecognized option 'filter_complex_script'.");
      assert.equal(args[0], '-/filter_complex');
      assert.equal(await readFile(join(dir, args[1]), 'utf8'), '[0:v]null[out]');
    });
    assert.deepEqual(await readdir(dir), []);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('older FFmpeg retries only unsupported file-valued option using the same private file', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'motion-ffmpeg-old-'));
  let calls = 0;
  let file;
  try {
    await withFfmpegArgs(['-filter_complex', '[0:v]null[out]'], dir, async args => {
      calls++;
      if (calls === 1) {
        file = args[1];
        assert.equal(args[0], '-/filter_complex');
        throw new Error("Unrecognized option '/filter_complex'. Error splitting the argument list: Option not found");
      }
      assert.equal(args[0], '-filter_complex_script');
      assert.equal(args[1], file);
      assert.equal(await readFile(join(dir, args[1]), 'utf8'), '[0:v]null[out]');
    });
    assert.equal(calls, 2);
    assert.deepEqual(await readdir(dir), []);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('encoding failures are not retried', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'motion-ffmpeg-error-'));
  let calls = 0;
  try {
    await assert.rejects(withFfmpegArgs(['-filter_complex', '[0:v]null[out]'], dir, async () => {
      calls++;
      throw new Error('Error while opening encoder');
    }), /Error while opening encoder/);
    assert.equal(calls, 1);
    assert.deepEqual(await readdir(dir), []);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('exports a real eight-minute MP4 with a graph exceeding the Windows CMD limit', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'motion eight minute-'));
  try {
    const filters = Array.from({ length: 500 }, (_, i) => `[b${i}]null[b${i + 1}]`);
    const graph = '[0:v]null[b0];' + filters.join(';');
    assert.ok(graph.length > 8191);
    const output = join(dir, 'final video.mp4');
    await run('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=green:s=32x32:r=1:d=480', '-filter_complex_threads', '1', '-filter_complex', graph, '-map', '[b500]', '-c:v', 'libx264', '-threads', '2', '-preset', 'ultrafast', output], dir);
    assert.equal(await probeDuration(output), 480);
    assert.deepEqual(await readdir(dir), ['final video.mp4']);
  } finally { await rm(dir, { recursive: true, force: true }); }
});