import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, rm, readFile, readdir, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renditionsFor, masterPlaylist, TutorialStreams } from './tutorial-streams.mjs';
import { Tutorials } from './tutorials.mjs';

test('qualidades nunca passam do tamanho original', () => {
  assert.deepEqual(renditionsFor(1920, 1080).map((r) => r.size), [1080, 720, 480, 240]);
  assert.deepEqual(renditionsFor(1280, 720).map((r) => r.size), [720, 480, 240]);
  assert.deepEqual(renditionsFor(320, 180).map((r) => r.size), [180]);
});

test('vídeo vertical mantém a proporção em cada qualidade', () => {
  const [top] = renditionsFor(1080, 1920);
  assert.deepEqual([top.width, top.height], [1080, 1920]);
  const r480 = renditionsFor(1080, 1920).find((r) => r.size === 480);
  assert.deepEqual([r480.width, r480.height], [480, 854]);
});

test('lista principal aponta cada qualidade com resolução e banda', () => {
  const text = masterPlaylist(renditionsFor(1280, 720));
  assert.match(text, /RESOLUTION=1280x720[^\n]*\n720\/index\.m3u8/);
  assert.match(text, /RESOLUTION=426x240[^\n]*\n240\/index\.m3u8/);
});

const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;
test('MP4 enviado vira várias qualidades e só é servido quando publicado', { skip: !hasFfmpeg }, async () => {
  const root = await mkdtemp(join(tmpdir(), 'mro-hls-'));
  try {
    const id = '55555555-5555-4555-8555-555555555555';
    await mkdir(join(root, 'tutorials'), { recursive: true });
    const made = spawnSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc=size=1280x720:rate=30:duration=6', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=6', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', join(root, 'tutorials', id + '.mp4')]);
    assert.equal(made.status, 0);
    const tutorials = new Tutorials(root);
    const intro = { title: 'Apresentação', description: '', file: id + '.mp4', cover: '', published: false };
    await tutorials.save({ modules: [], videos: [], intro });
    while ((await tutorials.withStreams(await tutorials.read())).streams[id + '.mp4'].state !== 'ready') {
      assert.notEqual(tutorials.streams.status(id + '.mp4').state, 'failed');
      await new Promise((r) => setTimeout(r, 200));
    }
    const dir = join(root, 'tutorials', 'hls', id);
    assert.match(await readFile(join(dir, 'master.m3u8'), 'utf8'), /720\/index\.m3u8/);
    assert.ok((await readdir(join(dir, '240'))).some((f) => /^seg_\d{5}\.ts$/.test(f)));
    const res = () => ({ headers: null, writeHead(_s, h) { this.headers = h; }, end() {} });
    // Hidden presentation: the public route refuses, the admin route serves.
    await assert.rejects(tutorials.streamHls({ method: 'HEAD' }, res(), id, 'master.m3u8'));
    const adminRes = res();
    await tutorials.streamHls({ method: 'HEAD' }, adminRes, id, 'master.m3u8', true);
    assert.equal(adminRes.headers['Content-Type'], 'application/vnd.apple.mpegurl');
    await assert.rejects(tutorials.streamHls({ method: 'HEAD' }, res(), id, '../catalog.json', true));
    // A restart finds the finished conversion on disk.
    assert.equal((await new TutorialStreams(join(root, 'tutorials')).statuses([id + '.mp4']))[id + '.mp4'].state, 'ready');
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('transcodificar de novo enfileira vídeo já pronto e falho', async () => {
  const root = await mkdtemp(join(tmpdir(), 'mro-hls-retry-'));
  try {
    const a = '66666666-6666-4666-8666-666666666666', b = '77777777-7777-4777-8777-777777777777';
    const streams = new TutorialStreams(root);
    await streams.load();
    streams.ready.add(a); streams.failed.add(b);
    streams.work = async () => {}; // keep jobs queued for the assertion
    await streams.ensure([a + '.mp4', b + '.mp4']);
    assert.equal(streams.status(a + '.mp4').state, 'ready');
    assert.equal(streams.status(b + '.mp4').state, 'failed');
    await streams.retry([a + '.mp4', b + '.mp4']);
    assert.equal(streams.status(a + '.mp4').state, 'queued');
    assert.equal(streams.status(b + '.mp4').state, 'queued');
    assert.deepEqual(streams.pending, [a, b]);
  } finally { await rm(root, { recursive: true, force: true }); }
});
