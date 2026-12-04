// Starts and keeps alive every native MotionMRO service; launched at Windows sign-in.
import { spawn } from 'node:child_process';
import { createWriteStream, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, delimiter } from 'node:path';
import { state, tools, root, PORTS, bin, cleanEnv } from './common.mjs';
import { startPostgres, appEnvironment } from './setup.mjs';

const logs = join(state, 'logs');
mkdirSync(logs, { recursive: true });
writeFileSync(join(state, 'supervisor.pid'), String(process.pid));
const supLog = createWriteStream(join(logs, 'supervisor.log'), { flags: 'a' });
function note(text) { const line = `${new Date().toISOString()} ${text}`; supLog.write(line + '\n'); console.log(line); }
note(`supervisor iniciado (PID ${process.pid}).`);
const bridgeKey = createHash('sha256').update(readFileSync(join(state, 'settings-key'), 'utf8').trim() + ':desktop-bridge').digest('hex');
const PATH = [join(tools, 'ffmpeg', 'bin'), tools, join(tools, 'audio', 'bin'), process.env.PATH].join(delimiter);
const base = appEnvironment({ PATH, MRO_DESKTOP_BRIDGE_KEY: bridgeKey });
const node = process.execPath;
const services = [
  { name: 'gateway', cmd: node, args: () => ['--max-old-space-size=128', join(root, 'deploy/windows/native/gateway.mjs')], env: { PATH } },
  { name: 'app', cmd: node, args: () => ['--max-old-space-size=384', join(root, '.output/server/index.mjs')], env: { ...base, HOST: '127.0.0.1', PORT: String(PORTS.app), NITRO_HOST: '127.0.0.1', NITRO_PORT: String(PORTS.app), NODE_ENV: 'production' } },
  { name: 'render', cmd: node, args: () => [join(root, 'render-server/server.mjs')], env: { ...base, HOST: '127.0.0.1', PORT: String(PORTS.render), DATA_DIR: join(state, 'renders'), RENDER_CONCURRENCY: '1', MAX_UPLOAD_MB: '20480', PUPPETEER_CACHE_DIR: join(state, 'puppeteer'), UVR_MODEL_DIR: join(state, 'uvr-models'), AUDIO_SEPARATOR_COMMAND: join(tools, 'audio', 'bin', bin('audio-separator')), DEEPFILTER_COMMAND: join(tools, 'audio', 'bin', bin('deepFilter')), RNNOISE_MODEL: join(tools, 'audio', 'rnnoise', 'sh.rnnn'), PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' } },
  { name: 'bridge', cmd: node, args: () => ['--max-old-space-size=128', join(root, 'deploy/windows/bridge.mjs')], env: base },
];
let stopping = false;
const children = new Set();
function launch(s, delay = 1000) {
  if (stopping) return;
  const out = createWriteStream(join(logs, `${s.name}.log`), { flags: 'a' });
  let child;
  try { if (s.name !== 'gateway') startPostgres(); child = spawn(s.cmd, s.args(), { cwd: root, env: cleanEnv({ ...process.env, ...s.env }), windowsHide: true }); }
  catch (e) { out.end(`${new Date().toISOString()} ${e.message}\n`); return setTimeout(() => launch(s, Math.min(delay * 2, 30000)), delay); }
  children.add(child);
  note(`${s.name}: iniciado (PID ${child.pid}).`);
  const started = Date.now();
  child.stdout.pipe(out, { end: false }); child.stderr.pipe(out, { end: false });
  child.on('error', (e) => out.write(`${new Date().toISOString()} ${e.message}\n`));
  child.on('exit', (code) => {
    children.delete(child);
    out.end(`${new Date().toISOString()} saiu (${code})\n`);
    if (!stopping) note(`${s.name}: saiu (código ${code}); reiniciando.`);
    const next = Date.now() - started > 60000 ? 1000 : Math.min(delay * 2, 30000);
    setTimeout(() => launch(s, next), next);
  });
}
function stop() { stopping = true; for (const c of children) c.kill(); setTimeout(() => process.exit(0), 3000).unref(); }
process.on('SIGINT', stop); process.on('SIGTERM', stop);
try { startPostgres(); note('banco local conferido.'); } catch (e) { note(`banco local: ${e.message}`); }
for (const s of services) launch(s);
setInterval(() => { try { startPostgres(); } catch {} }, 30000);
note(`MotionMRO local iniciado (portas ${PORTS.gateway}, ${PORTS.app}, ${PORTS.render}, ${PORTS.bridge}).`);
