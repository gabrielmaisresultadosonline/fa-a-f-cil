import { Switch } from '@/components/ui/switch';

export function AutoContinueControl({ enabled, change, pending }: {
  enabled: boolean; change: (enabled: boolean) => void; pending?: { attempt: number; delay: number } | null;
}) {
  return <div className="min-w-0 space-y-1">
    <label className="flex items-center justify-between gap-3 text-sm">
      <span>Continuar automaticamente após erro</span>
      <Switch aria-label="Continuar automaticamente após erro" checked={enabled} onCheckedChange={change} />
    </label>
    {pending && <p role="status" className="text-xs text-muted-foreground">Tentativa automática {pending.attempt} em {pending.delay / 1000}s.</p>}
  </div>;
}