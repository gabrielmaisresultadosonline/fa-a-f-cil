// Idle tracking for the Windows installation: the bridge records the last real use in logs/activity.json and
// tray.ps1 closes every MotionMRO service after one hour without it. Polling from an open tab is not use.
import { writeFile, mkdir, readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

export const IDLE_LIMIT_MS = 60 * 60 * 1000;
const POLLING = new Set(['/desktop/control', '/desktop/health', '/desktop/status', '/desktop/logs', '/desktop/license', '/desktop/profile']);
/** True for requests that mean somebody (or an unattended creation/render) is using the studio. */
export function countsAsActivity(pathname, method, refreshing = false) {
  if (pathname === '/desktop/activity') return true;
  if (refreshing || POLLING.has(pathname)) return false;
  return !['GET', 'HEAD', 'OPTIONS'].includes(String(method).toUpperCase());
}
/** Renders waiting or running keep the PC "in use" even with the browser closed. */
export async function rendersInProgress(state) {
  let count = 0;
  for (const id of await readdir(join(state, 'renders')).catch(() => [])) {
    if (!/^[0-9a-f-]{36}$/i.test(id)) continue;
    const job = await readFile(join(state, 'renders', id, 'job.json'), 'utf8').then(JSON.parse).catch(() => null);
    if (job?.status === 'renderizando' || job?.status === 'na fila') count++;
  }
  return count;
}
export function isIdle(lastActivityMs, nowMs, limitMs = IDLE_LIMIT_MS) { return nowMs - lastActivityMs >= limitMs; }
export function createActivityTracker(state, { now = Date.now, busy = () => rendersInProgress(state), writeEveryMs = 30000 } = {}) {
  const file = join(state, 'logs', 'activity.json');
  let last = now(), written = 0, open = 0;
  async function save(force = false) {
    if (!force && now() - written < writeEveryMs) return;
    written = now();
    try { await mkdir(join(state, 'logs'), { recursive: true }); await writeFile(file, JSON.stringify({ last: new Date(last).toISOString(), open })); } catch {}
  }
  return {
    file,
    last: () => last,
    touch() { last = now(); return save(); },
    /** Marks a request that is still running (long upload, cut or render call); returns its end callback. */
    begin() { open++; last = now(); void save(); let done = false; return () => { if (done) return; done = true; open = Math.max(0, open - 1); last = now(); }; },
    /** Periodic check: unfinished requests and renders count as use. */
    async tick() { if (open > 0 || await Promise.resolve(busy()).catch(() => 0) > 0) last = now(); await save(true); },
  };
}
