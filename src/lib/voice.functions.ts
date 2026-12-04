import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { validateNarration } from './narrationPolicy';

export const voiceOptions = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).handler(async () => {
  const { readVoiceConfig } = await import('./voice.server');
  const config = await readVoiceConfig();
  return { configured: !!config?.token && !!config.voiceId, voiceId: config?.voiceId ?? '', voices: config?.voices ?? [] };
});
export const configureVoice = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator(z.object({ action: z.enum(['connect', 'select', 'disconnect']), token: z.string().trim().max(500).optional(), voiceId: z.string().max(100).optional() }))
  .handler(async ({ data, context }) => {
    const { data: admin, error } = await context.supabase.rpc('has_role', { _user_id: context.userId, _role: 'admin' });
    if (error || admin !== true) throw new Error('Acesso exclusivo da administração.');
    const { readVoiceConfig, writeVoiceConfig, fetchVoices } = await import('./voice.server');
    if (data.action === 'disconnect') { await writeVoiceConfig(null); return { configured: false, voiceId: '', voices: [] }; }
    const old = await readVoiceConfig();
    const token = data.action === 'connect' ? data.token || old?.token : old?.token;
    if (!token) throw new Error('Informe seu token ElevenLabs.');
    const voices = data.action === 'connect' ? await fetchVoices(token) : old?.voices ?? [];
    const requested = data.voiceId || old?.voiceId;
    const selected = voices.find(v => v.voice_id === requested) ?? (data.action === 'connect' ? voices[0] : undefined);
    if (!selected) throw new Error('Selecione uma voz disponível na sua conta ElevenLabs.');
    const config = { token, voiceId: selected.voice_id, voices };
    await writeVoiceConfig(config);
    return { configured: true, voiceId: config.voiceId, voices };
  });

export const synthesizeNarration = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator(z.object({ projectId: z.uuid() }))
  .handler(async ({ data, context }) => {
    const { assertDesktopAccess } = await import('./desktopAccess');
    await assertDesktopAccess(context.userId);
    const { data: project, error } = await context.supabase.from('customer_projects').select('data').eq('id', data.projectId).eq('user_id', context.userId).eq('kind', 'motion').single();
    if (error || !project) throw new Error('Projeto Motion não encontrado.');
    const parsed = z.object({ config: z.object({ voz: z.literal(true), duracao: z.number().min(1).max(600), voiceId: z.string().optional() }), narracaoTexto: z.string() }).safeParse(project.data);
    if (!parsed.success) throw new Error('Ative a narração e salve o roteiro antes de gerar a fala.');
    const text = validateNarration(parsed.data.narracaoTexto, parsed.data.config.duracao);
    const { readVoiceConfig, elevenResponse } = await import('./voice.server');
    const voice = await readVoiceConfig();
    const voiceId = parsed.data.config.voiceId || voice?.voiceId;
    if (!voice || !voiceId || !voice.voices.some(v => v.voice_id === voiceId)) throw new Error('Configure o token e selecione uma voz ElevenLabs disponível.');
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { data: generationId, error: denied } = await supabaseAdmin.rpc('generation_call', { p_user: context.userId, p_project: data.projectId });
    if (denied) throw new Error(denied.message);
    const { speakFitted } = await import('./voice.server');
    const { audio, model, calls } = await speakFitted(voice, voiceId, text, parsed.data.config.duracao);
    const result = { audio };
    const { error: usageError } = await supabaseAdmin.from('usage_costs').insert({ user_id: context.userId, project_id: data.projectId, generation_id: generationId, kind: 'voz', stage: 'Narração contínua ElevenLabs', model, units: text.length * calls });
    if (usageError) throw new Error('A fala foi gerada, mas não foi possível registrar o consumo. Consulte a administração.');
    return { audio: result.audio, voiceId };
  });
/** Editor narration: voices the script the customer reviewed for one of their own Motion/Overlay projects. */
export const synthesizeEditorNarration = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator(z.object({ projectId: z.uuid(), text: z.string().min(1).max(6000), seconds: z.number().min(1).max(600) }))
  .handler(async ({ data, context }) => {
    const { assertDesktopAccess } = await import('./desktopAccess');
    await assertDesktopAccess(context.userId);
    const { data: project, error } = await context.supabase.from('customer_projects').select('id').eq('id', data.projectId).eq('user_id', context.userId).maybeSingle();
    if (error || !project) throw new Error('Projeto não encontrado.');
    const text = validateNarration(data.text, data.seconds);
    const { readVoiceConfig, speakFitted } = await import('./voice.server');
    const voice = await readVoiceConfig();
    if (!voice?.voiceId || !voice.voices.some(v => v.voice_id === voice.voiceId)) throw new Error('Configure o token e selecione uma voz ElevenLabs em Administração.');
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { data: generationId, error: denied } = await supabaseAdmin.rpc('generation_call', { p_user: context.userId, p_project: data.projectId });
    if (denied) throw new Error(denied.message);
    const { audio, model, calls } = await speakFitted(voice, voice.voiceId, text, data.seconds);
    const { error: usageError } = await supabaseAdmin.from('usage_costs').insert({ user_id: context.userId, project_id: data.projectId, generation_id: generationId, kind: 'voz', stage: 'Narração do editor ElevenLabs', model, units: text.length * calls });
    if (usageError) throw new Error('A fala foi gerada, mas não foi possível registrar o consumo. Consulte a administração.');
    return { audio };
  });
