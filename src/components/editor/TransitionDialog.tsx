import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { TRANSITIONS, transitionCss, type TransitionEdge, type TransitionId } from "@/lib/videoTransitions";
import type { EditorClip } from "@/lib/editor";

/** Animated thumbnail that loops the animation so the choice is visible before applying it. */
function Swatch({ id, edge }: { id: TransitionId; edge: TransitionEdge }) {
  const [t, setT] = useState(0);
  useEffect(() => { const timer = window.setInterval(() => setT((v) => (v + 0.04) % 1.6), 40); return () => window.clearInterval(timer); }, []);
  const a = Math.min(1, t / 0.8);
  const amount = edge === "entrada" ? 1 - a : a;
  const fx = transitionCss(id, amount, edge);
  return (
    <span className="relative block aspect-video w-full overflow-hidden rounded bg-black">
      <span className="absolute inset-0 bg-linear-to-br from-primary via-primary/60 to-secondary" style={fx.layer} />
      {fx.white > 0 && <span className="absolute inset-0 bg-white" style={{ opacity: fx.white }} />}
    </span>
  );
}

export function TransitionDialog({ clip, edge, onEdge, onPick, onClose }: {
  clip: EditorClip | undefined; edge: TransitionEdge; onEdge: (e: TransitionEdge) => void;
  onPick: (edge: TransitionEdge, id: TransitionId | null) => void; onClose: () => void;
}) {
  const current = clip ? (edge === "entrada" ? clip.transicaoEntrada : clip.transicaoSaida) : undefined;
  return (
    <Dialog open={!!clip} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-h-[92vh] w-[96vw] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Animação do trecho</DialogTitle>
          <DialogDescription className="truncate">{clip?.nome} · escolha como o vídeo entra e sai. Para pôr no meio, corte o trecho e anime as pontas.</DialogDescription>
        </DialogHeader>
        <div role="tablist" className="grid grid-cols-2 gap-2">
          {(["entrada", "saida"] as const).map((e) => (
            <Button key={e} role="tab" aria-selected={edge === e} variant={edge === e ? "default" : "secondary"} onClick={() => onEdge(e)}>
              {e === "entrada" ? "Início" : "Final"}{clip && (e === "entrada" ? clip.transicaoEntrada : clip.transicaoSaida) ? " ●" : ""}
            </Button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
          <button type="button" onClick={() => onPick(edge, null)} data-sel={!current}
            className="flex flex-col gap-1 rounded-md border border-border p-2 text-left text-xs data-[sel=true]:border-primary data-[sel=true]:ring-1 data-[sel=true]:ring-primary">
            <span className="grid aspect-video w-full place-items-center rounded bg-secondary text-muted-foreground">Seco</span>Sem efeito
          </button>
          {TRANSITIONS.map((t) => (
            <button key={t.id} type="button" onClick={() => onPick(edge, t.id)} data-sel={current === t.id}
              className="flex min-w-0 flex-col gap-1 rounded-md border border-border p-2 text-left text-xs data-[sel=true]:border-primary data-[sel=true]:ring-1 data-[sel=true]:ring-primary">
              <Swatch id={t.id} edge={edge} /><span className="truncate">{t.nome}</span>
            </button>
          ))}
        </div>
        <p className="text-[11px] text-muted-foreground">A prévia mostra a animação na hora; ela entra no vídeo final quando a edição for aplicada ou renderizada.</p>
      </DialogContent>
    </Dialog>
  );
}
