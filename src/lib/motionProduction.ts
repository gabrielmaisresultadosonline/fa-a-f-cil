import { supabase } from '@/integrations/supabase/client';
import type { Project } from './projects';
import { ProductionRegistry } from './productionRegistry';
import { repositoryOwner } from './repositoryOwner';

const productions = new ProductionRegistry<Project>();
const key = (owner: string, id: string) => `${owner}:${id}`;
export async function activeMotion(id: string) {
  const { data } = await supabase.auth.getSession();
  return data.session ? productions.get(key(data.session.user.id, id)) : undefined;
}
export async function watchMotion(id: string, update: (p: Project, busy: boolean) => void) {
  const owner = await repositoryOwner(); const idKey = key(owner, id);
  const read = () => { const entry = productions.get(idKey); if(entry) update({...entry.value},entry.busy); };
  const off = productions.subscribe(idKey,read);read();return off;
}
export async function startMotionProduction(p: Project, execute: (p: Project, update: (p: Project) => void, signal: AbortSignal) => Promise<void>) {
  const owner=await repositoryOwner();await productions.run(key(owner,p.id),p,execute);
}
export function clearMotionProductions() { productions.clear(); }