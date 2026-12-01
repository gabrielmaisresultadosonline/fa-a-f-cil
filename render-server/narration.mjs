import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { run, probeDuration } from './audio.mjs';

export function narrationFilter(source, target) {
  if (!Number.isFinite(source) || source <= 0 || !Number.isFinite(target) || target < 1 || target > 600) throw new Error('Duração de narração inválida.');
  // Preserve pitch and every spoken word. Do not truncate an overlong script.
  const speed = source / Math.max(0.5, target - Math.min(0.3, target * 0.05));
  if (speed > 1.35) throw new Error('A fala ficou longa demais. Reduza o roteiro antes de gerar novamente.');
  // A slightly short narration is slowed gently (never below 0.85) so it ends near the video end instead of leaving silence.
  return `asetpts=PTS-STARTPTS,atempo=${Math.max(0.85, speed).toFixed(3)},apad,atrim=duration=${target},aresample=48000`;
}
export async function fitNarration(bytes, target) {
  const dir = await mkdtemp(join(tmpdir(), 'motionmro-narration-'));
  try {
    const input = join(dir, 'input.mp3'), output = join(dir, 'voice.wav');
    await writeFile(input, bytes, { mode: 0o600 });
    const source = await probeDuration(input);
    const filter = narrationFilter(source, target);
    await run('ffmpeg', ['-v', 'error', '-y', '-i', input, '-af', filter, '-ac', '2', '-c:a', 'pcm_s16le', output], dir);
    return await readFile(output);
  } finally { await rm(dir, { recursive: true, force: true }); }
}