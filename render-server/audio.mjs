import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { chmod, copyFile, mkdir, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { youtubeArguments, youtubeError, nativeYoutubeCommand } from "./youtube.mjs";
import { withFfmpegArgs } from './ffmpeg-command.mjs';

export const validMediaId = (id) => /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);

export const FALLBACK_MODEL = "ffmpeg-voz-central";

/** Vocals are usually mixed in the centre: subtracting channels removes them while keeping bass/drums via a low band. */
export function removeCenterVoice(input, output, cwd) {
  return run("ffmpeg", ["-y", "-i", input, "-filter_complex",
    "[0:a]asplit=2[a][b];[a]pan=stereo|c0=c0-c1|c1=c1-c0,highpass=f=150[side];[b]lowpass=f=150,volume=0.8[low];[side][low]amix=inputs=2:normalize=0,alimiter=limit=0.95[out]",
    "-map", "[out]", "-ac", "2", "-ar", "44100", "-c:a", "pcm_s16le", output], cwd);
}

export function run(cmd, args, cwd, onOutput, extraEnv) {
  if (/^ffmpeg(?:\.exe)?$/i.test(cmd)) {
    return withFfmpegArgs(args, cwd, prepared => runProcess(cmd, prepared, cwd, onOutput, extraEnv));
  }
  return runProcess(cmd, args, cwd, onOutput, extraEnv);
}

function runProcess(cmd, args, cwd, onOutput, extraEnv) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd, shell: false, windowsHide: true, ...(extraEnv ? { env: { ...process.env, ...extraEnv } } : {}) });
    let err = "", out = "";
    child.stderr.on("data", (d) => { err += d; if (err.length > 30000) err = err.slice(-30000); if (onOutput) onOutput(String(d)); });
    child.stdout.on("data", (d) => { out += d; if (onOutput) onOutput(String(d)); else process.stdout.write(d); });
    child.on("error", (e) => reject(new Error(`${cmd} não está instalado ou não pôde ser iniciado: ${e.message}`)));
    child.on("close", (code) => code === 0 ? resolve(out) : reject(new Error(`${cmd} saiu com código ${code}\n${err.slice(-3000)}`)));
  });
}

export function probeDuration(file) {
  return new Promise((resolve, reject) => {
    const child = spawn("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", file], { windowsHide: true });
    let out = "", err = "";
    child.stdout.on("data", (d) => { out += d; });
    child.stderr.on("data", (d) => { err += d; });
    child.on("error", reject);
    child.on("close", (code) => {
      const duration = Number(out.trim());
      if (code === 0 && Number.isFinite(duration) && duration > 0) resolve(duration);
      else reject(new Error(`Não foi possível ler a duração: ${err.slice(-500)}`));
    });
  });
}

export function hasAudio(file) {
  return new Promise((resolve) => {
    const child = spawn("ffprobe", ["-v", "error", "-select_streams", "a", "-show_entries", "stream=index", "-of", "csv=p=0", file], { windowsHide: true });
    let out = ""; child.stdout.on("data", (d) => { out += d; });
    child.on("error", () => resolve(false)); child.on("close", () => resolve(out.trim().length > 0));
  });
}

export function validYoutubeUrl(value) {
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    return ["http:", "https:"].includes(url.protocol) && ["youtube.com", "m.youtube.com", "music.youtube.com", "youtu.be"].includes(host);
  } catch { return false; }
}

export function mediaDirectory(root, id) {
  if (!validMediaId(id)) throw new Error("Identificador de mídia inválido");
  return join(root, id);
}

export async function mediaInfo(root, id) {
  return JSON.parse(await readFile(join(mediaDirectory(root, id), "info.json"), "utf8"));
}

