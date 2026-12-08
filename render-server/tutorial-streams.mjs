// Adaptive streaming for admin-uploaded videos: every MP4 becomes an HLS ladder
// (several qualities in short segments) so players pick what the device and connection handle.
import { spawn } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { mkdir, rm, rename, writeFile, stat, readdir } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { join } from 'node:path';

const LADDER = [
  { size: 1080, video: 5000, audio: 160 },
  { size: 720, video: 2800, audio: 128 },
  { size: 480, video: 1400, audio: 128 },
  { size: 240, video: 400, audio: 64 },
];
const SEGMENT_SECONDS = 4;
const idPattern = /^[0-9a-f-]{36}$/;
const even = (n) => Math.max(2, Math.round(n / 2) * 2);

/** Qualities to produce for a source, never upscaling: `size` is the shorter side. */
export function renditionsFor(width, height) {
  const short = Math.min(width, height);
  if (!Number.isFinite(short) || short <= 0) throw new Error('Vídeo sem imagem.');
  const list = LADDER.filter((r) => r.size <= short);
  const base = list.length ? list : [{ ...LADDER[LADDER.length - 1], size: even(short) }];
  return base.map((r) => {
    const scale = r.size / short;
    return { ...r, width: width >= height ? even(width * scale) : r.size, height: width >= height ? r.size : even(height * scale) };
  });
}

export function masterPlaylist(renditions) {
  const lines = ['#EXTM3U', '#EXT-X-VERSION:3'];
  for (const r of renditions) {
    lines.push(`#EXT-X-STREAM-INF:BANDWIDTH=${Math.round((r.video + r.audio) * 1100)},RESOLUTION=${r.width}x${r.height},NAME="${r.size}p"`, `${r.size}/index.m3u8`);
  }
  return lines.join('\n') + '\n';
}

export function transcodeArgs(input, outDir, renditions) {
  const split = renditions.map((_, i) => `[s${i}]`).join('');
  const scales = renditions.map((r, i) => `[s${i}]scale=${r.width}:${r.height}:flags=bicubic,setsar=1[o${i}]`).join(';');
  const args = ['-y', '-v', 'error', '-nostdin', '-i', input, '-filter_complex', `[0:v:0]split=${renditions.length}${split};${scales}`];
  renditions.forEach((r, i) => {
    args.push(
      '-map', `[o${i}]`, '-map', '0:a:0?', '-sn', '-dn', '-map_metadata', '-1',
      '-c:v', 'libx264', '-preset', 'veryfast', '-profile:v', r.size >= 720 ? 'high' : 'main', '-pix_fmt', 'yuv420p',
      '-crf', '23', '-maxrate', `${r.video}k`, '-bufsize', `${r.video * 2}k`,
      '-force_key_frames', `expr:gte(t,n_forced*${SEGMENT_SECONDS})`, '-sc_threshold', '0',
      '-c:a', 'aac', '-b:a', `${r.audio}k`, '-ac', '2', '-ar', '48000',
      '-f', 'hls', '-hls_time', String(SEGMENT_SECONDS), '-hls_playlist_type', 'vod', '-hls_flags', 'independent_segments',
      '-hls_segment_filename', join(outDir, String(r.size), 'seg_%05d.ts'), join(outDir, String(r.size), 'index.m3u8'),
    );
  });
  args.push('-progress', 'pipe:1', '-nostats');
  return args;
}

function capture(cmd, args) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { shell: false, windowsHide: true });
    let out = '', err = '';
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.on('data', (d) => { err = (err + d).slice(-2000); });
    p.on('error', reject);
    p.on('close', (code) => (code === 0 ? resolve(out) : reject(new Error(`${cmd} saiu com código ${code}: ${err.trim()}`))));
  });
}

async function probe(input) {
  const info = JSON.parse(await capture('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height:stream_tags=rotate:stream_side_data=rotation:format=duration', '-of', 'json', input]));
  const s = info.streams?.[0];
  if (!s) throw new Error('Vídeo sem imagem.');
  const rotation = Math.abs(Number(s.side_data_list?.find((d) => d.rotation !== undefined)?.rotation ?? s.tags?.rotate ?? 0));
  const turned = rotation === 90 || rotation === 270;
  return { width: turned ? s.height : s.width, height: turned ? s.width : s.height, duration: Number(info.format?.duration) || 0 };
}

export class TutorialStreams {
  /** @param dir folder that holds the uploaded `<id>.mp4` files */
  constructor(dir) {
    this.dir = dir;
    this.root = join(dir, 'hls');
    this.jobs = new Map(); // id -> { state: 'queued' | 'processing', progress }
    this.ready = new Set();
    this.failed = new Set();
    this.pending = [];
    this.running = false;
    this.loaded = null;
  }

  load() {
    this.loaded ||= (async () => {
      await mkdir(this.root, { recursive: true });
      for (const name of await readdir(this.root)) {
        if (name.endsWith('.tmp')) await rm(join(this.root, name), { recursive: true, force: true });
        else if (name.endsWith('.failed')) this.failed.add(name.slice(0, 36));
        else if (idPattern.test(name)) this.ready.add(name);
      }
    })();
    return this.loaded;
  }

