import { supabase } from '@/integrations/supabase/client';
import type { OverlayProject } from './overlays';
import { ProductionRegistry } from './productionRegistry';
import { repositoryOwner } from './repositoryOwner';

const productions = new ProductionRegistry<OverlayProject>();
const key = (owner: string, id: string) => `${owner}:${id}`;
export async function activeOverlay(id: string) {
  const { data } = await supabase.auth.getSession();
  return data.session ? productions.get(key(data.session.user.id, id)) : undefined;
}
export async function watchOverlay(id: string, update: (p: OverlayProject, busy: boolean) => void) {
  const owner = await repositoryOwner();
  const idKey = key(owner, id);
  const read = () => { const entry = productions.get(idKey); if (entry) update({ ...entry.value }, entry.busy); };
  const off = productions.subscribe(idKey, read); read();
  return off;
}
export async function startOverlayProduction(p: OverlayProject, execute: (p: OverlayProject, update: (p: OverlayProject) => void, signal: AbortSignal) => Promise<void>) {
  const owner = await repositoryOwner();
  await productions.run(key(owner, p.id), p, execute);
}
export async function stopOverlayProduction(id: string) {
  const { data } = await supabase.auth.getSession();
  if (data.session) productions.stop(key(data.session.user.id, id));
}
export function clearOverlayProductions() { productions.clear(); }