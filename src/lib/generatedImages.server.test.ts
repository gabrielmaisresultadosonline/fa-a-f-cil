// @vitest-environment node
import { beforeEach, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ download: vi.fn(), upload: vi.fn(), rpc: vi.fn(), insert: vi.fn(), fetch: vi.fn() }));
vi.mock('@/integrations/supabase/client.server', () => ({ supabaseAdmin: { storage: { from: () => ({ download: mocks.download, upload: mocks.upload }) }, rpc: mocks.rpc, from: () => ({ insert: mocks.insert }) } }));
vi.mock('./saas.server', () => ({ openaiToken: async () => 'synthetic-test-token' }));
import { generateSupportImage } from './generatedImages.server';
beforeEach(() => {
  vi.clearAllMocks(); vi.stubGlobal('fetch', mocks.fetch);
  mocks.download.mockResolvedValue({ data: null }); mocks.upload.mockResolvedValue({ error: null });
  mocks.rpc.mockResolvedValue({ data: 'reservation', error: null }); mocks.insert.mockResolvedValue({ error: null });
  mocks.fetch.mockResolvedValue(new Response(JSON.stringify({ data: [{ b64_json: 'aW1hZ2Vt' }], usage: { input_tokens: 12, output_tokens: 24 } })));
});
it('generates one medium WebP with Flare and records actual usage', async () => {
  const result = await generateSupportImage('owner', 'project', 'Paisagem', 1920, 1080);
  expect(result.src).toBe('data:image/webp;base64,aW1hZ2Vt');
  expect(mocks.fetch).toHaveBeenCalledTimes(1);
  expect(mocks.fetch.mock.calls[0]?.[0]).toBe('https://api.openai.com/v1/images/generations');
  const body = JSON.parse(String(mocks.fetch.mock.calls[0]?.[1]?.body));
  expect(body).toMatchObject({ model: 'gpt-image-2.6-flare', quality: 'medium', n: 1, output_format: 'webp', size: '1536x1024' });
  expect(mocks.insert).toHaveBeenCalledWith(expect.objectContaining({ model: 'gpt-image-2.6-flare', input_tokens: 12, output_tokens: 24 }));
  expect(mocks.upload.mock.calls[0]?.[0]).toMatch(/^owner\/generated\/project\/[a-f0-9]+\.webp$/);
});
it('reuses saved images without generating or consuming a reservation call', async () => {
  mocks.download.mockResolvedValue({ data: new Blob(['imagem']) });
  await generateSupportImage('owner', 'project', 'Paisagem', 1920, 1080);
  expect(mocks.fetch).not.toHaveBeenCalled(); expect(mocks.rpc).not.toHaveBeenCalled();
});
it('does not replay rejected image calls or end the main production', async () => {
  mocks.fetch.mockResolvedValue(new Response('', { status: 503 }));
  await expect(generateSupportImage('owner', 'project', 'Paisagem', 1920, 1080)).rejects.toThrow('503');
  expect(mocks.fetch).toHaveBeenCalledTimes(1);
  expect(mocks.rpc).not.toHaveBeenCalledWith('finish_generation', expect.anything());
});