import { useEffect, useRef, useState } from "react";
import { Loader2, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { prepareSceneHtml } from "@/lib/sceneLayout";
import { generateOverlay, type OverlayProgress } from "@/lib/overlayPipeline";
import type { OverlayProject } from "@/lib/overlays";

/** Double-click on an overlay layer: live preview over the video plus an instruction box to regenerate it. */
export function OverlayEditDialog({ project, overlayId, videoSrc, onClose, onSaved }: {
  project: OverlayProject; overlayId: string | null; videoSrc?: string; onClose: () => void; onSaved: (next: OverlayProject) => void;
}) {
  const index = overlayId ? project.overlays.findIndex((o) => o.id === overlayId) : -1;
  const item = index >= 0 ? project.overlays[index] : undefined;
  const [ajuste, setAjuste] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<OverlayProgress | null>(null);
  const [version, setVersion] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [scale, setScale] = useState(0.3);

  useEffect(() => { setAjuste(""); setProgress(null); }, [overlayId]);
  useEffect(() => {
    const el = box.current; if (!el) return;
    const fit = () => setScale(Math.min(el.clientWidth / project.largura, el.clientHeight / project.altura));
    fit(); const ro = new ResizeObserver(fit); ro.observe(el); return () => ro.disconnect();
  }, [project.largura, project.altura, overlayId]);

  function loop() {
    const v = video.current; if (!v || !item) return;
    if (v.currentTime < item.inicio || v.currentTime >= item.fim) { v.currentTime = item.inicio; setVersion((n) => n + 1); }
  }

  async function regen() {
    if (!item || busy) return;
    setBusy(true); setProgress({ percent: 0, stage: "Preparando regeneração…" });
    try {
      const copy: OverlayProject = { ...project, overlays: [...project.overlays] };
      await generateOverlay(copy, index, ajuste.trim() || undefined, false, setProgress);
      onSaved(copy); setAjuste(""); setVersion((n) => n + 1);
      toast.success("Overlay regenerado. Ele já aparece no editor e na prévia.");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível regenerar o overlay."); }
    finally { setBusy(false); }
  }

  return (
    <Dialog open={!!item} onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <DialogContent className="max-h-[92vh] w-[96vw] max-w-5xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="truncate">{item?.texto || "Overlay"}</DialogTitle>
          <DialogDescription>{item ? `${item.inicio.toFixed(1)}–${item.fim.toFixed(1)}s · prévia em tempo real` : ""}</DialogDescription>
        </DialogHeader>
        {item && <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_300px]">
          <div ref={box} className="grid h-[55vh] min-h-[260px] place-items-center overflow-hidden rounded-lg bg-stage">
            <div style={{ width: project.largura * scale, height: project.altura * scale }} className="relative overflow-hidden bg-background">
              {videoSrc && <video ref={video} src={videoSrc} muted autoPlay playsInline className="absolute inset-0 h-full w-full object-cover"
                onLoadedMetadata={(e) => { e.currentTarget.currentTime = item.inicio; }} onTimeUpdate={loop} />}
              {item.html ? <iframe key={`${item.id}-${version}-${item.html.length}`} title="Prévia do overlay" srcDoc={prepareSceneHtml(item.html, project.largura, project.altura)} sandbox="allow-scripts"
                className="pointer-events-none absolute left-0 top-0" style={{ width: project.largura, height: project.altura, transform: `scale(${scale})`, transformOrigin: "0 0", border: 0, background: "transparent", colorScheme: "normal" }} />
                : <p className="absolute inset-0 grid place-items-center text-sm text-muted-foreground">Este overlay ainda não foi animado.</p>}
            </div>
          </div>
          <div className="flex flex-col gap-3">
            <h3 className="text-sm font-semibold">Editar e regenerar</h3>
            <p className="text-xs text-muted-foreground">{item.tipo} · {item.posicao}. Descreva o que mudar; a IA recria este overlay do jeito pedido, mantendo o tempo dele.</p>
            <textarea value={ajuste} disabled={busy} onChange={(e) => setAjuste(e.target.value)} rows={6} aria-label="Comando para regenerar"
              placeholder="Ex.: deixe o texto maior, use cores mais vivas e entre pela esquerda" className="w-full rounded-md border border-input bg-background p-2 text-sm" />
            <Button onClick={() => void regen()} disabled={busy} className="w-full whitespace-normal">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />}
              {busy && progress ? `Regenerando ${progress.percent}%` : ajuste.trim() ? "Regenerar com este comando" : "Regenerar overlay"}
            </Button>
            {busy && progress && <div className="space-y-1"><p className="text-xs text-muted-foreground">{progress.stage}</p>
              <progress aria-label="Progresso da regeneração" max={100} value={progress.percent} className="h-2 w-full" /></div>}
          </div>
        </div>}
      </DialogContent>
    </Dialog>
  );
}
