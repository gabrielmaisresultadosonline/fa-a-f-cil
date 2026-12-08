import { z } from 'zod';
import { supabase } from '@/integrations/supabase/client';

const publicSettingsSchema = z.object({
  sales_enabled: z.boolean(),
  render_url: z.string(),
  model: z.string(),
  prices: z.record(z.string(), z.unknown()),
  // Absent on installations whose database predates the welcome trial.
  signup_trial_enabled: z.boolean().optional().default(false),
  signup_trial_code: z.string().optional().default(''),
  signup_trial_days: z.number().optional().default(1),
});

export async function loadPublicSettings() {
  const { data, error } = await supabase.rpc('public_app_settings');
  if (error) throw new Error('Não foi possível carregar as configurações.');
  return data === null ? null : publicSettingsSchema.parse(data);
}