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
/** Voices a script with ElevenLabs and re-voices once at a calmer/faster speed so the speech fills `target` seconds. */
export async function speakFitted(voice: VoiceConfig, voiceId: string, text: string, target: number) {
  const model = 'eleven_multilingual_v2';
  const speak = async (speed: number) => {
    const response = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}/with-timestamps?output_format=mp3_44100_128`, {
      method: 'POST', headers: { 'xi-api-key': voice.token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, model_id: model, voice_settings: { stability: 0.5, similarity_boost: 0.75, style: 0.3, use_speaker_boost: true, speed } }),
      signal: AbortSignal.timeout(180000),
    });
    await elevenResponse(response);
    const body = await response.json() as { audio_base64?: string; alignment?: { character_end_times_seconds?: number[] } };
    if (!body.audio_base64) throw new Error('A ElevenLabs não devolveu o áudio da fala.');
    const ends = body.alignment?.character_end_times_seconds ?? [];
    return { audio: body.audio_base64, seconds: ends.length ? (ends[ends.length - 1] ?? 0) : 0 };
  };
  let result = await speak(1), calls = 1;
  const speed = result.seconds > 0 ? Math.min(1.15, Math.max(0.75, result.seconds / (target * 0.95))) : 1;
  if (Math.abs(speed - 1) > 0.05) { result = await speak(Number(speed.toFixed(2))); calls = 2; }
  return { audio: result.audio, model, calls };
}