export async function downloadYoutube(root, value, options = {}, onProgress = () => {}) {
  if (!validYoutubeUrl(value)) throw new Error("Cole um link válido de um vídeo do YouTube");
  const id = randomUUID(), dir = mediaDirectory(root, id);
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const environmentFile = options.allowEnvironment !== false ? process.env.YTDLP_COOKIES : undefined;
  const cookieFile = options.cookies || environmentFile ? join(dir, ".youtube-cookies.txt") : undefined;
  try {
  if (cookieFile) {
    // yt-dlp rewrites cookie jars: isolate concurrent downloads and delete the temporary session.
    try {
      if (options.cookies) await writeFile(cookieFile, options.cookies, { mode: 0o600 });
      else await copyFile(environmentFile, cookieFile);
      await chmod(cookieFile, 0o600);
    } catch {
      throw new Error("Os cookies do YouTube não estão acessíveis no servidor. Peça ao administrador para configurar novamente o arquivo privado.");
    }
  }
  let title;
  try {
    let buffered = "";
    const localBrowser = process.env.MRO_DEPLOYMENT_MODE === "desktop" && options.local === true;
    // Native Windows: the local residential-connection download runs through deploy/windows/youtube.ps1.
    const nativeScript = fileURLToPath(new URL("../deploy/windows/youtube.ps1", import.meta.url));
    const localCommand = process.platform === "win32" ? nativeYoutubeCommand() : "mro-ytdlp";
    const localArgs = (process.platform === "win32" ? ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", nativeScript, "-Output"] : []).concat(process.platform === "win32" ? [join(dir, "download.%(ext)s"), "-Url", value] : [join(dir, "download.%(ext)s"), value]);
    const output = await run(localBrowser ? localCommand : "yt-dlp", localBrowser ? localArgs : youtubeArguments(join(dir, "download.%(ext)s"), value, cookieFile), dir, (chunk) => {
      buffered += chunk; const lines = buffered.split(/\r?\n/); buffered = lines.pop() || "";
      for (const line of lines) { const m = /MROPCT\s*([\d.]+)%/.exec(line); if (m) onProgress(Math.min(90, Number(m[1]) * 0.9), "baixando"); }
    });
    title = output.split(/\r?\n/).filter((line) => !line.includes("MROPCT")).join("\n");
  } catch (error) { throw youtubeError(error, process.env.MRO_DEPLOYMENT_MODE === "desktop"); }
  const downloaded = (await readdir(dir)).find((name) => /^download\.(webm|m4a|mp4|mp3|ogg|opus|wav|flac|aac)$/i.test(name));
  if (!downloaded) throw new Error("O yt-dlp terminou sem gerar um arquivo de áudio");
  const original = join(dir, "original.wav");
  onProgress(92, "convertendo");
  await run("ffmpeg", ["-y", "-i", join(dir, downloaded), "-vn", "-ac", "2", "-ar", "48000", "-c:a", "pcm_s16le", original], dir);
  const duracao = await probeDuration(original);
  const lines = title.trim().split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
  const info = { id, nome: lines.at(-1)?.slice(0, 180) || "Música do YouTube", duracao, criadoEm: Date.now(), origem: value, instrumentalDisponivel: false };
  await writeFile(join(dir, "info.json"), JSON.stringify(info));
  return info;
  } catch (error) {
    await rm(dir, { recursive: true, force: true });
    throw error;
  } finally {
    if (cookieFile) await rm(cookieFile, { force: true });
  }
}

export async function importLocalAudio(root, bytes, name) {
  // Accepts any audio or video file; FFmpeg extracts only the sound (-vn), so videos can be split into audio.
  if (!bytes.length || bytes.length > 300 * 1024 * 1024) throw new Error('Envie um áudio ou vídeo de até 300 MB.');
  const id = randomUUID(), dir = mediaDirectory(root, id);
  await mkdir(dir, { recursive: true, mode: 0o700 });
  try {
    const source = join(dir, 'local.input'), original = join(dir, 'original.wav');
    await writeFile(source, bytes, { mode: 0o600 });
    await run('ffmpeg', ['-y', '-i', source, '-vn', '-ac', '2', '-ar', '48000', '-c:a', 'pcm_s16le', '-fs', String(300 * 1024 * 1024), original], dir, () => {});
    if ((await stat(original)).size >= 300 * 1024 * 1024) throw new Error('Áudio acima do limite de 300 MB.');
    const duracao = await probeDuration(original);
    const info = { id, nome: String(name).replace(/\.[a-z0-9]{2,5}$/i, '').slice(0, 180) || 'Música local', duracao, criadoEm: Date.now(), instrumentalDisponivel: false };
    await writeFile(join(dir, 'info.json'), JSON.stringify(info));
    await rm(source);
    return info;
  } catch {
    await rm(dir, { recursive: true, force: true });
    throw new Error('Não foi possível ler o som deste arquivo. Verifique se o vídeo ou áudio tem som e até 300 MB.');
  }
}

/** Range (seconds of the source) limits UVR to the part the user kept, so trimmed songs separate faster. */
export function separationRange(info, range) {
  const total = Number(info.duracao) || 0;
  const inicio = Math.max(0, Math.min(total, Number(range?.inicio) || 0));
  const fimRaw = Number(range?.fim);
  const fim = Math.max(inicio, Math.min(total, Number.isFinite(fimRaw) && fimRaw > 0 ? fimRaw : total));
  return fim - inicio < 0.1 ? { inicio: 0, fim: total } : { inicio, fim };
}

export function rangeCovered(saved, wanted) {
  if (!saved) return true; // legacy separations covered the whole song
  return saved.inicio <= wanted.inicio + 0.05 && saved.fim >= wanted.fim - 0.05;
}

export async function separateVocals(root, id, onProgress = () => {}, range) {
  const dir = mediaDirectory(root, id), info = await mediaInfo(root, id);
  const instrumental = join(dir, "instrumental.wav");
  const wanted = separationRange(info, range);
  if (await stat(instrumental).then(() => true, () => false)) {
    if (info.instrumentalDisponivel !== false && rangeCovered(info.faixaSemVoz, wanted)) return { ...info, instrumentalDisponivel: true };
    await rm(instrumental, { force: true });
  }
  const command = process.env.AUDIO_SEPARATOR_COMMAND || "audio-separator";
  const model = process.env.UVR_MODEL || "UVR-MDX-NET-Inst_HQ_4.onnx";
  const modelsDir = process.env.UVR_MODEL_DIR || resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "uvr-models");
  await mkdir(modelsDir, { recursive: true });
  // UVR loads the whole track into RAM (~2.7 GB for a song), which gets killed on small VPSs.
  // Separate short chunks one at a time and join them, keeping memory bounded.
  const work = join(dir, "separated"); await rm(work, { recursive: true, force: true }); await mkdir(work, { recursive: true });
  const chunkSeconds = String(Math.max(10, Number(process.env.UVR_CHUNK_SECONDS) || 45));
  let usedModel = model;
  try {
    await run("ffmpeg", ["-y", "-ss", String(wanted.inicio), "-t", String(wanted.fim - wanted.inicio), "-i", join(dir, "original.wav"), "-ac", "2", "-ar", "44100", "-c:a", "pcm_s16le", "-f", "segment", "-segment_time", chunkSeconds, join(work, "part%03d.wav")], dir);
    const parts = (await readdir(work)).filter((n) => /^part\d+\.wav$/.test(n)).sort();
    const outputs = [];
    onProgress(2, "separando");
    for (const [index, part] of parts.entries()) {
      const out = join(work, part.replace(".wav", "")); await mkdir(out, { recursive: true });
      let source = null;
      if (usedModel === model) {
        try {
          await run(command, [join(work, part), "--model_filename", model, "--model_file_dir", modelsDir, "--output_dir", out, "--output_format=WAV"], dir, undefined, { PYTHONUTF8: "1", PYTHONIOENCODING: "utf-8" });
          const names = await readdir(out);
          const found = names.find((name) => /instrumental|accompaniment|other/i.test(name) && /\.(wav|mp3|flac|ogg)$/i.test(name));
          if (!found) throw new Error(`O UVR não gerou a faixa instrumental. Arquivos recebidos: ${names.join(", ").slice(0, 300)}`);
          source = join(out, found);
        } catch (error) {
          // Voice removal must not fail: when UVR is missing or breaks, fall back to FFmpeg centre-voice cancellation.
          console.warn("UVR indisponível, usando remoção de voz pelo FFmpeg:", String(error?.message || error).slice(0, 2000));
          usedModel = FALLBACK_MODEL;
        }
      }
      if (!source) { source = join(out, "instrumental.wav"); await removeCenterVoice(join(work, part), source, dir); }
      outputs.push(source);
      onProgress(Math.round(((index + 1) / parts.length) * 95), "separando");
    }
    if (!outputs.length) throw new Error("Áudio vazio para remover a voz.");
    const list = join(work, "list.txt");
    await writeFile(list, outputs.map((f) => `file '${f.replace(/'/g, "'\\''")}'`).join("\n"));
    // Silence outside the separated range keeps instrumental.wav aligned with the original timing.
    const delay = Math.round(wanted.inicio * 1000);
    await run("ffmpeg", ["-y", "-f", "concat", "-safe", "0", "-i", list, "-af", `adelay=${delay}:all=1,apad=whole_dur=${info.duracao}`, "-t", String(info.duracao), "-ac", "2", "-ar", "48000", "-c:a", "pcm_s16le", instrumental], dir);
  } finally { await rm(work, { recursive: true, force: true }); }
  const next = { ...info, instrumentalDisponivel: true, modeloUvr: usedModel, faixaSemVoz: wanted };
  await writeFile(join(dir, "info.json"), JSON.stringify(next));
  return next;
}

