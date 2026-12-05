import { randomUUID } from "node:crypto";
// MotionMRO — servidor de renderização e áudio (localhost ou VPS)
// Requisitos: Node 22+, FFmpeg. yt-dlp e audio-separator habilitam música e remoção de voz.
import http from "node:http";
import { writeFile, mkdir, readFile, rm, stat, rename } from "node:fs/promises";
import { createReadStream, createWriteStream, existsSync } from "node:fs";
import { pipeline } from "node:stream/promises";
import { join, resolve, dirname } from "node:path";
import { spawn } from "node:child_process";
import { Readable } from "node:stream";
import puppeteer from "puppeteer";
import { cutVideo, effectsFilter } from './autocut.mjs';
import { RenderQueue, validJobId, validateManifest } from "./jobs.mjs";
import { run as runTool } from "./audio.mjs";
import { copyMediaIntoJob, denoiseAudio, downloadYoutube, importLocalAudio, mediaDirectory, mediaInfo, mixEditorAudio, rangeCovered, separateVocals, separationRange, streamMediaAudio } from "./audio.mjs";
import { authenticate,assertAdministrator,assertOwner,assertMediaOwner,ownedCloudRow,retentionExpired,authorizedGeneration,assertDesktopLicense,assertActivePlan } from "./security.mjs";
import { PaymentChecks } from "./payments.mjs";
import { YoutubeSettings, secureCookieUpload } from './youtube-settings.mjs';
import { Showcase } from './showcase.mjs';
import { Tutorials, publicTutorials } from './tutorials.mjs';
import { streamDesktopInstaller } from './desktop-installer.mjs';
import { fitNarration } from './narration.mjs';
import { youtubeFailureKind } from './youtube.mjs';
import { renderDimensions, normalizationFilter, encodingProgress } from './render-profile.mjs';
const showcase = new Showcase(resolve(process.env.DATA_DIR || "./data"));

const PORT = Number(process.env.PORT || 4400);
const HOST = process.env.HOST || "127.0.0.1";
const DATA_DIR = resolve(process.env.DATA_DIR || "./data");
const tutorials = new Tutorials(DATA_DIR);
const MEDIA_DIR = join(DATA_DIR, "media");
const MAX_UPLOAD = Number(process.env.MAX_UPLOAD_MB || 512) * 1024 * 1024;
const youtubeSettings = new YoutubeSettings(DATA_DIR);

// Portable Windows Node has no npx on PATH: run npm's npx-cli.js with the running node binary.
function npxCommand() {
  const cli = join(dirname(process.execPath), "node_modules", "npm", "bin", "npx-cli.js");
  if (existsSync(cli)) return [process.execPath, [cli]];
  return ["npx", []];
}
// Children (HyperFrames and its own npx/npm calls) must find the bundled node/npx even when PATH lacks them.
function childEnv() {
  const key = Object.keys(process.env).find((k) => k.toLowerCase() === "path") || "PATH";
  const sep = process.platform === "win32" ? ";" : ":";
  return { ...process.env, [key]: [dirname(process.execPath), process.env[key] || ""].join(sep) };
}
function run(cmd, args, cwd, onOutput) {
  if (cmd === 'ffmpeg') return runTool(cmd, args, cwd, onOutput, childEnv());
  return new Promise((res, rej) => {
    const p = spawn(cmd, args, { cwd, shell: process.platform === "win32" && cmd === 'npx', windowsHide: true, env: childEnv() });
    let err = "";
    p.stderr.on("data", (d) => { err += d; if (err.length > 20000) err = err.slice(-20000); if (onOutput) onOutput(String(d)); });
    p.stdout.on("data", (d) => { if (onOutput) onOutput(String(d)); else process.stdout.write(d); });
    p.on("error", rej);
    p.on("close", (c) => (c === 0 ? res() : rej(new Error(`${cmd} saiu com código ${c}\n${err.slice(-2000)}`))));
  });
}
async function temAudio(file) {
  return new Promise((res) => {
    const p = spawn("ffprobe", ["-v", "error", "-select_streams", "a", "-show_entries", "stream=index", "-of", "csv=p=0", file], { shell: false, windowsHide: true });
    let o = ""; p.stdout.on("data", (d) => (o += d)); p.on("error", () => res(false)); p.on("close", () => res(o.trim().length > 0));
  });
}

