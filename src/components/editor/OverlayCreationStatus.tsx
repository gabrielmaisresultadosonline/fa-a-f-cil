import { AudioLines, Check, Loader2, Sparkles, Square } from "lucide-react";
import type { OverlayProject } from "@/lib/overlays";
import { Button } from "@/components/ui/button";

/** Live production feedback shared by preview and editor; percentages come from saved milestones, not a timer. */
export function OverlayCreationStatus({ project, progress = null, finalizing = false, onStop }: {
  project: OverlayProject;
  progress?: number | null;
  finalizing?: boolean;
  onStop?: () => void;
}) {
  const ready = project.overlays.filter(item => !!item.html).length;
  const total = project.overlays.length;
  const last = project.log.at(-1);
  const percent = finalizing ? Math.round(progress ?? 0) : total ? 25 + Math.round(ready / total * 75) : project.transcricao ? 15 : 5;
  return <div role="status" aria-live="polite" aria-label="Criação de overlays em andamento" className="space-y-4 rounded-lg border border-primary/35 bg-secondary/35 p-3">
    <div className="flex items-center gap-3">
      <div className="relative grid h-11 w-11 shrink-0 place-items-center rounded-lg border border-primary/35 bg-background">
        <AudioLines className="h-5 w-5 text-primary" />
        <span className="absolute -right-1 -top-1 rounded-full bg-primary p-0.5 text-primary-foreground"><Sparkles className="h-3 w-3 animate-pulse" /></span>
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold">Criando seu vídeo em camadas</p>
        <p className="mt-0.5 break-words text-[11px] leading-relaxed text-muted-foreground">{finalizing ? `Aplicando edição local · ${percent}%` : last?.msg ?? "Preparando a criação…"}</p>
      </div>
      <span className="font-mono text-xs tabular-nums text-primary">{percent}%</span>
    </div>
    <div className="flex h-10 items-end gap-1 rounded-md bg-background/60 px-3 py-2" aria-hidden="true">
      {Array.from({ length: 18 }, (_, index) => <span key={index} className="animate-eq h-full flex-1 rounded-sm bg-primary/75" style={{ height: `${25 + (index * 37) % 75}%`, animationDelay: `${index * 55}ms`, animationDuration: `${620 + (index % 5) * 110}ms` }} />)}
    </div>
    <progress aria-label="Progresso da criação de overlays" max={100} value={percent} className="render-progress h-2 w-full" />
    <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
      <span className="flex items-center gap-1.5"><Loader2 className="h-3 w-3 animate-spin text-primary" />{total ? `${ready}/${total} overlays prontos` : "Ouvindo e planejando"}</span>
      {ready > 0 && <span className="flex items-center gap-1 text-success"><Check className="h-3 w-3" />Salvos automaticamente</span>}
    </div>
    {project.log.length > 0 && <ol className="max-h-28 space-y-1.5 overflow-auto border-t border-border pt-2 font-mono text-[10px]">
      {project.log.slice(-4).reverse().map((entry, index) => <li key={`${entry.t}-${index}`} className={index === 0 ? "flex gap-2 text-foreground" : "flex gap-2 text-muted-foreground"}><span className="shrink-0 text-primary">{new Date(entry.t).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</span><span className="break-words">{entry.msg}</span></li>)}
    </ol>}
    <p className="text-[11px] leading-relaxed text-muted-foreground">Você pode trocar de tela. Cada overlay aparece na prévia e na camada do editor assim que é salvo.</p>
    {onStop && <Button type="button" variant="outline" size="sm" className="w-full" onClick={onStop}><Square />Interromper criação</Button>}
  </div>;
}
