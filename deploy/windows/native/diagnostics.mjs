// Local Node-only diagnostics. Never expose raw logs, credentials, other owners or arbitrary paths.
import { readdir, lstat, readFile, open, rm, statfs } from 'node:fs/promises';
import { join } from 'node:path';
const uuid = /^[0-9a-f-]{36}$/i;
export async function folderBytes(dir, budget = { remaining: 100000 }) {
  const root=await lstat(dir).catch(()=>null);if(!root||root.isSymbolicLink())return 0;
  let bytes = 0;
  for (const e of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
    if (--budget.remaining < 0) throw new Error('Há muitos arquivos para medir; tente novamente após limpar os MP4s.');
    if (e.isSymbolicLink()) continue;
    const file = join(dir, e.name), s = await lstat(file).catch(() => null);
    if (!s || s.isSymbolicLink()) continue;
    bytes += s.isDirectory() ? await folderBytes(file, budget) : s.size;
  }
  return bytes;
}
export async function ownedRenders(state, userId, outbox) {
  const results = [];
  for (const id of await readdir(join(state, 'renders')).catch(() => [])) {
    if (!uuid.test(id)) continue;
    const dir = join(state, 'renders', id);
    if ((await lstat(dir)).isSymbolicLink()) continue;
    const job = await readFile(join(dir, 'job.json'), 'utf8').then(JSON.parse).catch(() => null);
    if (job?.userId !== userId) continue;
    const file = join(dir, 'final.mp4');
    const s = await lstat(file).catch(() => null);
    results.push({ id, job, file, bytes: s?.isFile() ? s.size : 0, total: await folderBytes(dir), cleanable: job.status === 'concluido' && outbox['mp4:' + id] === true && s?.isFile() === true });
  }
  return results;
}
export async function cleanCompleted(state, userId, outbox) {
  let freed = 0;
  for (const item of await ownedRenders(state, userId, outbox)) {
    if (!item.cleanable) continue;
    // Keep job metadata, inputs, private projects and unsynced/active jobs untouched.
    await rm(item.file); freed += item.bytes;
  }
  return freed;
}
export function productionMetrics(projects, renders) {
  const ready = projects.filter(p => p.data?.status === 'pronto');
  const generation = ready.map(p=>p.data.generationDurationMs).filter(t => Number.isFinite(t) && t > 0);
  const complete = renders.filter(r => r.job.status === 'concluido');
  const render = complete.map(r => r.job.fim - r.job.inicio).filter(t => Number.isFinite(t) && t > 0);
  const mean = a => a.length ? Math.round(a.reduce((sum, t) => sum + t, 0) / a.length) : null;
  return { generated: ready.length, rendered: complete.length, generationMs: mean(generation), renderMs: mean(render) };
}
export async function ownedMediaBytes(state,userId){
  const root=join(state,'renders','media');let bytes=0;
  for(const id of await readdir(root).catch(()=>[])){
    if(!uuid.test(id))continue;const dir=join(root,id);if((await lstat(dir)).isSymbolicLink())continue;
    const owner=await readFile(join(dir,'owner.json'),'utf8').then(JSON.parse).catch(()=>null);
    if(owner?.user_id===userId)bytes+=await folderBytes(dir);
  }
  return bytes;
}
export async function diskFree(state) {
  try { const s = await statfs(state); return s.bavail * s.bsize; } catch { return null; }
}
export function operationName(path) {
  if (path.includes('/media/autocut')) return 'Cortes automáticos';
  if (path.startsWith('/auth/')) return 'Sessão local';
  if (path.includes('/media/youtube') || path.includes('/media/tarefa/')) return 'YouTube';
  if (path.startsWith('/render')) return 'Renderizador';
  if (path.startsWith('/storage/')) return 'Arquivos locais';
  if (path.startsWith('/rest/')) return 'Banco local';
  if (path.startsWith('/_serverFn/')) return 'Geração / configurações';
  return 'Estúdio';
}
export async function safeCutLog(state, userId) {
  const h = await open(join(state, 'logs', 'render.log'), 'r').catch(() => null);
  if (!h) return [];
  try {
    const s = await h.stat(), length = Math.min(65536, s.size), b = Buffer.alloc(length);
    await h.read(b, 0, length, Math.max(0, s.size - length));
    return b.toString().split(/\r?\n/).filter(line => line.startsWith(`MRO_CUT ${userId} `)).map(line => line.slice(`MRO_CUT ${userId} `.length)).filter(line => /^\d{4}-[\dT:.Z-]+ (iniciando|cortando \d+\/\d+|concluido|falha (interrompido|processamento|autenticacao|conexao)( [A-Z][A-Z0-9_]{1,50})?)$/.test(line)).slice(-100);
  } finally { await h.close(); }
}
/** Overlay creation/save/load milestones posted by the studio (MRO_OVERLAY), owner-tagged, newest last. */
export async function safeOverlayLog(state, userId) {
  const h = await open(join(state, 'logs', 'render.log'), 'r').catch(() => null);
  if (!h) return [];
  try {
    const s = await h.stat(), length = Math.min(524288, s.size), b = Buffer.alloc(length);
    await h.read(b, 0, length, Math.max(0, s.size - length));
    const prefix = `MRO_OVERLAY ${userId} `;
    return b.toString().split(/\r?\n/).filter(line => line.startsWith(prefix)).map(line => line.slice(prefix.length))
      .filter(line => /^\d{4}-\d\d-\d\dT[\d:.]+Z \S/.test(line) && !/(token|cookie|bearer|authorization|apikey|sk-[A-Za-z0-9])/i.test(line)).slice(-400);
  } finally { await h.close(); }
}
export async function safeYoutubeLog(state, userId) {
  // Read a bounded tail, then accept only controlled diagnostics tagged for this owner.
  const h = await open(join(state, 'logs', 'render.log'), 'r').catch(() => null);
  if (!h) return [];
  try {
    const s = await h.stat(), length = Math.min(65536, s.size), b = Buffer.alloc(length);
    await h.read(b, 0, length, Math.max(0, s.size - length));
    return b.toString().split(/\r?\n/).filter(line => line.startsWith(`MRO_YOUTUBE ${userId} `)).map(line => line.slice(`MRO_YOUTUBE ${userId} `.length)).filter(line => /^\d{4}-[\dT:.Z-]+ (iniciando|baixando \d{1,3}%|convertendo|concluido|falha (browser|runtime|restricao|download))$/.test(line)).slice(-60);
  } finally { await h.close(); }
}