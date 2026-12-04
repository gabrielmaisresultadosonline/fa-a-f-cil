import { Scissors, Square } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { CutProgress } from '@/lib/autoCuts';
export function AutoCutStatus({ progress, onStop, embedded = false }: { progress: CutProgress; onStop?: () => void; embedded?: boolean }) {
  return <section className={`min-w-0 space-y-3 ${embedded ? '' : 'border-y border-border py-4'}`} aria-live="polite">
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="flex items-center gap-2 font-semibold text-primary"><Scissors className="h-4 w-4" />Cortes inteligentes</h2>{onStop && <Button variant="outline" size="sm" onClick={onStop}><Square />Interromper</Button>}</div>
    <p role="status" className="text-sm text-muted-foreground">{progress.fase} · {progress.progresso}%</p>
    <progress aria-label="Progresso dos cortes" value={progress.progresso} max={100} className="h-2 w-full accent-primary" />
    {progress.ranges.some(r => r.motivo.startsWith('Ideia completa reposicionada')) && <p className="text-xs text-muted-foreground">A lista abaixo está na ordem final escolhida pela IA; os horários continuam indicando onde cada fala estava no original.</p>}
    {progress.ranges.length > 0 && <div className="flex h-10 w-full gap-px overflow-hidden bg-muted" aria-label="Trechos da montagem">{progress.ranges.map((r, i) => <div key={`${r.inicio}-${i}`} title={`${r.inicio.toFixed(3)}–${r.fim.toFixed(3)}s · ${r.texto}`} className={`min-w-px border-r border-border ${i < progress.concluidos ? 'bg-primary/60' : 'bg-secondary'}`} style={{ flexGrow: r.fim - r.inicio }} />)}</div>}
    <ol className="max-h-60 space-y-2 overflow-y-auto">{progress.ranges.map((r, i) => <li key={`${r.inicio}-${i}`} className={`border-l-2 px-3 py-2 ${i < progress.concluidos ? 'border-primary bg-primary/10' : 'border-border bg-muted/40'}`}><span className="font-mono text-xs text-primary">{r.inicio.toFixed(3)} → {r.fim.toFixed(3)}s {i < progress.concluidos ? '· corte pronto' : ''}</span><p className="break-words text-sm">{r.texto}</p><p className="text-xs text-muted-foreground">{r.motivo}</p></li>)}</ol>
  </section>;
}