  status(file) {
    const id = file.slice(0, 36);
    // A running job wins, so a forced re-conversion shows its progress while the old ladder keeps playing.
    const job = this.jobs.get(id);
    if (job) return { state: job.state, progress: job.progress };
    if (this.ready.has(id)) return { state: 'ready', progress: 100 };
    if (this.failed.has(id)) return { state: 'failed', progress: 0 };
    return { state: 'queued', progress: 0 };
  }

  async statuses(files) {
    await this.load();
    return Object.fromEntries(files.map((f) => [f, this.status(f)]));
  }

  /** Queues every listed MP4 that has no finished or failed conversion yet. */
  async ensure(files, force = false) {
    await this.load();
    for (const file of files) {
      const id = file.slice(0, 36);
      if (!idPattern.test(id) || this.jobs.has(id) || (!force && (this.ready.has(id) || this.failed.has(id)))) continue;
      this.jobs.set(id, { state: 'queued', progress: 0 });
      this.pending.push(id);
    }
    void this.work();
  }

  /** Converts the listed MP4s again, even ones already finished; the current ladder keeps playing until the new one replaces it. */
  async retry(files) {
    await this.load();
    const list = Array.isArray(files) ? files : [files];
    for (const file of list) {
      const id = file.slice(0, 36);
      if (!idPattern.test(id)) throw new Error('Arquivo inválido.');
      this.failed.delete(id);
      await rm(join(this.root, id + '.failed'), { force: true });
    }
    await this.ensure(list, true);
  }

  async work() {
    if (this.running) return;
    this.running = true;
    try {
      for (let id = this.pending.shift(); id; id = this.pending.shift()) {
        const job = this.jobs.get(id);
        try {
          job.state = 'processing';
          await this.transcode(id, (p) => { job.progress = p; });
          this.ready.add(id);
        } catch (e) {
          console.error('[tutoriais] conversão falhou', id, e?.message || e);
          this.failed.add(id);
          await writeFile(join(this.root, id + '.failed'), String(e?.message || e).slice(0, 2000)).catch(() => {});
        } finally {
          this.jobs.delete(id);
        }
      }
    } finally {
      this.running = false;
    }
  }

  async transcode(id, onProgress) {
    const input = join(this.dir, id + '.mp4');
    const tmp = join(this.root, id + '.tmp');
    const { width, height, duration } = await probe(input);
    const renditions = renditionsFor(width, height);
    await rm(tmp, { recursive: true, force: true });
    for (const r of renditions) await mkdir(join(tmp, String(r.size)), { recursive: true });
    const args = transcodeArgs(input, tmp, renditions);
    // Lower priority on Linux so customer renders keep the CPU.
    const [cmd, full] = process.platform === 'win32' ? ['ffmpeg', args] : ['nice', ['-n', '10', 'ffmpeg', ...args]];
    try {
      await new Promise((resolve, reject) => {
        const p = spawn(cmd, full, { shell: false, windowsHide: true });
        let err = '';
        p.stdout.on('data', (d) => {
          const m = /out_time_(?:us|ms)=(\d+)/g; let last, hit;
          while ((hit = m.exec(String(d)))) last = hit[1];
          if (last && duration > 0) onProgress(Math.min(99, Math.round(Number(last) / 1e6 / duration * 100)));
        });
        p.stderr.on('data', (d) => { err = (err + d).slice(-2000); });
        p.on('error', reject);
        p.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg saiu com código ${code}: ${err.trim()}`))));
      });
      await writeFile(join(tmp, 'master.m3u8'), masterPlaylist(renditions));
      // The folder only gets its final name once complete, so players never see a partial ladder.
      await rm(join(this.root, id), { recursive: true, force: true });
      await rename(tmp, join(this.root, id));
    } catch (e) {
      await rm(tmp, { recursive: true, force: true });
      throw e;
    }
  }

  /** Serves `master.m3u8`, `<size>/index.m3u8` or `<size>/seg_00000.ts` of a finished conversion. */
  async stream(req, res, id, rel) {
    await this.load();
    if (!idPattern.test(id) || !/^(master\.m3u8|\d{3,4}\/(index\.m3u8|seg_\d{5}\.ts))$/.test(rel) || !this.ready.has(id)) throw new Error('Arquivo indisponível.');
    const path = join(this.root, id, rel), info = await stat(path), playlist = rel.endsWith('.m3u8');
    res.writeHead(200, {
      'Content-Type': playlist ? 'application/vnd.apple.mpegurl' : 'video/mp2t',
      'Content-Length': info.size,
      'Cache-Control': playlist ? 'no-store' : 'public, max-age=600',
      'X-Content-Type-Options': 'nosniff',
    });
    if (req.method === 'HEAD') return res.end();
    await pipeline(createReadStream(path), res);
  }
}
