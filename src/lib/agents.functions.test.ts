import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Agent } from './agentModels';
import { CREATION_RULES } from './projectBrief';

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), insert: vi.fn(), fetch: vi.fn(), token: vi.fn(), access: vi.fn() }));
vi.mock('@tanstack/react-start', () => ({
  createServerFn: () => {
    const builder = {
      middleware: () => builder,
      inputValidator: () => builder,
      handler: (handler: (input: { data: unknown; context: { userId: string } }) => unknown) =>
        (input: { data: unknown }) => handler({ data: input.data, context: { userId: 'owner' } }),
    };
    return builder;
  },
}));
vi.mock('@/integrations/supabase/auth-middleware', () => ({ requireSupabaseAuth: {} }));
vi.mock('@/integrations/supabase/client.server', () => ({ supabaseAdmin: { rpc: mocks.rpc, from: () => ({ insert: mocks.insert }) } }));
vi.mock('./saas.server', () => ({ openaiToken: mocks.token }));
vi.mock('./desktopAccess', () => ({ assertDesktopAccess: mocks.access }));
vi.mock('./netRetry.server', () => ({ fetchWithRetry: mocks.fetch }));
import { runAgent } from './agents.functions';

beforeEach(() => {
  vi.clearAllMocks();
  mocks.rpc.mockResolvedValue({ data: 'reservation', error: null });
  mocks.insert.mockResolvedValue({ error: null });
  mocks.token.mockResolvedValue('synthetic-test-token');
  mocks.fetch.mockImplementation(async (_provider: string, _url: string, request: () => RequestInit) => {
    request();
    return new Response(JSON.stringify({ status: 'completed', output: [{ content: [{ type: 'output_text', text: 'concluído' }] }], usage: { input_tokens: 100, output_tokens: 50, input_tokens_details: { cached_tokens: 40 } } }), { status: 200 });
  });
});

describe('agent request and accounting use the same stage model', () => {
  it.each<Agent>(['diretor', 'roteirista', 'desenvolvedor', 'narrador', 'narrador_editor', 'overlay_plano', 'overlay_dev', 'cortes'])('%s ignores a client override and records its real model', async agent => {
    await runAgent({ data: { agente: agent, contexto: 'Conteúdo do vídeo', largura: 1080, altura: 1920, projectId: '00000000-0000-4000-8000-000000000001', stage: 'test', modelo: 'gpt-6.1-terra' } });
    const expected = ['overlay_plano', 'overlay_dev'].includes(agent) ? 'gpt-6.1-terra' : 'gpt-6-luna';
    const requestFactory = mocks.fetch.mock.calls[0]?.[2] as (() => RequestInit) | undefined;
    if (!requestFactory) throw new Error('Request missing');
    const body = JSON.parse(String(requestFactory().body)) as { model: string; input?: { role: string; content: string }[] };
    expect(body.model).toBe(expected);
    expect(body.input?.[0]?.content).toContain(CREATION_RULES.replaceAll('WIDTH', '1080').replaceAll('HEIGHT', '1920'));
    expect(mocks.fetch.mock.calls[0]?.[1]).toBe('https://api.openai.com/v1/responses');
    expect(mocks.fetch.mock.calls[0]?.[3]).toBe(1);
    expect(mocks.insert).toHaveBeenCalledWith(expect.objectContaining({ model: expected, input_tokens: 100, output_tokens: 50, cached_input_tokens: 40, user_id: 'owner' }));
    expect(mocks.access).toHaveBeenCalledWith('owner');
  });
  it('returns the Responses text to the existing pipeline', async () => {
    await expect(runAgent({ data: { agente: 'diretor', contexto: 'Ideia', largura: 1080, altura: 1920, projectId: '00000000-0000-4000-8000-000000000001', stage: 'test' } })).resolves.toEqual({ text: 'concluído', entrada: 100, saida: 50 });
  });
  it('does not spend Terra as an automatic fallback when Luna is unavailable', async () => {
    mocks.fetch.mockResolvedValue(new Response('model unavailable', { status: 404 }));
    await expect(runAgent({ data: { agente: 'narrador', contexto: 'Texto', largura: 1080, altura: 1920, projectId: '00000000-0000-4000-8000-000000000001', stage: 'test' } })).rejects.toThrow('modelo configurado');
    expect(mocks.fetch).toHaveBeenCalledTimes(1);
    expect(mocks.insert).not.toHaveBeenCalled();
  });
});