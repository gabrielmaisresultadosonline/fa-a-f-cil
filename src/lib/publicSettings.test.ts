import { beforeEach, describe, expect, it, vi } from 'vitest';

const rpc = vi.hoisted(() => vi.fn());
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc } }));
import { loadPublicSettings } from './publicSettings';

describe('public settings boundary', () => {
  beforeEach(() => rpc.mockReset());
  it('returns only explicitly public fields, excluding administrative fields', async () => {
    rpc.mockResolvedValue({ data: { sales_enabled: false, render_url: 'https://example.com/render', model: 'gpt-6-luna', prices: {}, infinite_handle: 'private', render_engine: 'private', future_secret: 'private' }, error: null });
    expect(await loadPublicSettings()).toEqual({ sales_enabled: false, render_url: 'https://example.com/render', model: 'gpt-6-luna', prices: {}, signup_trial_enabled: false, signup_trial_code: '', signup_trial_days: 1 });
    expect(rpc).toHaveBeenCalledWith('public_app_settings');
  });
  it('fails closed without exposing database errors', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'private database details' } });
    await expect(loadPublicSettings()).rejects.toThrow('Não foi possível carregar as configurações.');
  });
});