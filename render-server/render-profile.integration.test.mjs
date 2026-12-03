import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { RenderQueue } from './jobs.mjs';
import { normalizationFilter } from './render-profile.mjs';

const run = promisify(execFile);
for (const [width, height, outputWidth, outputHeight] of [[3840, 2160, 1920, 1080], [2160, 3840, 1080, 1920], [1280, 720, 1280, 720]]) {
  test(`background queue encodes a real ${width}x${height} source at ${outputWidth}x${outputHeight}`, { timeout: 60000 }, async () => {
    const root = await mkdtemp(join(tmpdir(), 'mro-fhd-'));
    try {
      const manifest = { userId: 'test-owner', largura: width, altura: height, fps: 30, duracao: 0.4, overlays: [], engine: 'ffmpeg' };
      const q = new RenderQueue(root, async (m, dir, progress) => {
        progress(5, 'Preparando vídeo');
        await run('ffmpeg', ['-v', 'error', '-y', '-i', join(dir, 'input.mp4'), '-vf', normalizationFilter(m), '-af', 'aresample=48000:async=1:first_pts=0', '-c:v', 'libx264', '-threads', '2', '-preset', 'veryfast', '-crf', '18', '-pix_fmt', 'yuv420p', '-c:a', 'aac', join(dir, 'final.mp4')]);
      });
      await q.init();
      const id = randomUUID();
      await q.submit(id, manifest, async (dir) => {
        await run('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `color=c=green:s=${width}x${height}:r=30:d=0.4`, '-f', 'lavfi', '-i', 'sine=frequency=440:duration=0.4', '-c:v', 'libx264', '-threads', '2', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', join(dir, 'input.mp4')]);
      });
      // No browser, polling, or connected HTTP client exists while the render runs.
      for (let i = 0; i < 600 && !['concluido', 'erro'].includes(q.get(id)?.status); i++) await new Promise((resolve) => setTimeout(resolve, 50));
      assert.equal(q.get(id)?.status, 'concluido', q.get(id)?.erro);
      const file = join(root, id, 'final.mp4');
      assert.ok((await stat(file)).size > 0);
      const { stdout } = await run('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', file]);
      const streams = JSON.parse(stdout).streams;
      const video = streams.find((s) => s.codec_type === 'video');
      const audio = streams.find((s) => s.codec_type === 'audio');
      assert.equal(video.width, outputWidth); assert.equal(video.height, outputHeight);
      assert.equal(video.avg_frame_rate, '30/1');
      assert.ok(Math.abs(Number(video.start_time) - Number(audio.start_time)) < 0.05);
      assert.ok(Math.abs(Number(video.duration) - Number(audio.duration)) < 0.1);
      const recovered = new RenderQueue(root, () => { throw new Error('Do not render twice'); });
      await recovered.init();
      assert.equal(recovered.get(id)?.progresso, 100);
    } finally { await rm(root, { recursive: true, force: true }); }
  });
}