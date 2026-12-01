import { useEffect, useRef, useState } from "react";
import { AudioLines, Download, Loader2, Pause, Play, RotateCcw, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { untreatedSource, type EditorClip } from "@/lib/editor";

type Motor = "economico" | "qualidade";
const LEVELS: Record<number, string> = { 0: "Áudio original, sem redução", 20: "Redução muito leve", 40: "Redução leve", 60: "Redução moderada", 80: "Redução forte", 100: "Redução máxima (experimental)" };
const MODEL_NAMES: Record<string, string> = { RNNoise: "RNNoise", DeepFilterNet3: "DeepFilterNet3", "ffmpeg-ruido": "limpeza simples (motor IA indisponível)", original: "sem redução" };

interface Props {
  clip: EditorClip | undefined;
  busy: boolean;
  loadBlob: (clip: EditorClip) => Promise<Blob>;
  onProcess: (motor: Motor, intensidade: number) => Promise<void>;
  onRestore: () => void;
  onReapply: () => void;
  onBeforePlay: () => void;
}

/** MRO Audio Studio IA: engine choice, calibrated intensity, A/B comparison and instant restore. */
export function AudioStudioPanel({ clip, busy, loadBlob, onProcess, onRestore, onReapply, onBeforePlay }: Props) {
  const [motor, setMotor] = useState<Motor>(clip?.tratamento?.motor ?? "qualidade");
  const [intensidade, setIntensidade] = useState(clip?.tratamento?.intensidade ?? 40);
  const [playing, setPlaying] = useState<"" | "original" | "tratado">("");
  const audio = useRef<HTMLAudioElement | null>(null);
  const urls = useRef<{ original?: string; tratado?: string; key?: string }>({});
  const treated = clip?.tratamento ? clip : undefined;
  const kept = clip?.tratadoGuardado;

  useEffect(() => () => { stop(); revoke(); }, []);
  useEffect(() => { stop(); revoke(); }, [clip?.assetId]);

  function revoke() { for (const u of [urls.current.original, urls.current.tratado]) if (u) URL.revokeObjectURL(u); urls.current = {}; }
  function stop() { audio.current?.pause(); setPlaying(""); }

  async function play(which: "original" | "tratado") {
    if (!clip) return;
    if (playing === which) { stop(); return; }
    onBeforePlay();
    const at = audio.current && playing ? audio.current.currentTime : 0;
    audio.current?.pause();
    let url = urls.current[which];
    if (!url) {
      const blob = which === "tratado" ? (treated?.blob ?? kept?.blob) : await loadBlob(untreatedSource(clip));
      if (!blob) return;
      url = URL.createObjectURL(blob); urls.current[which] = url;
    }
    const el = new Audio(url); el.currentTime = at; el.onended = () => setPlaying("");
    audio.current = el; setPlaying(which); await el.play().catch(() => setPlaying(""));
  }

  function exportFinal() {
    const blob = treated?.blob; if (!blob || !clip) return;
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `${clip.nome.replace(/[^\w\- ]+/g, "").trim() || "audio"}-tratado.wav`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }

  const canCompare = !!clip && (!!treated || !!kept);
  return (
    <div className="space-y-3 rounded-md border border-primary/30 bg-primary/5 p-3">
      <div><p className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-primary"><Sparkles className="h-3.5 w-3.5" />MRO AUDIO STUDIO IA</p>
        <p className="mt-1 text-[11px] text-muted-foreground">Remove o ruído preservando a voz. Roda no seu computador.</p></div>
      <div className="grid grid-cols-2 gap-1.5">
        {(["economico", "qualidade"] as const).map((m) => <button key={m} type="button" disabled={busy} data-on={motor === m} onClick={() => setMotor(m)} className="rounded-md border border-border px-2 py-1.5 text-left text-[11px] data-[on=true]:border-primary data-[on=true]:bg-primary/10 disabled:opacity-50"><b className="block text-xs">{m === "economico" ? "Econômico" : "Qualidade"}</b><span className="text-muted-foreground">{m === "economico" ? "RNNoise · PCs mais simples" : "DeepFilterNet3 · melhor voz"}</span></button>)}
      </div>
      <div className="space-y-2"><div className="flex items-center justify-between text-[11px]"><span>Intensidade</span><span className="font-mono text-primary">{intensidade}%</span></div>
        <Slider min={0} max={100} step={20} value={[intensidade]} disabled={busy} onValueChange={([v]) => setIntensidade(v ?? 0)} />
        <p className="text-[11px] text-muted-foreground">{LEVELS[intensidade]}</p></div>
      <Button size="sm" className="w-full" disabled={!clip || busy} onClick={() => void onProcess(motor, intensidade)}>{busy ? <Loader2 className="animate-spin" /> : <AudioLines />}{busy ? "Processando no seu computador…" : treated ? "Processar de novo a partir do original" : "Ativar redução de ruído"}</Button>
      {busy && <p className="text-[11px] text-muted-foreground">Pode levar alguns segundos por minuto de áudio.</p>}
      {treated?.tratamento && <p className="text-[11px] text-muted-foreground">Ativo: {MODEL_NAMES[treated.tratamento.modelo] ?? treated.tratamento.modelo}, {treated.tratamento.intensidade}%{treated.tratamento.ganho ? `, volume compensado +${treated.tratamento.ganho} dB` : ""}.</p>}
      {canCompare && <div className="space-y-2 border-t border-border pt-3">
        <p className="text-[11px] font-medium">Comparação A/B (mesmo volume)</p>
        <div className="grid grid-cols-2 gap-1.5">
          <Button variant={playing === "original" ? "default" : "outline"} size="sm" onClick={() => void play("original")}>{playing === "original" ? <Pause /> : <Play />}A · Original</Button>
          <Button variant={playing === "tratado" ? "default" : "outline"} size="sm" onClick={() => void play("tratado")}>{playing === "tratado" ? <Pause /> : <Play />}B · Tratado</Button>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {treated ? <Button variant="outline" size="sm" disabled={busy} onClick={() => { stop(); onRestore(); }}><RotateCcw />Restaurar original</Button>
            : <Button variant="outline" size="sm" disabled={busy} onClick={() => { stop(); onReapply(); }}><Sparkles />Usar tratado</Button>}
          <Button variant="outline" size="sm" disabled={!treated} onClick={exportFinal}><Download />Exportar WAV</Button>
        </div>
      </div>}
    </div>
  );
}
