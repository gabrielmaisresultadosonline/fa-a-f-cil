import { Loader2 } from "lucide-react";
import type { LoadProgress } from "@/lib/cloudRepository";

const mb = (n: number) => n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(2)} GB` : `${(n / 1024 ** 2).toFixed(0)} MB`;

export function ProjectLoading({ progress, startedAt }: { progress: LoadProgress | null; startedAt: number }) {
  const pct = progress && progress.total > 0 ? Math.min(100, Math.round((progress.loaded / progress.total) * 100)) : null;
  const secs = Math.max(1, (Date.now() - startedAt) / 1000);
  const speed = progress ? progress.loaded / secs : 0;
  const left = pct !== null && speed > 0 && progress ? Math.round((progress.total - progress.loaded) / speed) : null;
  return (
    <div className="mx-auto mt-10 w-full max-w-lg rounded-xl border border-border bg-card p-6" role="status" aria-live="polite">
      <div className="flex items-center gap-3">
        <Loader2 className="h-5 w-5 shrink-0 animate-spin text-primary" />
        <p className="min-w-0 font-medium">{progress?.stage ?? "Abrindo o projeto…"}</p>
      </div>
      <div className="mt-4 h-2 overflow-hidden rounded-full bg-muted">
        <div className={`h-full bg-primary transition-[width] ${pct === null ? "w-1/3 animate-pulse" : ""}`} style={pct === null ? undefined : { width: `${pct}%` }} />
      </div>
      <div className="mt-3 flex flex-wrap justify-between gap-2 text-sm text-muted-foreground">
        <span>{progress && progress.loaded > 0 ? `${mb(progress.loaded)}${progress.total ? ` de ${mb(progress.total)}` : ""}${pct !== null ? ` (${pct}%)` : ""}` : "Aguardando dados…"}</span>
        {progress && progress.files > 0 && <span>Arquivo {Math.min(progress.done + 1, progress.files)} de {progress.files}</span>}
      </div>
      {left !== null && left > 2 && <p className="mt-1 text-xs text-muted-foreground">Cerca de {left < 60 ? `${left}s` : `${Math.ceil(left / 60)} min`} restantes · {mb(speed)}/s</p>}
      <p className="mt-3 text-xs text-muted-foreground">Vídeos grandes (como os do iPhone) levam alguns instantes para abrir. O editor abre sozinho ao terminar.</p>
    </div>
  );
}
