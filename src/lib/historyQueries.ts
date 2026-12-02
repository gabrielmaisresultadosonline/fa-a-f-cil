import { queryOptions } from '@tanstack/react-query';
import { listOverlays } from './overlays';
import { listProjects } from './projects';
import { supabase } from '@/integrations/supabase/client';

export async function historyOwner() {
  const { data } = await supabase.auth.getSession();
  return data.session?.user.id ?? 'signed-out';
}
export const overlayHistory = (owner: string) => queryOptions({ queryKey: ['project-history', owner, 'overlay'], queryFn: listOverlays, staleTime: 30_000 });
export const motionHistory = (owner: string) => queryOptions({ queryKey: ['project-history', owner, 'motion'], queryFn: listProjects, staleTime: 30_000 });