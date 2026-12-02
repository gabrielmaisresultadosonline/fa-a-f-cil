import { Loader2, RotateCcw, SunMedium } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EFFECT_LIMITS, FILTER_LABELS, NEUTRAL_EFFECTS, VIDEO_FILTERS, isNeutral, normalizeEffects, sameEffects, type VideoEffects, type VideoFilter } from "@/lib/videoEffects";

/** Brightness, contrast, saturation and color filter for the whole video; preview is live, applying bakes it locally. */
export function VideoEffectsPanel({ value, applied, disabled, applying, progress, onChange, onApply }: {
  value?: VideoEffects | undefined; applied?: VideoEffects | undefined; disabled: boolean; applying: boolean; progress: number | null;
  onChange: (next: VideoEffects) => void; onApply: () => void;
}) {
  const v = normalizeEffects(value);
  const pending = !sameEffects(v, applied);
  const slider = (key: "brilho" | "contraste" | "saturacao", label: string, show: (n: number) => string) => (
    <label className="grid gap-1 text-xs">
      <span className="flex justify-between"><span>{label}</span><span className="font-mono text-muted-foreground">{show(v[key])}</span></span>
      <input type="range" aria-label={label} min={EFFECT_LIMITS[key][0]} max={EFFECT_LIMITS[key][1]} step={0.01} value={v[key]} disabled={disabled}
        onChange={(e) => onChange({ ...v, [key]: Number(e.target.value) })} className="w-full accent-primary" />
    </label>
  );
  return (
    <section aria-label="Efeitos do vídeo" className="space-y-3 rounded-lg border border-border bg-card p-3">
      <h2 className="flex items-center gap-2 text-sm font-semibold"><SunMedium className="h-4 w-4 text-primary" />Efeitos do vídeo</h2>
      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-1">
        {slider("brilho", "Brilho", (n) => `${n > 0 ? "+" : ""}${Math.round(n * 100)}`)}
        {slider("contraste", "Contraste", (n) => `${Math.round(n * 100)}%`)}
        {slider("saturacao", "Saturação", (n) => `${Math.round(n * 100)}%`)}
      </div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Filtro de cor">
        {VIDEO_FILTERS.map((f: VideoFilter) => (
          <Button key={f} type="button" size="sm" variant={v.filtro === f ? "default" : "outline"} aria-pressed={v.filtro === f} disabled={disabled} onClick={() => onChange({ ...v, filtro: f })}>{FILTER_LABELS[f]}</Button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" disabled={disabled || !pending} onClick={onApply}>{applying ? <Loader2 className="animate-spin" /> : <SunMedium />}{applying ? `Aplicando · ${Math.round(progress ?? 0)}%` : "Aplicar no vídeo"}</Button>
        <Button type="button" size="sm" variant="ghost" disabled={disabled || isNeutral(v)} onClick={() => onChange(NEUTRAL_EFFECTS)}><RotateCcw />Sem efeitos</Button>
        <span className="text-xs text-muted-foreground">{pending ? "Prévia ao vivo. Aplique para usar na renderização." : isNeutral(v) ? "Vídeo sem efeitos." : "Efeitos aplicados ao vídeo."}</span>
      </div>
    </section>
  );
}
