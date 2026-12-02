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
