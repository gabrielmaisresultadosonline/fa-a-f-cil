import { Switch } from "@/components/ui/switch";
import { AutoContinueControl } from './AutoContinueControl';
import { useAutoContinuePreference } from '@/hooks/use-auto-continue';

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
  </>;
}
