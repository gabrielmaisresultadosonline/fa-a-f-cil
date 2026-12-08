// "Limpar tudo" for the Windows installation: removes everything this account created on the PC (projects are
// deleted by the caller through the local database). Tokens, the account, settings and the saved face photo stay.
import { readdir, lstat, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { folderBytes } from './diagnostics.mjs';
const uuid = /^[0-9a-f-]{36}$/i;
/** Top-level folders inside the owner's private files that are settings, not creations. */
export const KEPT_ASSET_FOLDERS = ['rosto'];
async function owned(file, key, userId) { return (await readFile(file, 'utf8').then(JSON.parse).catch(() => null))?.[key] === userId; }
/** Render folders of this owner; a waiting or running one blocks the wipe. */
export async function ownedRenderIds(state, userId) {
  const ids = [], active = [];
  for (const id of await readdir(join(state, 'renders')).catch(() => [])) {
    if (!uuid.test(id)) continue;
    const dir = join(state, 'renders', id), s = await lstat(dir).catch(() => null);
    if (!s || s.isSymbolicLink()) continue;
    const job = await readFile(join(dir, 'job.json'), 'utf8').then(JSON.parse).catch(() => null);
    if (job?.userId !== userId) continue;
    ids.push(id);
    if (job.status === 'renderizando' || job.status === 'na fila') active.push(id);
  }
  return { ids, active };
}
async function removeTree(dir, budget) {
  const s = await lstat(dir).catch(() => null);
  if (!s || s.isSymbolicLink()) return 0;
  const bytes = await folderBytes(dir, budget).catch(() => 0);
  await rm(dir, { recursive: true, force: true });
  return bytes;
}
export async function wipeOwnedFiles(state, userId) {
  if (!uuid.test(userId)) throw new Error('Conta inválida.');
  const budget = { remaining: 2000000 };
  const result = { freedBytes: 0, renders: 0, media: 0, files: 0 };
  const { ids, active } = await ownedRenderIds(state, userId);
  if (active.length) throw new Error('Há uma renderização em andamento. Aguarde terminar antes de limpar tudo.');
  for (const id of ids) { result.freedBytes += await removeTree(join(state, 'renders', id), budget); result.renders++; }
  const mediaRoot = join(state, 'renders', 'media');
  for (const id of await readdir(mediaRoot).catch(() => [])) {
    if (!uuid.test(id) || !await owned(join(mediaRoot, id, 'owner.json'), 'user_id', userId)) continue;
    result.freedBytes += await removeTree(join(mediaRoot, id), budget); result.media++;
  }
  for (const base of [join(state, 'storage', 'customer-assets', userId), join(state, 'storage', '.meta', 'customer-assets', userId)]) {
    for (const e of await readdir(base, { withFileTypes: true }).catch(() => [])) {
      if (KEPT_ASSET_FOLDERS.includes(e.name) || e.isSymbolicLink()) continue;
      const target = join(base, e.name);
      if (e.isDirectory()) result.freedBytes += await removeTree(target, budget);
      else { const s = await lstat(target).catch(() => null); await rm(target, { force: true }); result.freedBytes += s?.size || 0; }
      result.files++;
    }
  }
  return result;
}
