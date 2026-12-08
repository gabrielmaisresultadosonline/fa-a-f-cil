import { z } from 'zod';
import { supabase } from '@/integrations/supabase/client';

const publicSettingsSchema = z.object({
  sales_enabled: z.boolean(),
  render_url: z.string(),
  model: z.string(),
  prices: z.record(z.string(), z.unknown()),
});

export async function loadPublicSettings() {
  const { data, error } = await supabase.rpc('public_app_settings');
  if (error) throw new Error('Não foi possível carregar as configurações.');
  return data === null ? null : publicSettingsSchema.parse(data);
}