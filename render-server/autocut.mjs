import { rename } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { mkdir, writeFile, rm, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { probeDuration, hasAudio } from './audio.mjs';
import { transitionFilter, validTransition } from './transitions.mjs';

/** Even-rounded frame size (matches the scale step of each part). */
function probeSize(file) {
  return new Promise((resolve, reject) => {
    const child = spawn('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0:s=x', file], { windowsHide: true });
    let out = '';
    child.stdout.on('data', d => { out += d; });
    child.on('error', reject);
    child.on('close', () => {
      const [w, h] = out.trim().split('x').map(Number);
      if (w > 0 && h > 0) resolve({ w: Math.floor(w / 2) * 2, h: Math.floor(h / 2) * 2 }); else reject(new Error('Não foi possível ler o tamanho do vídeo.'));
    });
  });
}

export function validateCuts(cuts, duration) {
  if (!Array.isArray(cuts) || !cuts.length || cuts.length > 2000) throw new Error('Plano de cortes inválido.');
  const ranges = cuts.map(c => {
    const inicio = Number(c.inicio), fim = Number(c.fim), speed=Number(c.speed??1);
    if(!Number.isFinite(speed)||speed<0.25||speed>4)throw new Error('Velocidade inválida.');
    if (!Number.isFinite(inicio) || !Number.isFinite(fim) || inicio < 0 || fim <= inicio || fim > duration + 0.05) throw new Error('Tempos de corte inválidos.');
    if (!validTransition(c.entrada) || !validTransition(c.saida)) throw new Error('Transição inválida.');
    return { inicio, fim: Math.min(fim, duration), speed, ...(c.entrada ? { entrada: c.entrada } : {}), ...(c.saida ? { saida: c.saida } : {}) };
  });
  // Narrative reordering is valid, but two output clips may never overlap the same source audio.
  const chronological = [...ranges].sort((a, b) => a.inicio - b.inicio);
  for (let i = 1; i < chronological.length; i++) if (chronological[i].inicio < chronological[i - 1].fim - 0.001) throw new Error('Tempos de corte inválidos.');
  return ranges;
}
function ffmpeg(args, cwd, signal) {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const p = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { cwd, windowsHide: true, signal });
    let error = ''; p.stderr.on('data', d => { error = (error + d).slice(-2000); });
    p.on('error', reject); p.on('close', code => code === 0 ? resolve() : reject(new Error(`Não foi possível montar o corte: ${error}`)));
  });
}
const LOOKS = { nenhum: '', quente: 'colorbalance=rs=0.12:gs=0.03:bs=-0.12', frio: 'colorbalance=rs=-0.1:bs=0.12', pb: 'hue=s=0', sepia: 'colorchannelmixer=.393:.769:.189:0:.349:.686:.168:0:.272:.534:.131', vintage: 'curves=preset=vintage' };
/** Validated whole-video look; returns an FFmpeg filter fragment or '' when neutral. */
export function effectsFilter(effects) {
  if (!effects) return '';
  const brilho = Number(effects.brilho), contraste = Number(effects.contraste), saturacao = Number(effects.saturacao), exposicao = Number(effects.exposicao ?? 0), filtro = String(effects.filtro ?? 'nenhum');
  if (!Number.isFinite(brilho) || brilho < -0.5 || brilho > 0.5 || !Number.isFinite(contraste) || contraste < 0.5 || contraste > 2 || !Number.isFinite(saturacao) || saturacao < 0 || saturacao > 3 || !Number.isFinite(exposicao) || exposicao < -2 || exposicao > 2 || !Object.hasOwn(LOOKS, filtro)) throw new Error('Efeitos de vídeo inválidos.');
  const parts = [];
  if (Math.abs(exposicao) > 0.001) parts.push(`exposure=exposure=${exposicao.toFixed(3)}`);
  if (Math.abs(brilho) > 0.001 || Math.abs(contraste - 1) > 0.001 || Math.abs(saturacao - 1) > 0.001) parts.push(`eq=brightness=${brilho.toFixed(3)}:contrast=${contraste.toFixed(3)}:saturation=${saturacao.toFixed(3)}`);
  if (LOOKS[filtro]) parts.push(LOOKS[filtro]);
  return parts.join(',');
}
/** All edits run locally; the uploaded source is untouched, and only complete output is published. */
export async function cutVideo(dir, bytes, cuts, signal, onProgress = () => {}, effects) {
  const look = effectsFilter(effects);
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const input = join(dir, 'original');
  // Large local videos arrive already streamed to disk ({ file }); small callers may pass a Buffer.
  if (Buffer.isBuffer(bytes)) await writeFile(input, bytes, { mode: 0o600 }); else if (bytes?.file && bytes.file !== input) await rename(bytes.file, input);
  try {
    const duration = await probeDuration(input), ranges = validateCuts(cuts, duration);
    const audio = await hasAudio(input);
    const size = ranges.some(r => r.entrada || r.saida) ? await probeSize(input) : null;
    const parts = [], durations = [];
    for (const [i, range] of ranges.entries()) {
      signal.throwIfAborted();
      const part = `parte-${i}.mp4`;
      const tempo=range.speed<0.5?`atempo=0.5,atempo=${range.speed/0.5}`:range.speed>2?`atempo=2,atempo=${range.speed/2}`:`atempo=${range.speed}`;
      await ffmpeg(['-ss', String(range.inicio), '-t', String(range.fim-range.inicio), '-i', input, '-t', String((range.fim-range.inicio)/range.speed), '-map', '0:v:0', ...(audio ? ['-map', '0:a:0'] : []), '-vf', `setpts=(PTS-STARTPTS)/${range.speed},fps=30,scale=trunc(iw/2)*2:trunc(ih/2)*2${look ? ',' + look : ''}${size && (range.entrada || range.saida) ? ',' + transitionFilter(range.entrada, range.saida, (range.fim-range.inicio)/range.speed, size.w, size.h) : ''},format=yuv420p`, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-threads', '2', ...(audio ? ['-af', `asetpts=PTS-STARTPTS,${tempo},aresample=48000:async=1:first_pts=0,apad`, '-c:a', 'aac', '-ar', '48000', '-ac', '2'] : []), part], dir, signal);
      parts.push(`file '${part}'`);
      durations.push(await probeDuration(join(dir, part)));
      onProgress({ progresso: Math.floor((i + 1) / ranges.length * 90), concluidos: i + 1, total: ranges.length, fase: 'cortando' });
    }
    await writeFile(join(dir, 'partes.txt'), parts.join('\n'));
    await ffmpeg(['-f', 'concat', '-safe', '0', '-i', 'partes.txt', '-c', 'copy', '-movflags', '+faststart', 'editado.mp4'], dir, signal);
    signal.throwIfAborted();
    const editedDuration = await probeDuration(join(dir, 'editado.mp4'));
    onProgress({ progresso: 100, concluidos: ranges.length, total: ranges.length, fase: 'concluido' });
    return { duracao: editedDuration, durations };
  } finally {
    await rm(input, { force: true });
    // Preserve only the result for its short-lived owner-scoped download.
    await Promise.all(cuts.map((_, i) => rm(join(dir, `parte-${i}.mp4`), { force: true })));
    await rm(join(dir, 'partes.txt'), { force: true });
  }
}
export const readCutVideo = dir => readFile(join(dir, 'editado.mp4'));
