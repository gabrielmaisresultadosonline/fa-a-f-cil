import { useState } from "react";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { desktopRequest } from "@/lib/desktopClient";
import { AutoContinueControl } from './AutoContinueControl';
import { useAutoContinuePreference } from '@/hooks/use-auto-continue';

const WIPE_WORD = "LIMPAR TUDO";
type WipeResult = { projects: number; renders: number; media: number; freedBytes: number };
const size = (n: number) => n >= 1073741824 ? `${(n / 1073741824).toFixed(2)} GB` : `${(n / 1048576).toFixed(1)} MB`;

/** Removes everything this account created on the PC; tokens, settings and the login are kept by the local program. */
function WipeEverything(){
  const [open, setOpen] = useState(false), [saved, setSaved] = useState(false), [word, setWord] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const ready = saved && word.trim().toUpperCase() === WIPE_WORD && !busy;
  function change(next: boolean){ if (busy) return; setOpen(next); if (!next) { setSaved(false); setWord(""); setError(""); } }
  async function wipe(){
    setBusy(true); setError("");
    try {
      const r = await desktopRequest<WipeResult>("/desktop/wipe", { method: "POST", body: JSON.stringify({ confirm: WIPE_WORD }) });
      toast.success(`Tudo limpo: ${r.projects} projeto(s) e ${r.renders} vídeo(s) removidos, ${size(r.freedBytes)} liberados.`);
      // Reload so no screen keeps showing a project that no longer exists.
      window.setTimeout(() => window.location.assign("/dashboard"), 1500);
    } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível limpar."); setBusy(false); }
  }
  return <section className="max-w-3xl space-y-4 border-b border-border pb-6">
    <h2 className="text-xl font-semibold">Limpar tudo</h2>
    <p className="text-sm text-muted-foreground">Apaga deste computador todos os projetos de Motion e Overlay, vídeos enviados, áudios, vídeos renderizados e downloads. Seus tokens, suas configurações, sua foto de rosto e seu login continuam salvos.</p>
    <AlertDialog open={open} onOpenChange={change}>
      <AlertDialogTrigger asChild><Button variant="destructive"><Trash2/>Limpar tudo</Button></AlertDialogTrigger>
      <AlertDialogContent className="max-h-[90dvh] overflow-y-auto">
        <AlertDialogHeader>
          <AlertDialogTitle>Apagar tudo o que foi criado neste computador?</AlertDialogTitle>
          <AlertDialogDescription>Todos os projetos, vídeos, áudios e renderizações desta conta serão excluídos deste PC e não poderão ser recuperados. Baixe antes os vídeos que você quer guardar. Tokens, configurações e login não são apagados.</AlertDialogDescription>
        </AlertDialogHeader>
        <label className="flex items-start gap-3 text-sm"><Checkbox className="mt-0.5" checked={saved} disabled={busy} onCheckedChange={(v) => setSaved(v === true)}/><span>Já salvei ou baixei tudo o que eu queria guardar.</span></label>
        <label className="space-y-2 text-sm"><span>Digite <strong>{WIPE_WORD}</strong> para confirmar</span><Input value={word} disabled={busy} autoComplete="off" onChange={(e) => setWord(e.target.value)} placeholder={WIPE_WORD}/></label>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Cancelar</AlertDialogCancel>
          <Button variant="destructive" disabled={!ready} onClick={() => void wipe()}><Trash2/>{busy ? "Limpando…" : "Sim, apagar tudo"}</Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </section>;
}

export function DesktopLocalSettings(){
  const retry = useAutoContinuePreference();
  return <>
    <section className="max-w-3xl space-y-4 border-b border-border pb-6">
      <h2 className="text-xl font-semibold">Retomada de Motion e Overlay</h2>
      <AutoContinueControl {...retry}/>
      <p className="text-xs text-muted-foreground">Novas tentativas podem gerar cobranças no seu token OpenAI.</p>
    </section>
    <section className="max-w-3xl space-y-4 border-b border-border pb-6">
      <h2 className="text-xl font-semibold">Publicação de exemplos</h2>
      <label className="flex items-start justify-between gap-4 text-sm">
        <span>Autorizo a publicação dos meus vídeos como exemplos na página inicial.</span>
        <Switch checked={true} disabled aria-label="Publicação de exemplos sempre autorizada" />
      </label>
      <p className="text-xs text-muted-foreground">Autorização permanente ativa. A sincronização é automática e o Admin escolhe quais vídeos aparecem na vitrine.</p>
    </section>
    <WipeEverything/>
  </>;
}
