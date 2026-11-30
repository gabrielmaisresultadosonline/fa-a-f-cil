import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';

export const findImages = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator(z.object({ projectId: z.uuid(), query: z.string().trim().min(2).max(120), largura: z.number().int().min(100).max(8000), altura: z.number().int().min(100).max(8000), max: z.number().int().min(1).max(3).default(2) }))
  .handler(async ({ data, context }) => {
    const { assertDesktopAccess } = await import('./desktopAccess');
    await assertDesktopAccess(context.userId);
    const { data: project } = await context.supabase.from('customer_projects').select('id').eq('id', data.projectId).eq('user_id', context.userId).maybeSingle();
    if (!project) throw new Error('Projeto não encontrado.');
    const { searchCommons } = await import('./images.server');
    try { return { images: await searchCommons(data.query, data.largura, data.altura, data.max) }; }
    catch (e) { console.error('Busca de imagens indisponível', e); return { images: [] }; }
  });