import { supabase } from '@/integrations/supabase/client';
import type { OverlayProject } from './overlays';
import { ProductionRegistry } from './productionRegistry';
import { adoptFinished } from './overlayMerge';

const productions = new ProductionRegistry<OverlayProject>(true);

/** A late repository read may never replace a newer live/saved snapshot with fewer overlays. */
export function preferredOverlay(saved: OverlayProject | null, live: OverlayProject | null | undefined) {
  if (!live) return saved;
  if (!saved) return { ...live };
  const [newer, older] = live.atualizadoEm >= saved.atualizadoEm ? [live, saved] : [saved, live];
  // An empty newer list is a stale/partial read, never a deletion of finished animations.
  if (!newer.overlays.length && older.overlays.some(o => o.html)) return { ...newer, overlays: older.overlays };
  // The newer snapshot decides which overlays exist; finished animations from the older one are kept.
  return { ...newer, overlays: adoptFinished(newer.overlays, older.overlays) };
}
const key = (owner: string, id: string) => `${owner}:${id}`;
async function sessionOwner() {
  const { data } = await supabase.auth.getSession();
  if (!data.session) throw new Error('Entre na sua conta para acompanhar a criação.');
  return data.session.user.id;
}
export async function activeOverlay(id: string) {
  const { data } = await supabase.auth.getSession();
  return data.session ? productions.get(key(data.session.user.id, id)) : undefined;
}
export async function watchOverlay(id: string, update: (p: OverlayProject, busy: boolean) => void) {
  const owner = await sessionOwner();
  const idKey = key(owner, id);
  const read = () => { const entry = productions.get(idKey); if (entry) update({ ...entry.value }, entry.busy); };
  const off = productions.subscribe(idKey, read); read();
  return off;
}
export async function rememberOverlay(p: OverlayProject) {
  const owner = await sessionOwner();
  productions.remember(key(owner, p.id), { ...p });
}
export async function forgetOverlay(id: string) {
  const owner = await sessionOwner();
  productions.remove(key(owner, id));
}
export async function startOverlayProduction(p: OverlayProject, execute: (p: OverlayProject, update: (p: OverlayProject) => void, signal: AbortSignal) => Promise<void>) {
  const owner = await sessionOwner();
  const idKey = key(owner, p.id);
  const initial = preferredOverlay(p, productions.get(idKey)?.value) ?? p;
  await productions.run(idKey, initial, execute);
}
export async function stopOverlayProduction(id: string) {
  const { data } = await supabase.auth.getSession();
  if (data.session) productions.stop(key(data.session.user.id, id));
}
export function clearOverlayProductions() { productions.clear(); }