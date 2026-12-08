import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Pause, Play, RotateCcw, Volume2, VolumeX } from "lucide-react";
import { AdaptiveVideo } from "@/components/motion/AdaptiveVideo";
import { Button } from "@/components/ui/button";
import { getTutorials } from "@/lib/tutorials.functions";
import { streamReady } from "@/lib/tutorials";

/** Presentation video the admin publishes; renders nothing until one is published. */
export function IntroVideo() {
  const { data } = useQuery({ queryKey: ["public-tutorials"], queryFn: () => getTutorials(), staleTime: 30000 });
  const video = useRef<HTMLVideoElement>(null);
  const [watching, setWatching] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(true);
  const [error, setError] = useState("");
  const intro = data?.catalog.intro;
  if (!intro?.published) return null;
  const play = () => {
    const element = video.current;
    if (!element) return;
    setError("");
    void element.play().catch(() => setError("Não foi possível reproduzir. Tente novamente."));
  };
  const restart = () => {
    const element = video.current;
    if (!element) return;
    element.currentTime = 0;
    play();
  };
  const watch = () => {
    if (!video.current) return;
    video.current.muted = false;
    setMuted(false);
    setWatching(true);
    restart();
  };
  return <div className="public-intro min-w-0" aria-label={`Vídeo de apresentação: ${intro.title}`}>
    <div className="relative aspect-video overflow-hidden bg-background">
      <AdaptiveVideo file={intro.file} cover={intro.cover || undefined} adaptive={streamReady(data?.catalog, intro.file)} autoPlay videoRef={video} showQuality={watching} className={`aspect-video w-full object-contain transition-opacity motion-reduce:transition-none ${watching ? "opacity-100" : "opacity-10"}`} videoProps={{ controls: false, muted, loop: !watching, onPlay: () => setPlaying(true), onPause: () => setPlaying(false), onEnded: () => setPlaying(false) }} />
      {!watching && <div className="absolute inset-0 grid place-items-center"><Button variant="ghost" onClick={watch} aria-label="Assistir apresentação" className="group h-auto flex-col gap-3 px-8 py-5"><span className="grid size-20 place-items-center rounded-full bg-primary text-primary-foreground motion-safe:group-hover:scale-105"><Play className="size-8" /></span><span className="text-base font-semibold">Assista</span></Button></div>}
    </div>
    {watching && <div className="flex items-center justify-center gap-3 py-3" role="group" aria-label="Controles da apresentação">
      <Button variant="outline" size="icon" title={playing ? "Pausar" : "Reproduzir"} aria-label={playing ? "Pausar apresentação" : "Reproduzir apresentação"} onClick={() => { if (playing) video.current?.pause(); else play(); }}>{playing ? <Pause /> : <Play />}</Button>
      <Button variant="outline" size="icon" title={muted ? "Ativar som" : "Silenciar"} aria-label={muted ? "Ativar som" : "Silenciar"} onClick={() => { const element = video.current; if (!element) return; element.muted = !element.muted; setMuted(element.muted); }}>{muted ? <VolumeX /> : <Volume2 />}</Button>
      <Button variant="outline" size="icon" title="Reiniciar" aria-label="Reiniciar apresentação" onClick={restart}><RotateCcw /></Button>
    </div>}
    {error && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
  </div>;
}
