import { supabase } from '@/integrations/supabase/client';

let pending: Promise<string> | undefined;
// Coalesce concurrent validations, never retain authorization after the request.
export function repositoryOwner(): Promise<string> {
  if (pending) return pending;
  const task = supabase.auth.getUser().then(({ data, error }) => {
    if (error || !data.user) throw new Error('Entre na sua conta para acessar seus projetos.');
    return data.user.id;
  });
  pending = task;
  void task.finally(() => { if (pending === task) pending = undefined; }).catch(() => {});
  return task;
}