/** UI intensity steps (0–100) mapped to real engine parameters; calibrated to keep the voice natural rather than remove every noise. */
export const DENOISE_STEPS = [0, 20, 40, 60, 80, 100];
export function denoiseParams(motor, intensidade) {
  const level = DENOISE_STEPS.reduce((best, s) => Math.abs(s - intensidade) < Math.abs(best - intensidade) ? s : best, 60);
  const atten = { 20: 6, 40: 10, 60: 15, 80: 24, 100: null }[level]; // DeepFilterNet3 attenuation limit in dB (null = no limit)
  const mix = level / 100; // RNNoise wet/dry mix
  const nr = { 20: 6, 40: 10, 60: 14, 80: 20, 100: 28 }[level]; // FFmpeg afftdn fallback
  return { level, motor: motor === 'economico' ? 'economico' : 'qualidade', atten, mix, nr };
}

async function meanVolume(file, cwd) {
  const err = await new Promise((resolve) => {
    const child = spawn('ffmpeg', ['-hide_banner', '-i', file, '-af', 'volumedetect', '-f', 'null', '-'], { cwd, windowsHide: true });
    let e = ''; child.stderr.on('data', (d) => { e += d; }); child.on('error', () => resolve('')); child.on('close', () => resolve(e));
  });
  const m = /mean_volume:\s*(-?[\d.]+) dB/.exec(String(err)); return m ? Number(m[1]) : null;
}

