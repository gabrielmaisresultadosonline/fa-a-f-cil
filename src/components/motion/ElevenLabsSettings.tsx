import { useEffect, useState } from 'react';
import { AudioLines, ExternalLink, Loader2, Save, Unplug, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { configureVoice, voiceOptions } from '@/lib/voice.functions';

export function ElevenLabsSettings() {
  const [token, setToken] = useState('');
  const [state, setState] = useState<Awaited<ReturnType<typeof voiceOptions>> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const field = 'mt-2 w-full rounded-md border border-input bg-background px-3 py-2 text-sm';
  useEffect(() => { void voiceOptions().then(setState).catch(e => setError(e instanceof Error ? e.message : 'Não foi possível consultar ElevenLabs.')); }, []);
  async function act(action: 'connect' | 'select' | 'disconnect', voiceId?: string) {
    setBusy(true); setError('');
    try {
      const next = await configureVoice({ data: { action, ...(token ? { token } : {}), ...(voiceId ? { voiceId } : {}) } });
      setState(next); setToken(''); toast.success(action === 'disconnect' ? 'ElevenLabs desconectado.' : 'ElevenLabs configurado.');
    } catch (e) { setError(e instanceof Error ? e.message : 'Não foi possível configurar ElevenLabs.'); }
    finally { setBusy(false); }
  }
  return <section className="mt-8 max-w-3xl space-y-4 border-t border-border pt-6">
    <h2 className="flex items-center gap-2 text-xl font-semibold"><AudioLines />Narração ElevenLabs</h2>
    <p className="text-sm text-muted-foreground">{state?.configured ? 'Token protegido configurado. A voz é opcional em cada novo Motion.' : 'Nenhum token configurado.'} Consumo cobrado na sua conta ElevenLabs.</p>
    <div><div className="flex flex-wrap items-center justify-between gap-2"><label htmlFor="elevenlabs-token" className="text-sm">Token ElevenLabs</label><Button asChild variant="outline" size="sm"><a href="https://elevenlabs.io/app/developers/api-keys" target="_blank" rel="noopener noreferrer"><ExternalLink />Buscar token</a></Button></div><input id="elevenlabs-token" type="password" autoComplete="new-password" value={token} onChange={e => setToken(e.target.value)} placeholder="Informe para conectar ou substituir" className={field} /></div>
    <div className="flex flex-wrap gap-2"><Button disabled={busy || (!token && !state?.configured)} onClick={() => void act('connect')}>{busy ? <Loader2 className="animate-spin" /> : state?.configured ? <RefreshCw /> : <Save />}{token ? 'Conectar token' : 'Atualizar vozes'}</Button>{state?.configured && <Button variant="outline" disabled={busy} onClick={() => { if (confirm('Desconectar ElevenLabs? As falas já geradas serão mantidas.')) void act('disconnect'); }}><Unplug />Desconectar</Button>}</div>
    {!!state?.voices.length && <label className="block text-sm">Voz padrão<select aria-label="Voz ElevenLabs padrão" className={field} value={state.voiceId} disabled={busy} onChange={e => void act('select', e.target.value)}>{state.voices.map(v => <option key={v.voice_id} value={v.voice_id}>{v.name}</option>)}</select></label>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
  </section>;
}