// Renderiza cada overlay HTML como sequência de PNG transparentes, quadro a quadro (determinístico)
const launchBrowser = () => puppeteer.launch({ headless: true, protocolTimeout: 600000, args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--disable-gpu", "--disable-background-timer-throttling", "--disable-renderer-backgrounding"] });
async function renderOverlayFrames(browser, ov, i, m, dir, onFrame) {
  const out = join(dir, `ov${i}`); await mkdir(out, { recursive: true });
  const page = await browser.newPage();
  try {
    await page.setViewport({ width: m.largura, height: m.altura });
    await page.setRequestInterception(true);
    page.on("request",(request)=>{try{const url=new URL(request.url());if(["data:","about:","blob:"].includes(url.protocol)||["cdn.jsdelivr.net","fonts.googleapis.com","fonts.gstatic.com"].includes(url.hostname))void request.continue();else void request.abort();}catch{void request.abort();}});
    await page.setContent(ov.html, { waitUntil: "networkidle0", timeout: 60000 });
    await page.evaluate(() => document.fonts?.ready);
    await page.evaluate(() => window.__motionLayoutReady);
    const t0 = await page.evaluate(() => (window.gsap ? window.gsap.globalTimeline.time() : 0));
    const dur = ov.fim - ov.inicio; const n = Math.max(1, Math.round(dur * m.fps));
    for (let f = 0; f < n; f++) {
      const t = f / m.fps;
      await page.evaluate((t, t0) => {
        if (window.__tl) { window.__tl.pause(); window.__tl.time(t, false); }
        else if (window.gsap) { window.gsap.globalTimeline.pause(); window.gsap.globalTimeline.time(t0 + t, false); }
        for (const a of document.getAnimations()) { a.pause(); a.currentTime = t * 1000; }
      }, t, t0);
      await page.screenshot({ path: join(out, `${String(f).padStart(5, "0")}.png`), omitBackground: true, optimizeForSpeed: true });
      onFrame();
    }
    return out;
  } finally { await page.close().catch(() => {}); }
}

function zoomExpr(ovs) {
  const parts = [];
  for (const o of ovs) {
    const a = o.inicio, b = o.fim, p = `(it-${a})/${Math.max(0.01, b - a)}`, w = `between(it,${a},${b})`;
    if (o.camera === "punch") parts.push(`${w}*0.14`);
    else if (o.camera === "zoom-in") parts.push(`${w}*0.10*${p}`);
    else if (o.camera === "zoom-out") parts.push(`${w}*0.10*(1-${p})`);
    else if (o.camera === "pan-esquerda" || o.camera === "pan-direita") parts.push(`${w}*0.12`);
  }
  return parts.length ? `1+${parts.join("+")}` : "1";
}
function panExpr(ovs) {
  const parts = [];
  for (const o of ovs) {
    const p = `(it-${o.inicio})/${Math.max(0.01, o.fim - o.inicio)}`, w = `between(it,${o.inicio},${o.fim})`;
    if (o.camera === "pan-esquerda") parts.push(`${w}*(-0.5+${p})`);
    if (o.camera === "pan-direita") parts.push(`${w}*(0.5-${p})`);
  }
  return parts.length ? parts.join("+") : "0";
}

async function renderFFmpeg(m, dir, video, sfx, frames, progress, editorAudio) {
  const W = m.largura, H = m.altura, out = join(dir, "final.mp4");
  const args = ["-y", "-i", video];
  frames.forEach((f) => args.push("-framerate", String(m.fps), "-i", join(f, "%05d.png")));
  if (sfx) args.push("-i", sfx);
  const z = zoomExpr(m.overlays), px = panExpr(m.overlays);
  let fc = `[0:v]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},fps=${m.fps},zoompan=z='${z}':x='iw/2-(iw/zoom/2)+(${px})*(iw-iw/zoom)':y='ih/2-(ih/zoom/2)':d=1:s=${W}x${H}:fps=${m.fps}[b0]`;
  frames.forEach((_, i) => {
    const o = m.overlays[i];
    fc += `;[${i + 1}:v]format=rgba,setpts=PTS-STARTPTS+${o.inicio}/TB[o${i}];[b${i}][o${i}]overlay=0:0:enable='between(t,${o.inicio},${o.fim})':eof_action=pass[b${i + 1}]`;
  });
  const vOut = `[b${frames.length}]`;
  const hasA = await temAudio(video), sIdx = frames.length + 1;
  let aMap = [];
  if (editorAudio) {
    // O mix do editor já inclui (ou explicitamente silencia) o áudio original.
    if (sfx) aMap = ["-map", `${sIdx}:a`];
  } else if (sfx && hasA) { fc += `;[0:a][${sIdx}:a]amix=inputs=2:duration=first:normalize=0[a]`; aMap = ["-map", "[a]"]; }
  else if (sfx) aMap = ["-map", `${sIdx}:a`];
  else if (hasA) aMap = ["-map", "0:a"];
  args.push("-filter_complex_threads", "1", "-filter_complex", fc, "-map", vOut, ...aMap, "-c:v", "libx264", "-threads", "2", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-t", String(m.duracao), "-movflags", "+faststart", "-progress", "pipe:1", "-nostats", out);
  let pending = "";
  await run("ffmpeg", args, dir, (chunk) => {
    pending += chunk;
    const lines = pending.split("\n"); pending = lines.pop() || "";
    for (const line of lines) {
      const match = /^out_time_us=(\d+)/.exec(line);
      if (match) progress(75 + 24 * Math.min(1, Number(match[1]) / 1e6 / m.duracao), "Codificando MP4 · FFmpeg");
    }
  });
  return out;
}

// Alpha-preserving overlay chain shared by both engines (straight RGBA from PNG frames).
function overlayChain(m, count) {
  let fc = "[0:v]null[b0]";
  for (let i = 0; i < count; i++) {
    const o = m.overlays[i];
    fc += `;[${i + 1}:v]format=rgba,setpts=PTS-STARTPTS+${o.inicio}/TB[o${i}];[b${i}][o${i}]overlay=0:0:format=auto:enable='between(t,${o.inicio},${o.fim})':eof_action=pass[b${i + 1}]`;
  }
  return fc;
}

const CAM = { "punch": [1.14, 0, 0.25], "zoom-in": [1.1, 0], "zoom-out": [1, 0], "pan-esquerda": [1.12, 4], "pan-direita": [1.12, -4] };
async function renderHyperFrames(m, dir, video, sfx, frames, progress, editorAudio) {
  const proj = join(dir, "hf"); await mkdir(join(proj, "assets"), { recursive: true });
  await run("ffmpeg", ["-y", "-i", video, "-c", "copy", join(proj, "assets", "video.mp4")], dir).catch(() => run("ffmpeg", ["-y", "-i", video, join(proj, "assets", "video.mp4")], dir));
  // Overlays are NOT passed to HyperFrames as alpha WebM: its frame extraction drops the VP9
  // alpha plane, turning semi-transparent backgrounds fully opaque. They are composited from the
  // lossless RGBA PNG frames with FFmpeg after HyperFrames renders the base (video + camera + audio).
  if (sfx) await writeFile(join(proj, "assets", "sfx.wav"), await readFile(sfx));
  const hasA = await temAudio(video), keepVideoAudio = hasA && !editorAudio;
  const tweens = m.overlays.map((o) => {
    const c = CAM[o.camera]; if (!c) return "";
    const d = c[2] ?? Math.max(0.2, o.fim - o.inicio);
    return `tl.to("#cam",{scale:${c[0]},xPercent:${c[1]},duration:${d},ease:"power2.out"},${o.inicio});tl.to("#cam",{scale:1,xPercent:0,duration:0.6,ease:"power2.inOut"},${o.fim});`;
  }).join("\n");
  const html = `<!doctype html><html><head><meta charset="utf-8"><script src="https://cdn.jsdelivr.net/npm/gsap@3/dist/gsap.min.js"></script>
<style>html,body{margin:0;background:#000}#cam{position:absolute;inset:0;transform-origin:50% 50%}#cam video{width:100%;height:100%;object-fit:cover}</style></head><body>
<div id="root" data-composition-id="root" data-start="0" data-duration="${m.duracao}" data-width="${m.largura}" data-height="${m.altura}" style="position:relative;width:${m.largura}px;height:${m.altura}px;overflow:hidden">
  <div id="cam"><video class="clip" src="assets/video.mp4" playsinline ${keepVideoAudio ? 'data-has-audio="true"' : "muted"} data-start="0" data-duration="${m.duracao}" data-track-index="0"></video></div>
  ${sfx ? `<audio class="clip" src="assets/sfx.wav" data-start="0" data-duration="${m.duracao}" data-track-index="${frames.length + 1}"></audio>` : ""}
</div>
<script>const tl=gsap.timeline({paused:true});tl.set("#cam",{scale:1},0);
${tweens}
tl.set({}, {}, ${m.duracao});window.__timelines=window.__timelines||{};window.__timelines.root=tl;</script></body></html>`;
  await writeFile(join(proj, "index.html"), html);
  await writeFile(join(proj, "hyperframes.json"), JSON.stringify({ name: "motionmro", fps: m.fps }, null, 2));
  const base = join(dir, "hf-base.mp4"), out = join(dir, "final.mp4");
  progress(78, "Codificando base · HyperFrames");
  let pending = "", last = 0;
  const [npxCmd, npxArgs] = npxCommand();
  await run(npxCmd, [...npxArgs, "--yes", "hyperframes@0.9.100", "render", "--output", base, "--fps", String(m.fps), "--workers", "1"], proj, (chunk) => {
    process.stdout.write(chunk);
    pending += chunk;
    const lines = pending.split("\n"); pending = lines.pop() || "";
    for (const line of lines) {
      if (!line.startsWith("@hf-progress ")) continue;
      try {
        const event = JSON.parse(line.slice(13));
        if (Number.isFinite(event.pct) && (Date.now() - last > 500 || event.pct === 100)) {
          last = Date.now(); progress(78 + 12 * Math.min(100, Math.max(0, event.pct)) / 100, "Codificando base · HyperFrames");
        }
      } catch { /* Ignore non-progress CLI output. */ }
    }
  });
  if (!frames.length) { await rename(base, out); return out; }
  progress(90, "Aplicando camadas com transparência");
  await run("ffmpeg", ["-y", "-i", base, ...frames.flatMap((f) => ["-framerate", String(m.fps), "-i", join(f, "%05d.png")]), "-filter_complex_threads", "1", "-filter_complex", overlayChain(m, frames.length), "-map", `[b${frames.length}]`, "-map", "0:a?", "-c:v", "libx264", "-threads", "2", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", "-c:a", "copy", "-t", String(m.duracao), "-movflags", "+faststart", "-progress", "pipe:1", "-nostats", out], dir, encodingProgress(m.duracao, 90, 9, progress, "Aplicando camadas com transparência"));
  await rm(base, { force: true });
  return out;
}

// Reescreve a entrada em taxa de quadros fixa com áudio e vídeo alinhados a partir do zero.
// Vídeos de celular (taxa variável ou trilhas com início diferente) atrasavam o áudio no MP4.
async function normalizeInput(video, m, dir, progress) {
  const tmp = join(dir, "input-sync.mp4");
  const args = ["-y", "-i", video, "-map", "0:v:0", "-vf", normalizationFilter(m), "-c:v", "libx264", "-threads", "2", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p"];
  if (await temAudio(video)) args.push("-map", "0:a:0", "-af", "aresample=48000:async=1:first_pts=0", "-c:a", "aac", "-b:a", "256k");
  await run("ffmpeg", [...args, "-avoid_negative_ts", "make_zero", "-progress", "pipe:1", "-nostats", tmp], dir, encodingProgress(m.duracao, 3, 2, progress, "Preparando vídeo até Full HD"));
  await rm(video, { force: true }); await rename(tmp, video);
}

function cors(req,res) {
  const origins=(process.env.CORS_ORIGINS||process.env.APP_ORIGIN||"http://localhost:8080").split(",");
  if(origins.includes(req.headers.origin))res.setHeader("Access-Control-Allow-Origin",req.headers.origin);
  res.setHeader("Vary","Origin");
  res.setHeader("Access-Control-Allow-Methods", "POST, GET, DELETE, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "*");
  res.setHeader("Access-Control-Allow-Private-Network", "true");
}

const queue = new RenderQueue(DATA_DIR, async (manifest, dir, progress) => {
  // Also cap retained manifests when retrying or recovering old jobs.
  const m = { ...manifest, ...renderDimensions(manifest.largura, manifest.altura) };
  await assertDesktopLicense(m.userId);
  const video = join(dir, "input.mp4");
  const exists = (path) => stat(path).then(() => true, () => false);
  let browser;
  try {
    if (!(await exists(video))) await run("ffmpeg", ["-y", "-f", "lavfi", "-i", `color=c=black:s=${m.largura}x${m.altura}:d=${m.duracao}:r=${m.fps}`, "-c:v", "libx264", "-pix_fmt", "yuv420p", video], dir);
    progress(3, "Sincronizando áudio e vídeo");
    await normalizeInput(video, m, dir, progress);
    let sfx = await exists(join(dir, "sfx.wav")) ? join(dir, "sfx.wav") : null;
    browser = await launchBrowser();
    const frames = [];
    const totalFrames = m.overlays.reduce((n, o) => n + Math.max(1, Math.round((o.fim - o.inicio) * m.fps)), 0);
    let done = 0, last = 0;
    for (let i = 0; i < m.overlays.length; i++) {
      progress(5 + 70 * done / totalFrames, `Renderizando camada ${i + 1}/${m.overlays.length}`);
      // Chrome may crash mid-render ("Connection closed"): relaunch it and redo only this layer.
      const start = done;
      for (let attempt = 1; ; attempt++) {
        try {
          if (!browser?.connected) browser = await launchBrowser();
          frames.push(await renderOverlayFrames(browser, m.overlays[i], i, m, dir, () => {
            done++;
            if (Date.now() - last > 500 || done === totalFrames) { last = Date.now(); progress(5 + 70 * done / totalFrames, `Quadros ${done}/${totalFrames}`); }
          }));
          break;
        } catch (e) {
          const msg = String(e?.message || e);
          if (attempt >= 3 || !/Connection closed|Target closed|crash|Session closed|detached|Protocol error/i.test(msg)) throw e;
          console.warn(`Camada ${i + 1}: navegador caiu (${msg}); tentativa ${attempt + 1}/3`);
          await browser?.close().catch(() => {}); browser = undefined; done = start;
          progress(5 + 70 * done / totalFrames, `Navegador reiniciado; refazendo camada ${i + 1}`);
        }
      }
    }
    // HyperFrames starts its own browser; release the overlay browser first.
    await browser?.close().catch(() => {}); browser = undefined;
    progress(75, "Preparando MP4");
    if (m.audio) { progress(75, "Mixando camadas de áudio"); sfx = await mixEditorAudio(m, dir, video); }
    let hfDone = false;
    if (m.engine === "hyperframes") {
      try { await renderHyperFrames(m, dir, video, sfx, frames, progress, !!m.audio); hfDone = true; }
      catch (e) { console.warn("HyperFrames falhou; usando FFmpeg:", String(e?.message || e).slice(0, 500)); progress(80, "HyperFrames indisponível neste computador; finalizando com FFmpeg"); }
    }
    if (!hfDone) await renderFFmpeg(m, dir, video, sfx, frames, progress, !!m.audio);
    await showcase.keep(dir.split(/[\\/]/).pop(), join(dir, "final.mp4")).catch((e) => console.warn("Vitrine: cópia falhou", e?.message || e));
    for (const path of frames) await rm(path, { recursive: true, force: true });
    await rm(join(dir, "hf"), { recursive: true, force: true });
  } finally { await browser?.close().catch(() => {}); }
}, process.env.RENDER_CONCURRENCY);
await queue.init();
await showcase.init();
await mkdir(MEDIA_DIR, { recursive: true });
const checks=new PaymentChecks(join(DATA_DIR,"payment-checks"),process.env.APP_ORIGIN||"http://localhost:8080");
await checks.init();
const expireVideos=async()=>{for(const job of queue.jobs.values())if(retentionExpired(job))await queue.expire(job.id);};
await expireVideos();setInterval(()=>void expireVideos().catch(()=>{}),60000).unref();

const json = (res, status, value) => { res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" }); res.end(JSON.stringify(value)); };
async function bodyJson(req) {
  let body = "";
  for await (const chunk of req) { body += chunk; if (body.length > 100_000) throw new Error("Pedido muito grande"); }
  return JSON.parse(body || "{}");
}

const separations = new Map(), tasks = new Map(), cutTasks = new Map();
const server = http.createServer(async (req, res) => {
  cors(req,res);
  if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }
  const path = new URL(req.url || "/", "http://localhost").pathname;
  if (req.method === "GET" && path === "/") return json(res, 200, { ok: true, app: "motionmro-render", version: 4, backgroundQueue: true, mediaTools: true,secureAccounts:true,retentionDays:2,showcase:true });
  // Public showcase: no session, only rows the database lists as visible.
  if (req.method === "GET" && path === "/showcase") { res.setHeader("Access-Control-Allow-Origin", "*"); return json(res, 200, await showcase.visible().catch(() => [])); }
  const pub = /^\/showcase\/([0-9a-f-]{36})\.mp4$/.exec(path);
  if (req.method === "GET" && pub) {
    if (!(await showcase.isVisible(pub[1]).catch(() => false))) return json(res, 404, { erro: "Vídeo indisponível" });
    return showcase.stream(req, res, pub[1]).catch(() => { if (!res.headersSent) json(res, 404, { erro: "Vídeo indisponível" }); else res.destroy(); });
  }
  if (path === "/tutorials" && req.method === "GET") return json(res,200,publicTutorials(await tutorials.read()));
  const tutorialFile=/^\/tutorials\/([0-9a-f-]{36}\.(?:mp4|png|jpg|webp))$/.exec(path);
  if(tutorialFile&&["GET","HEAD"].includes(req.method)){try{return await tutorials.stream(req,res,tutorialFile[1]);}catch{if(!res.headersSent)return json(res,404,{erro:"Tutorial indisponível."});return res.destroy();}}
  let diagnosticUser;
  try {
    const user=await authenticate(req); diagnosticUser=user.id;
    if(path.startsWith("/admin/tutorials")){
      await assertAdministrator(user);
      if(process.env.MRO_DEPLOYMENT_MODE==="desktop")throw new Error("Gerencie os tutoriais no domínio principal.");
      if(path==="/admin/tutorials"&&req.method==="GET")return json(res,200,await tutorials.read());
      if(path==="/admin/tutorials"&&req.method==="POST")return json(res,200,await tutorials.save(await bodyJson(req)));
      if(path==="/admin/tutorials/upload"&&req.method==="POST")return json(res,200,await tutorials.upload(req));
      const file=/^\/admin\/tutorials\/([0-9a-f-]{36}\.(?:mp4|png|jpg|webp))$/.exec(path);
      if(file&&["GET","HEAD"].includes(req.method))return await tutorials.stream(req,res,file[1],true);
      return json(res,405,{erro:"Operação indisponível."});
    }
    if (path === '/desktop-installer' && req.method === 'GET') {
      await assertActivePlan(user);
      if(process.env.MRO_DEPLOYMENT_MODE==='desktop')throw new Error('Baixe o instalador no domínio principal.');
      return await streamDesktopInstaller(res);
    }
    if (path === '/admin/desktop-installer' && req.method === 'GET') {
      await assertAdministrator(user);
      if(process.env.MRO_DEPLOYMENT_MODE==='desktop')throw new Error('Baixe o instalador no domínio principal.');
      return await streamDesktopInstaller(res);
    }
    if (path === '/admin/youtube') {
      await assertAdministrator(user);
      if (req.method === 'GET') return json(res, 200, await youtubeSettings.status());
      if (req.method === 'DELETE') return json(res, 200, await youtubeSettings.remove());
      if (req.method === 'PATCH') { const body = await bodyJson(req); return json(res, 200, await youtubeSettings.setEnabled(body.enabled)); }
      if (req.method === 'POST') {
        if (!secureCookieUpload(req)) throw new Error('Envio de cookies exige HTTPS ou localhost. Use o auxiliar local enquanto estiver pelo IP.');
        const chunks = []; let received = 0;
        for await (const chunk of req) { received += chunk.length; if (received > 1024 * 1024 + 100_000) throw new Error('Arquivo de sessão acima de 1 MB.'); chunks.push(chunk); }
        const form = await new Request('http://localhost', { method: 'POST', headers: { 'Content-Type': req.headers['content-type'] || '' }, body: Buffer.concat(chunks) }).formData();
        const file = form.get('cookies');
        if (!file || typeof file === 'string') throw new Error('Selecione um arquivo cookies.txt.');
        return json(res, 200, await youtubeSettings.save(Buffer.from(await file.arrayBuffer())));
      }
      return json(res, 405, { erro: 'Operação indisponível.' });
    }
    const adminShow = /^\/admin\/showcase\/([0-9a-f-]{36})$/.exec(path);
    if (adminShow && req.method === "DELETE") { await assertAdministrator(user); await showcase.remove(adminShow[1]); return json(res, 200, { ok: true }); }
    if(req.method==="POST"&&path==="/payment-checks"){
      const body=await bodyJson(req);await ownedCloudRow(user,"payment_orders",body.id);await checks.add(body.id,body.key,user.id);return json(res,202,{accepted:true});
    }
    if (req.method === "POST" && path === "/media/youtube") {
      const body = await bodyJson(req);
      const desktop = process.env.MRO_DEPLOYMENT_MODE === 'desktop';
      // Localhost downloads straight from the customer's home connection, never reading browser sessions.
      const options = desktop ? { allowEnvironment: false, local: true } : await youtubeSettings.downloadOptions();
      // Downloads run in the background so the editor can poll and show progress.
      const taskId = randomUUID(); const task = { user: user.id, progresso: 0, fase: "iniciando" };
      tasks.set(taskId, task);
      const log = stage => console.log(`MRO_YOUTUBE ${user.id} ${new Date().toISOString()} ${stage}`);
      log('iniciando');let lastProgress=-1;
      downloadYoutube(MEDIA_DIR, String(body.url || ""), options, (p, fase) => { task.progresso = Math.round(p); task.fase = fase;const n=Math.floor(p/10)*10;if(n!==lastProgress){lastProgress=n;log(fase==='convertendo'?'convertendo':`baixando ${n}%`);} })
        .then(async (media) => { await writeFile(join(MEDIA_DIR, media.id, "owner.json"), JSON.stringify({ user_id: user.id })); task.resultado = media; task.progresso = 100; log('concluido'); })
        .catch((e) => { task.erro = String(e?.message || e); log('falha '+youtubeFailureKind(e)); })
        .finally(() => setTimeout(() => tasks.delete(taskId), 600000).unref());
      return json(res, 202, { tarefa: taskId, progresso: 0, fase: "iniciando" });
    }
    const taskMatch = /^\/media\/tarefa\/([0-9a-f-]{36})$/.exec(path);
    if (req.method === "GET" && taskMatch) {
      const task = tasks.get(taskMatch[1]);
      if (!task || task.user !== user.id) return json(res, 404, { erro: "Tarefa não encontrada. Tente baixar novamente." });
      if (task.erro) return json(res, 400, { erro: task.erro });
      return json(res, 200, { progresso: task.progresso, fase: task.fase, resultado: task.resultado });
    }
    if (req.method === 'POST' && path === '/media/narration') {
      let received = 0;
      const limited = Readable.from((async function* () {
        for await (const chunk of req) { received += chunk.length; if (received > 20 * 1024 * 1024) throw new Error('Narração acima do limite de envio.'); yield chunk; }
      })());
      const form = await new Request('http://localhost', { method: 'POST', headers: req.headers, body: limited, duplex: 'half' }).formData();
      const project = await ownedCloudRow(user, 'customer_projects', String(form.get('projectId')));
      if (project.kind !== 'motion' || project.data?.config?.voz !== true) throw new Error('Narração não ativada neste Motion.');
      const audio = form.get('audio');
      if (!audio || typeof audio === 'string') throw new Error('Narração ausente.');
      const wav = await fitNarration(Buffer.from(await audio.arrayBuffer()), project.data.config.duracao);
      res.writeHead(200, { 'Content-Type': 'audio/wav', 'Content-Length': wav.length, 'Cache-Control': 'no-store' }); res.end(wav); return;
    }
    if (req.method === 'POST' && path === '/media/client-log') {
      // Browser-side Overlay/cut milestones land in render.log so "Logs" shows where a large video stops.
      const body = await bodyJson(req);
      const etapa = String(body.etapa || '').replace(/[\r\n\t]+/g, ' ').replace(/Bearer\s+\S+/gi, '').slice(0, 300);
      if (etapa) console.log(`MRO_OVERLAY ${user.id} ${new Date().toISOString()} ${etapa}`);
      return json(res, 200, { ok: true });
    }
    if (req.method === 'POST' && path === '/media/extract-audio') {
      if (process.env.MRO_DEPLOYMENT_MODE !== 'desktop') return json(res, 403, { erro: 'Extração local disponível no localhost.' });
      await assertDesktopLicense(user.id);
      // Large videos are streamed to disk and decoded by FFmpeg; browsers cannot decode multi-GB files in memory.
      const id = randomUUID(), dir = join(MEDIA_DIR, `audio-${id}`);
      const log = m => console.log(`MRO_AUDIO ${user.id} ${new Date().toISOString()} ${m} rss=${Math.round(process.memoryUsage().rss / 1048576)}MB`);
      await mkdir(dir, { recursive: true, mode: 0o700 });
      try {
        let received = 0, lastMb = 0;
        log('recebendo video');
        const counter = async function* (source) { for await (const chunk of source) { received += chunk.length; if (received > MAX_UPLOAD) throw new Error('Vídeo acima do limite de envio.'); const mb = Math.floor(received / 268435456); if (mb > lastMb) { lastMb = mb; log(`recebido ${Math.round(received / 1048576)}MB`); } yield chunk; } };
        await pipeline(req, counter, createWriteStream(join(dir, 'video'), { mode: 0o600 }));
        log(`video recebido ${Math.round(received / 1048576)}MB; extraindo audio`);
        await runTool('ffmpeg', ['-y', '-i', 'video', '-map', '0:a:0', '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact', '-f', 'wav', 'audio.wav'], dir, () => {});
        const info = await stat(join(dir, 'audio.wav'));
        log(`audio extraido ${Math.round(info.size / 1048576)}MB`);
        res.writeHead(200, { 'Content-Type': 'audio/wav', 'Content-Length': info.size, 'Cache-Control': 'no-store' });
        await pipeline(createReadStream(join(dir, 'audio.wav')), res);
        log('audio enviado');
      } catch (error) {
        log(`falha ${String(error?.message || error).split('\n')[0].slice(0, 200)}`);
        throw error;
      } finally { void rm(dir, { recursive: true, force: true }); }
      return;
    }
    if (req.method === 'POST' && path === '/media/autocut') {
      if (process.env.MRO_DEPLOYMENT_MODE !== 'desktop') return json(res, 403, { erro: 'Cortes automáticos disponíveis no localhost.' });
      await assertDesktopLicense(user.id);
      if ([...cutTasks.values()].some(t => t.user === user.id && !t.done)) return json(res, 409, { erro: 'Já há uma edição em andamento.' });
      // Streamed straight to disk: plan JSON line, "\n", then raw video bytes. Never buffers multi-GB videos in the capped heap.
      const id = randomUUID(), dir = join(MEDIA_DIR, `cut-${id}`), controller = new AbortController();
      await mkdir(dir, { recursive: true, mode: 0o700 });
      const upload = join(dir, 'original');
      let received = 0, plan;
      try {
        let head = Buffer.alloc(0), out;
        for await (const chunk of req) {
          received += chunk.length;
          if (received > MAX_UPLOAD + 2_000_000) throw new Error('Vídeo acima do limite de envio.');
          if (out) { if (!out.write(chunk)) await new Promise(r => out.once('drain', r)); continue; }
          head = Buffer.concat([head, chunk]);
          const nl = head.indexOf(10);
          if (nl < 0) { if (head.length > 2_000_000) throw new Error('Plano de cortes inválido.'); continue; }
          plan = JSON.parse(head.subarray(0, nl).toString('utf8'));
          out = createWriteStream(upload, { mode: 0o600 });
          const rest = head.subarray(nl + 1); head = Buffer.alloc(0);
          if (rest.length && !out.write(rest)) await new Promise(r => out.once('drain', r));
        }
        if (!out) throw new Error('Vídeo ausente.');
        await new Promise((ok, fail) => { out.on('error', fail); out.end(ok); });
      } catch (error) { void rm(dir, { recursive: true, force: true }); throw error; }
      const cuts = plan?.cuts;
      if (!Array.isArray(cuts) || !cuts.length || cuts.length > 2000) { void rm(dir, { recursive: true, force: true }); throw new Error('Plano de cortes inválido.'); }
      const effects = plan.effects || undefined;
      try { effectsFilter(effects); } catch (error) { void rm(dir, { recursive: true, force: true }); throw error; }
      if (res.destroyed || [...cutTasks.values()].some(t => t.user === user.id && !t.done)) { void rm(dir, { recursive: true, force: true }); return res.destroyed ? undefined : json(res, 409, { erro: 'Já há uma edição em andamento.' }); }
      const task = { user: user.id, dir, controller, progresso: 0, concluidos: 0, fase: 'preparando', done: false };
      const cutLog = message => console.log(`MRO_CUT ${user.id} ${new Date().toISOString()} ${message}`);
      cutLog(`iniciando ${cuts.length} trechos, video ${Math.round(received/1048576)}MB, rss=${Math.round(process.memoryUsage().rss/1048576)}MB`);
      cutTasks.set(id, task);
      const deadline = setTimeout(() => controller.abort(), 30 * 60 * 1000); deadline.unref();
      cutVideo(dir, { file: upload }, cuts, controller.signal, progress => { Object.assign(task, progress); if(progress.fase==='cortando')cutLog(`cortando ${progress.concluidos}/${cuts.length}`); }, effects)
        .then(result => { Object.assign(task, result, { done: true, fase: 'concluido', progresso: 100 });cutLog('concluido'); })
        .catch(error => { task.erro = controller.signal.aborted ? 'Edição interrompida.' : String(error?.message || error); task.done = true;cutLog(`falha ${controller.signal.aborted?'interrompido':'processamento'}`); })
        .finally(() => { clearTimeout(deadline); setTimeout(() => { cutTasks.delete(id); void rm(dir, { recursive: true, force: true }); }, 600000).unref(); });
      return json(res, 202, { tarefa: id });
    }
    const cutMatch = /^\/media\/autocut\/([0-9a-f-]{36})(\/video)?$/.exec(path);
    if (cutMatch) {
      const task = cutTasks.get(cutMatch[1]);
      if (!task || task.user !== user.id) return json(res, 404, { erro: 'Edição não encontrada.' });
      if (req.method === 'DELETE') { task.controller.abort(); return json(res, 200, { interrompido: true }); }
      if (req.method !== 'GET') return json(res, 405, { erro: 'Operação inválida.' });
      if (task.erro) return json(res, 400, { erro: task.erro });
      if (cutMatch[2]) {
        if (!task.done) return json(res, 409, { erro: 'A edição ainda está em andamento.' });
        // Streamed so multi-GB results never sit whole in the capped Node heap.
        const file = join(task.dir, 'editado.mp4'), info = await stat(file);
        console.log(`MRO_CUT ${user.id} ${new Date().toISOString()} enviando video editado ${Math.round(info.size/1048576)}MB`);
        res.writeHead(200, { 'Content-Type': 'video/mp4', 'Content-Length': info.size, 'Cache-Control': 'no-store' });
        await pipeline(createReadStream(file), res); return;
      }
      return json(res, 200, { progresso: task.progresso, concluidos: task.concluidos, fase: task.fase, duracao: task.duracao, durations: task.durations });
    }
    if (req.method === 'POST' && path === '/media/denoise') {
      const max = 300 * 1024 * 1024 + 100_000;
      let received = 0;
      const limited = Readable.from((async function* () {
        for await (const chunk of req) { received += chunk.length; if (received > max) throw new Error('Áudio acima do limite de 300 MB.'); yield chunk; }
      })());
      const form = await new Request('http://localhost', { method: 'POST', headers: req.headers, body: limited, duplex: 'half' }).formData();
      const audio = form.get('audio');
      if (!audio || typeof audio === 'string') throw new Error('Arquivo de áudio ausente.');
      const { wav, modelo, intensidade, motor, ganho, ms } = await denoiseAudio(MEDIA_DIR, Buffer.from(await audio.arrayBuffer()), { motor: String(form.get('motor') || 'qualidade'), intensidade: Number(form.get('intensidade') ?? 60) });
      console.log(`MRO_AUDIO_STUDIO motor=${motor} modelo=${modelo} intensidade=${intensidade} ganho=${ganho}dB ms=${ms}`);
      res.writeHead(200, { 'Content-Type': 'audio/wav', 'Content-Length': wav.length, 'Cache-Control': 'no-store', 'X-Modelo': modelo, 'X-Ganho': String(ganho), 'X-Tempo-Ms': String(ms), 'Access-Control-Expose-Headers': 'X-Modelo, X-Ganho, X-Tempo-Ms' }); res.end(wav); return;
    }
    if (req.method === 'POST' && path === '/media/upload') {
      const max = 300 * 1024 * 1024 + 100_000;
      let received = 0;
      const limited = Readable.from((async function* () {
        for await (const chunk of req) {
          received += chunk.length;
          if (received > max) throw new Error('Áudio acima do limite de 300 MB.');
          yield chunk;
        }
      })());
      const form = await new Request('http://localhost', { method: 'POST', headers: req.headers, body: limited, duplex: 'half' }).formData();
      const audio = form.get('audio');
      if (!audio || typeof audio === 'string') throw new Error('Arquivo de áudio ausente.');
      const media = await importLocalAudio(MEDIA_DIR, Buffer.from(await audio.arrayBuffer()), audio.name);
      try { await writeFile(join(MEDIA_DIR, media.id, 'owner.json'), JSON.stringify({ user_id: user.id })); }
      catch (error) { await rm(join(MEDIA_DIR, media.id), { recursive: true, force: true }); throw error; }
      return json(res, 201, media);
    }
    const media = /^\/media\/([^/]+)(?:\/(audio|separate))?$/.exec(path);
    if (media) {
      const [, id, action] = media;
      mediaDirectory(MEDIA_DIR, id);
      await assertMediaOwner(MEDIA_DIR,id,user);
      if (req.method === "GET" && !action) return json(res, 200, await mediaInfo(MEDIA_DIR, id));
      if (req.method === "POST" && action === "separate") {
        // UVR on CPU can exceed HTTP timeouts, so run it in the background and let the editor poll.
        const info = await mediaInfo(MEDIA_DIR, id);
        const range = separationRange(info, await bodyJson(req).catch(() => ({})));
        if (info.instrumentalDisponivel && rangeCovered(info.faixaSemVoz, range)) return json(res, 200, info);
        const state = separations.get(id);
        if (state?.erro) { separations.delete(id); return json(res, 400, { erro: state.erro }); }
        if (!state) {
          separations.set(id, { running: true, progresso: 0 });
          const entry = separations.get(id);
          separateVocals(MEDIA_DIR, id, (p) => { entry.progresso = p; }, range).then(() => separations.delete(id), (e) => {
            console.warn("UVR falhou:", e?.message || e);
            separations.set(id, { erro: "Não foi possível remover a voz desta música no servidor. Verifique se o UVR foi instalado (rode o atualizador) e tente novamente." });
          });
        }
        return json(res, 202, { ...info, separando: true, progresso: separations.get(id)?.progresso || 0 });
      }
      if (req.method === "GET" && action === "audio") {
        const stem = new URL(req.url || "/", "http://localhost").searchParams.get("stem") === "instrumental" ? "instrumental" : "original";
        const { file, stream } = streamMediaAudio(MEDIA_DIR, id, stem);
        const info = await stat(file);
        res.writeHead(200, { "Content-Type": "audio/wav", "Content-Length": info.size, "Cache-Control": "private, max-age=3600" });
        stream.on("error", () => res.destroy()); res.on("close", () => stream.destroy());
        return stream.pipe(res);
      }
      return json(res, 405, { erro: "Operação de mídia indisponível" });
    }
    const match = /^\/jobs\/([^/]+)(?:\/(download|retry))?$/.exec(path);
    if (!match || !validJobId(match[1])) return json(res, 404, { erro: "Atualize o servidor de renderização para a versão 3." });
    const [, id, action] = match;
    if (req.method === "POST" && !action) {
      if (queue.get(id)) { assertOwner(queue.get(id).userId,user);req.resume(); return json(res, 200, queue.get(id)); }
      if (Number(req.headers["content-length"]) > MAX_UPLOAD) return json(res, 413, { erro: "Arquivo excede o limite de envio do servidor" });
      let received = 0;
      const limited = Readable.from((async function* () {
        for await (const chunk of req) {
          received += chunk.length;
          if (received > MAX_UPLOAD) throw new Error("Arquivo excede o limite de envio do servidor");
          yield chunk;
        }
      })());
      const form = await new Request("http://localhost", { method: "POST", headers: req.headers, body: limited, duplex: "half" }).formData();
      const m = validateManifest(JSON.parse(String(form.get("manifest"))));
      const project=await ownedCloudRow(user,"customer_projects",m.projectId);
      await authorizedGeneration(user,m.projectId);
      if(!["motion","overlay"].includes(project.kind)||project.data?.status!=="pronto")throw new Error("Conclua a prévia antes de renderizar.");
      const duration=project.kind==="motion"?project.data.config?.duracao:project.data.duracao;
      if(!Number.isFinite(duration)||m.duracao>duration+0.01||duration>600)throw new Error("Duração não autorizada.");
      m.userId=user.id;
      const job = await queue.submit(id, m, async (dir) => {
        for (const [field, name] of [["video", "input.mp4"], ["sfx", "sfx.wav"]]) {
          const file = form.get(field);
          if (file && typeof file !== "string") await writeFile(join(dir, name), Buffer.from(await file.arrayBuffer()));
        }
        for (let i = 0; i < (m.audio?.clips.length ?? 0); i++) {
          const clip = m.audio.clips[i], file = form.get(`audio_${i}`), destination = join(dir, `audio_${i}`);
          if (file && typeof file !== "string") await writeFile(destination, Buffer.from(await file.arrayBuffer()));
          else if (clip.mediaId) {await assertMediaOwner(MEDIA_DIR,clip.mediaId,user);await copyMediaIntoJob(MEDIA_DIR, clip.mediaId, clip.stem || "original", destination);}
          else throw new Error(`O clipe ${i + 1} não tem um arquivo de áudio`);
        }
      });
      await showcase.register(user, id, project, m).catch(() => {});
      return json(res, 202, job);
    }
    const job = queue.get(id);
    if (!job) return json(res, 404, { erro: "Renderização não encontrada neste servidor" });
    assertOwner(job.userId,user);
    if(retentionExpired(job)){await queue.expire(id);return json(res,410,{erro:"MP4 expirado após dois dias"});}
    if (req.method === "GET" && !action) return json(res, 200, job);
    if (req.method === "POST" && action === "retry") return json(res, 202, await queue.retry(id));
    if (req.method === "DELETE" && !action) { await queue.remove(id); return json(res, 200, { ok: true }); }
    if (req.method === "GET" && action === "download") {
      if (job.status !== "concluido") return json(res, 409, { erro: "O MP4 ainda não está pronto" });
      const file = join(queue.directory(id), "final.mp4");
      const info = await stat(file);
      const name = job.nome.replace(/[^a-zA-Z0-9_-]+/g, "_").slice(0, 100) || "video";
      res.writeHead(200, { "Content-Type": "video/mp4", "Content-Length": info.size, "Content-Disposition": `attachment; filename="${name}.mp4"` });
      const stream = createReadStream(file);
      stream.on("error", () => res.destroy()); res.on("close", () => stream.destroy());
      return stream.pipe(res);
    }
    return json(res, 405, { erro: "Operação indisponível" });
  } catch (e) {
    const code=e?.cause?.code;
    const safeCode=typeof code==='string'&&/^[A-Z][A-Z0-9_]{1,50}$/.test(code)?code:'';
    if(path.startsWith('/media/autocut')&&diagnosticUser)console.log(`MRO_CUT ${diagnosticUser} ${new Date().toISOString()} falha ${safeCode?'conexao':'autenticacao'}${safeCode?' '+safeCode:''}`);
    console.warn("Operação recusada:",req.method,path,e?.message||"erro",safeCode);
    if (!res.headersSent) json(res, e?.status|| (safeCode?503:400), { erro: String(e?.message || e) });
    else res.destroy();
  }
});
server.requestTimeout = 0;
server.listen(PORT, HOST, () => console.log(`MotionMRO render v3 em http://${HOST}:${PORT} · dados: ${DATA_DIR} · workers: ${queue.concurrency}`));