/** Gain that brings the cleaned voice back to the original loudness: never lowers it, at most +12 dB. */
export function compensationGain(before, after) {
  if (before == null || after == null || !Number.isFinite(before) || !Number.isFinite(after)) return 0;
  return Math.min(12, Math.max(0, Math.round((before - after) * 10) / 10));
}

export const DENOISE_FALLBACK = "ffmpeg-ruido";

/** Relative model paths avoid FFmpeg treating a Windows drive colon as a new filter option. */
async function rnnoise(input, out, dir, mix) {
  const model = process.env.RNNOISE_MODEL;
  if (!model) throw new Error('Modelo RNNoise não instalado.');
  await copyFile(model, join(dir, 'modelo.rnnn'));
  const result = join(out, 'rnnoise.wav');
  await run('ffmpeg', ['-y', '-i', input, '-af', `arnndn=m=modelo.rnnn:mix=${mix}`, '-c:a', 'pcm_s16le', result], dir, () => {});
  return result;
}

/** Economy = RNNoise (FFmpeg arnndn), Quality = DeepFilterNet3; one reducer only, never chained, original never overwritten. */
export async function denoiseAudio(root, bytes, options = {}) {
  if (!bytes.length || bytes.length > 300 * 1024 * 1024) throw new Error('Envie um áudio de até 300 MB.');
  const p = denoiseParams(options.motor, Number(options.intensidade ?? 60));
  const dir = join(root, `denoise-${randomUUID()}`);
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const started = Date.now();
  try {
    const source = join(dir, 'source'), input = join(dir, 'entrada.wav'), out = join(dir, 'saida');
    await writeFile(source, bytes, { mode: 0o600 });
    await run('ffmpeg', ['-y', '-i', source, '-vn', '-ac', '1', '-ar', '48000', '-c:a', 'pcm_s16le', input], dir, () => {});
    await mkdir(out, { recursive: true });
    let result = input, modelo = 'original';
    if (p.level > 0) {
      try {
        if (p.motor === 'economico') {
          modelo = 'RNNoise'; result = await rnnoise(input, out, dir, p.mix);
        } else {
          modelo = 'DeepFilterNet3';
          await run(process.env.DEEPFILTER_COMMAND || 'deepFilter', [input, '-o', out, '-m', 'DeepFilterNet3', ...(p.atten != null ? ['--atten-lim', String(p.atten)] : [])], dir, () => {}, { PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' });
          const found = (await readdir(out)).find((n) => /\.wav$/i.test(n));
          if (!found) throw new Error('O DeepFilterNet não gerou o áudio limpo.');
          result = join(out, found);
        }
      } catch (error) {
        console.warn(`${p.motor === 'economico' ? 'RNNoise' : 'DeepFilterNet'} indisponível, usando limpeza de ruído pelo FFmpeg:`, String(error?.message || error).slice(0, 2000));
        try {
          if (p.motor === 'economico') throw error;
          result = await rnnoise(input, out, dir, p.mix); modelo = 'RNNoise';
        } catch {
          modelo = DENOISE_FALLBACK; result = join(out, 'limpo-ffmpeg.wav');
          await run('ffmpeg', ['-y', '-i', input, '-af', `afftdn=nr=${p.nr}:nf=-40:tn=1`, '-c:a', 'pcm_s16le', result], dir, () => {});
        }
      }
    }
    const gain = result === input ? 0 : compensationGain(await meanVolume(input, dir), await meanVolume(result, dir));
    const final = join(dir, 'final.wav');
    await run('ffmpeg', ['-y', '-i', result, '-af', gain > 0 ? `volume=${gain}dB,alimiter=limit=0.97:level=disabled` : 'anull', '-ac', '2', '-ar', '48000', '-c:a', 'pcm_s16le', final], dir, () => {});
    return { wav: await readFile(final), modelo, intensidade: p.level, motor: p.motor, ganho: gain, ms: Date.now() - started };
  } finally { await rm(dir, { recursive: true, force: true }); }
}

export function streamMediaAudio(root, id, stem) {
  if (!['original', 'instrumental'].includes(stem)) throw new Error("Faixa de áudio inválida");
  const file = join(mediaDirectory(root, id), stem === "instrumental" ? "instrumental.wav" : "original.wav");
  return { file, stream: createReadStream(file) };
}

export async function copyMediaIntoJob(root, id, stem, destination) {
  const file = join(mediaDirectory(root, id), stem === "instrumental" ? "instrumental.wav" : "original.wav");
  await copyFile(file, destination);
}

/** Mixa vídeo e clipes em um WAV único; assim FFmpeg e HyperFrames usam exatamente a mesma edição. */
export async function mixEditorAudio(m, dir, video) {
  if (!m.audio) return null;
  const clips = m.audio.clips ?? [], videoSettings = m.audio.video ?? { volume: 1, grave: 0, agudo: 0, mudo: false };
  const args = ["-y"], filters = [], labels = [];
  const videoHasAudio = await hasAudio(video);
  if (videoHasAudio && !videoSettings.mudo && videoSettings.volume > 0) {
    const index = labels.length; args.push("-i", video);
    filters.push(`[${index}:a]atrim=0:${m.duracao},asetpts=PTS-STARTPTS,aresample=48000,aformat=channel_layouts=stereo,volume=${videoSettings.volume},bass=g=${videoSettings.grave},treble=g=${videoSettings.agudo}[a${index}]`);
    labels.push(`[a${index}]`);
  }
  for (let i = 0; i < clips.length; i++) {
    const clip = clips[i];
    if (clip.volume <= 0) continue;
    const index = labels.length;
    args.push("-i", join(dir, clip.arquivo));
    const delay = Math.round(clip.inicio * 1000);
    filters.push(`[${index}:a]atrim=start=${clip.offset}:duration=${clip.duracao},asetpts=PTS-STARTPTS,aresample=48000,aformat=channel_layouts=stereo,volume=${clip.volume},bass=g=${clip.grave},treble=g=${clip.agudo},adelay=${delay}:all=1[a${index}]`);
    labels.push(`[a${index}]`);
  }
  if (!labels.length) return null;
  const mix = join(dir, "mix.wav");
  filters.push(`${labels.join("")}amix=inputs=${labels.length}:duration=longest:dropout_transition=0:normalize=0,atrim=0:${m.duracao},alimiter=limit=0.95[aout]`);
  args.push("-filter_complex_threads", "1", "-filter_complex", filters.join(";"), "-map", "[aout]", "-t", String(m.duracao), "-ar", "48000", "-ac", "2", "-c:a", "pcm_s16le", mix);
  await run("ffmpeg", args, dir);
  return mix;
}
