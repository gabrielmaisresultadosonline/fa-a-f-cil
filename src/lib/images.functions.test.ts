import { beforeEach, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ search: vi.fn(), generate: vi.fn(), access: vi.fn() }));
vi.mock('@tanstack/react-start', () => ({ createServerFn: () => {
  const query = { select: () => query, eq: () => query, maybeSingle: async () => ({ data: { id: 'project' } }) };
  const builder = { middleware: () => builder, inputValidator: () => builder, handler: (handler: (input: unknown) => unknown) => (input: { data: unknown }) => handler({ data: input.data, context: { userId: 'owner', supabase: { from: () => query } } }) };
  return builder;
} }));
vi.mock('@/integrations/supabase/auth-middleware', () => ({ requireSupabaseAuth: {} }));
vi.mock('./desktopAccess', () => ({ assertDesktopAccess: mocks.access }));
vi.mock('./images.server', () => ({ searchCommons: mocks.search }));
vi.mock('./generatedImages.server', () => ({ generateSupportImage: mocks.generate }));
import { findImages } from './images.functions';
const input = { data: { projectId: '00000000-0000-4000-8000-000000000001', query: 'Paisagem', largura: 1920, altura: 1080, max: 2 } };
beforeEach(() => { vi.clearAllMocks(); });
it('uses existing images without a paid image generation', async () => {
  mocks.search.mockResolvedValue([{ src: 'saved-image' }]);
  await expect(findImages(input)).resolves.toEqual({ images: [{ src: 'saved-image' }] });
  expect(mocks.generate).not.toHaveBeenCalled();
});
it('generates only one support image when no existing image fits', async () => {
  mocks.search.mockResolvedValue([]); mocks.generate.mockResolvedValue({ src: 'generated-image' });
  await expect(findImages(input)).resolves.toEqual({ images: [{ src: 'generated-image' }] });
  expect(mocks.generate).toHaveBeenCalledTimes(1);
  expect(mocks.generate).toHaveBeenCalledWith('owner', input.data.projectId, 'Paisagem', 1920, 1080);
});
it('does not add paid calls during a search outage', async () => {
  mocks.search.mockRejectedValue(new Error('offline'));
  await expect(findImages(input)).resolves.toEqual({ images: [] });
  expect(mocks.generate).not.toHaveBeenCalled();
});