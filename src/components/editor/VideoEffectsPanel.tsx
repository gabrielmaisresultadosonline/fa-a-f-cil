import { Loader2, Minus, Plus, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EFFECT_LIMITS, FILTER_LABELS, NEUTRAL_EFFECTS, VIDEO_FILTERS, isNeutral, normalizeEffects, type VideoEffects, type VideoFilter } from "@/lib/videoEffects";

/** Brightness, contrast, saturation, exposure and color filter; live preview only, baked automatically at render time. */
export function VideoEffectsPanel({ value, disabled, applying, progress, onChange }: {
  value?: VideoEffects | undefined; applied?: VideoEffects | undefined; disabled: boolean; applying: boolean; progress: number | null;
  onChange: (next: VideoEffects) => void;
}) {
  const v = normalizeEffects(value);
  const slider = (key: "brilho" | "contraste" | "saturacao", label: string, show: (n: number) => string) => (
    <label className="grid gap-1 text-xs">
      <span className="flex justify-between"><span>{label}</span><span className="font-mono text-muted-foreground">{show(v[key])}</span></span>
      <input type="range" aria-label={label} min={EFFECT_LIMITS[key][0]} max={EFFECT_LIMITS[key][1]} step={0.01} value={v[key]} disabled={disabled}
        onChange={(e) => onChange({ ...v, [key]: Number(e.target.value) })} className="w-full accent-primary" />
    </label>
  );
  return (
    <div aria-label="Efeitos do vídeo" className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
        {slider("brilho", "Brilho", (n) => `${n > 0 ? "+" : ""}${Math.round(n * 100)}`)}
        {slider("contraste", "Contraste", (n) => `${Math.round(n * 100)}%`)}
        {slider("saturacao", "Saturação", (n) => `${Math.round(n * 100)}%`)}
        <div className="grid gap-1 text-xs">
          <span className="flex justify-between"><span>Exposição</span><span className="font-mono text-muted-foreground">{v.exposicao > 0 ? "+" : ""}{v.exposicao.toFixed(2)} EV</span></span>
          <input type="range" aria-label="Exposição" min={EFFECT_LIMITS.exposicao[0]} max={EFFECT_LIMITS.exposicao[1]} step={0.05} value={v.exposicao} disabled={disabled} onChange={(e) => onChange({ ...v, exposicao: Number(e.target.value) })} className="w-full accent-primary" />
          <div className="grid grid-cols-2 gap-2">
            <Button type="button" size="sm" variant="outline" aria-label="Diminuir exposição" disabled={disabled || v.exposicao <= EFFECT_LIMITS.exposicao[0]} onClick={() => onChange({ ...v, exposicao: Math.max(EFFECT_LIMITS.exposicao[0], Number((v.exposicao - 0.1).toFixed(2))) })}><Minus />Menos</Button>
            <Button type="button" size="sm" variant="outline" aria-label="Aumentar exposição" disabled={disabled || v.exposicao >= EFFECT_LIMITS.exposicao[1]} onClick={() => onChange({ ...v, exposicao: Math.min(EFFECT_LIMITS.exposicao[1], Number((v.exposicao + 0.1).toFixed(2))) })}><Plus />Mais</Button>
          </div>
        </div>
      </div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Filtro de cor">
        {VIDEO_FILTERS.map((f: VideoFilter) => (
          <Button key={f} type="button" size="sm" variant={v.filtro === f ? "default" : "outline"} aria-pressed={v.filtro === f} disabled={disabled} onClick={() => onChange({ ...v, filtro: f })}>{FILTER_LABELS[f]}</Button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" variant="ghost" disabled={disabled || isNeutral(v)} onClick={() => onChange(NEUTRAL_EFFECTS)}><RotateCcw />Sem efeitos</Button>
        <span className="text-xs text-muted-foreground">{applying ? <span className="inline-flex items-center gap-1"><Loader2 className="h-3 w-3 animate-spin" />Aplicando no vídeo · {Math.round(progress ?? 0)}%</span> : isNeutral(v) ? "Vídeo sem efeitos." : "Prévia ao vivo. Os efeitos entram no vídeo automaticamente ao renderizar."}</span>
      </div>
    </div>
  );
}
