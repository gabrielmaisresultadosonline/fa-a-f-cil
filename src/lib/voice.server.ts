import { supabaseAdmin } from '@/integrations/supabase/client.server';
import { decryptToken, encryptToken } from './saas.server';

export interface StudioVoice { voice_id: string; name: string }
export interface VoiceConfig { token: string; voiceId: string; voices: StudioVoice[] }
export async function readVoiceConfig(): Promise<VoiceConfig | null> {
  const { data, error } = await supabaseAdmin.from('private_settings').select('eleven_encrypted').eq('id', true).single();
  if (error) throw new Error('Configurações ElevenLabs indisponíveis. Atualize o aplicativo.');
  return data?.eleven_encrypted ? JSON.parse(await decryptToken(data.eleven_encrypted)) as VoiceConfig : null;
}
export async function writeVoiceConfig(config: VoiceConfig | null) {
  const { error } = await supabaseAdmin.from('private_settings').update({ eleven_encrypted: config ? await encryptToken(JSON.stringify(config)) : null }).eq('id', true);
  if (error) throw new Error('Não foi possível salvar as configurações ElevenLabs.');
}
export async function elevenResponse(response: Response) {
  if (response.ok) return;
  // Never log credentials or provider request headers.
  const body = await response.text();
  console.error('ElevenLabs recusou a operação', response.status, body.slice(0, 1000));
  if (response.status === 401) throw new Error('Token ElevenLabs inválido. Confira em Configurações.');
  if (response.status === 403) throw new Error('O token ElevenLabs não tem permissão para esta operação.');
  if (response.status === 429 || response.status === 402) throw new Error('ElevenLabs sem saldo ou no limite de uso. Confira sua conta.');
  throw new Error(`ElevenLabs recusou a operação (${response.status}). Confira as permissões e o saldo da conta.`);
}
export async function fetchVoices(token: string): Promise<StudioVoice[]> {
  const response = await fetch('https://api.elevenlabs.io/v1/voices', { headers: { 'xi-api-key': token }, signal: AbortSignal.timeout(15000) });
  await elevenResponse(response);
  const data = await response.json() as { voices?: StudioVoice[] };
  return (data.voices ?? []).slice(0, 200).filter(v => /^[a-zA-Z0-9_-]{1,100}$/.test(v.voice_id)).map(v => ({ voice_id: v.voice_id, name: v.name }));
}