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
    try {
      const images = await searchCommons(data.query, data.largura, data.altura, data.max);
      if (images.length) return { images };
    } catch (e) { console.error('Busca de imagens indisponível', e); return { images: [] }; }
    // Prefer reusable existing images; only generate when the search found none.
    try {
      const { generateSupportImage } = await import('./generatedImages.server');
      return { images: [await generateSupportImage(context.userId, data.projectId, data.query, data.largura, data.altura)] };
    } catch (e) { console.error('Imagem de apoio indisponível', e instanceof Error ? e.message : 'erro'); return { images: [] }; }
  });