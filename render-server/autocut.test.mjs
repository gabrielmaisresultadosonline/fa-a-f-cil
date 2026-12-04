import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cutVideo, validateCuts, effectsFilter } from './autocut.mjs';
import { run, probeDuration, hasAudio } from './audio.mjs';
test('cut validation accepts narrative reordering but rejects overlaps and out-of-source ranges', () => {
  assert.deepEqual(validateCuts([{ inicio: 2, fim: 3 }, { inicio: 0, fim: 1 }], 4), [{ inicio: 2, fim: 3, speed: 1 }, { inicio: 0, fim: 1, speed: 1 }]);
  assert.throws(() => validateCuts([{ inicio: 0, fim: 2 }, { inicio: 1, fim: 3 }], 4));
  assert.throws(() => validateCuts([{ inicio: 2, fim: 3 }, { inicio: 1, fim: 2.5 }], 4));
  assert.throws(() => validateCuts([{ inicio: 0, fim: 5 }], 4));
  assert.throws(() => validateCuts([{inicio:0,fim:1,speed:0}],4));
});
test('selected speed produces synchronized video and audio with unchanged source',async()=>{
  const root=await mkdtemp(join(tmpdir(),'mro-speed-'));
  try{
    const source=join(root,'source.mp4');
    await run('ffmpeg',['-y','-f','lavfi','-i','testsrc2=size=160x90:rate=30:duration=4','-f','lavfi','-i','sine=frequency=440:duration=4','-c:v','libx264','-threads','2','-c:a','aac','-shortest',source],root,()=>{});
    const bytes=await readFile(source),dir=join(root,'edit');
    const result=await cutVideo(dir,bytes,[{inicio:0,fim:2,speed:2},{inicio:2,fim:4,speed:1}],new AbortController().signal);
    assert.ok(Math.abs(result.duracao-3)<0.15,String(result.duracao));
    assert.ok(Math.abs(result.durations[0]-1)<0.1);assert.ok(Math.abs(result.durations[1]-2)<0.1);
    assert.ok(await hasAudio(join(dir,'editado.mp4')));assert.deepEqual(await readFile(source),bytes);
    const probe=await run('ffprobe',['-v','error','-show_entries','stream=codec_type,duration','-of','json',join(dir,'editado.mp4')],root,()=>{});
    const streams=JSON.parse(probe).streams;assert.ok(Math.abs(Number(streams[0].duration)-Number(streams[1].duration))<0.15);
  }finally{await rm(root,{recursive:true,force:true});}
});
test('local cuts produce one complete MP4 with audio, real per-cut progress, and untouched original', async () => {
  const root = await mkdtemp(join(tmpdir(), 'mro-cut-'));
  try {
    const source = join(root, 'source.mp4');
    await run('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=30:duration=4', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=4', '-c:v', 'libx264', '-threads', '2', '-c:a', 'aac', '-shortest', source], root, () => {});
    const bytes = await readFile(source), progress = [], dir = join(root, 'edit');
    const result = await cutVideo(dir, bytes, [{ inicio: 2.123, fim: 3.123 }, { inicio: 0.123, fim: 1.123 }], new AbortController().signal, p => progress.push(p));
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
test('positive and negative exposure really brighten and darken the MP4', async () => {
  const root = await mkdtemp(join(tmpdir(), 'mro-exposure-'));
  try {
    const source = join(root, 'source.mp4');
    await run('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'color=c=0x808080:size=160x90:rate=30:duration=1', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', source], root, () => {});
    const bytes = await readFile(source);
    const base = { brilho: 0, contraste: 1, saturacao: 1, filtro: 'nenhum' };
    await cutVideo(join(root, 'mais'), bytes, [{ inicio: 0, fim: 1, speed: 1 }], new AbortController().signal, () => {}, { ...base, exposicao: 1 });
    await cutVideo(join(root, 'menos'), bytes, [{ inicio: 0, fim: 1, speed: 1 }], new AbortController().signal, () => {}, { ...base, exposicao: -1 });
    const pixel = dir => execFileSync('ffmpeg', ['-v', 'error', '-i', join(dir, 'editado.mp4'), '-frames:v', '1', '-vf', 'scale=1:1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'])[0];
    const mais = pixel(join(root, 'mais')), menos = pixel(join(root, 'menos'));
    assert.ok(mais > 200 && menos < 110 && mais > menos * 1.5, `exposure pixels: mais=${mais}, menos=${menos}`);
  } finally { await rm(root, { recursive: true, force: true }); }
});
test('video look validates limits and actually changes the pixels', async () => {
  assert.equal(effectsFilter({ brilho: 0, contraste: 1, saturacao: 1, filtro: 'nenhum' }), '');
  assert.equal(effectsFilter({ brilho: 0, contraste: 1, saturacao: 1, exposicao: -0.5, filtro: 'nenhum' }), 'exposure=exposure=-0.500');
  assert.throws(() => effectsFilter({ brilho: 0, contraste: 1, saturacao: 1, exposicao: 3, filtro: 'nenhum' }));
  assert.throws(() => effectsFilter({ brilho: 2, contraste: 1, saturacao: 1, filtro: 'nenhum' }));
  assert.throws(() => effectsFilter({ brilho: 0, contraste: 1, saturacao: 1, filtro: 'x;rm' }));
  const root = await mkdtemp(join(tmpdir(), 'mro-look-'));
  try {
    const source = join(root, 'source.mp4');
    await run('ffmpeg', ['-y', '-f', 'lavfi', '-i', 'color=c=red:size=160x90:rate=30:duration=1', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', source], root, () => {});
    const dir = join(root, 'look');
    const result = await cutVideo(dir, await readFile(source), [{ inicio: 0, fim: 1, speed: 1 }], new AbortController().signal, () => {}, { brilho: 0, contraste: 1, saturacao: 1, filtro: 'pb' });
    assert.ok(Math.abs(result.duracao - 1) < 0.15);
    const px = execFileSync('ffmpeg', ['-v', 'error', '-i', join(dir, 'editado.mp4'), '-frames:v', '1', '-vf', 'scale=1:1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']);
    assert.ok(Math.abs(px[0] - px[1]) < 12 && Math.abs(px[1] - px[2]) < 12, `gray expected: ${[...px.subarray(0, 3)]}`);
  } finally { await rm(root, { recursive: true, force: true }); }
});
