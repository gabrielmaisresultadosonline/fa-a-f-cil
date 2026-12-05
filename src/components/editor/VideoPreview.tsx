import { useEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import { ScenePlayer } from "@/components/motion/ScenePlayer";
import { prepareSceneHtml } from "@/lib/sceneLayout";
import type { EditorProject, EditorTrack } from "@/lib/editor";
import type { Project } from "@/lib/projects";
import type { OverlayProject } from "@/lib/overlays";
import { videoPoint } from '@/lib/videoEdits';
import { effectsCss, sameEffects } from '@/lib/videoEffects';
import { transitionAmount, transitionCss } from '@/lib/videoTransitions';
import { Maximize, Minimize } from "lucide-react";

function camera(kind: string | undefined, dur: number): CSSProperties {
  const transition = `transform ${dur || 0.25}s cubic-bezier(.22,1,.36,1)`;
  if (kind === "punch") return { transform: "scale(1.14)", transition: "transform .25s cubic-bezier(.22,1,.36,1)" };
  if (kind === "zoom-in") return { transform: "scale(1.1)", transition };
  if (kind === "zoom-out") return { transform: "scale(1)", transition };
  if (kind === "pan-esquerda") return { transform: "scale(1.12) translateX(4%)", transition };
  if (kind === "pan-direita") return { transform: "scale(1.12) translateX(-4%)", transition };
  return { transform: "scale(1)", transition };
}

export function VideoPreview({ editor, motion, overlay, time, playing, run, videoRef, videoTrack }: {
  editor: EditorProject; motion: Project | null; overlay: OverlayProject | null;
  time: number; playing: boolean; run: number;
  videoRef: RefObject<HTMLVideoElement | null>; videoTrack: EditorTrack | undefined;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.4);
  const [full, setFull] = useState(false);
  useEffect(() => { const sync = () => setFull(!!box.current && document.fullscreenElement === box.current); document.addEventListener("fullscreenchange", sync); return () => document.removeEventListener("fullscreenchange", sync); }, []);
  const toggleFull = () => { if (document.fullscreenElement) void document.exitFullscreen(); else void box.current?.requestFullscreen?.(); };
  const audio = useRef<{ context: AudioContext; gain: GainNode; grave: BiquadFilterNode; agudo: BiquadFilterNode } | null>(null);
  const original = editor.tracks.find(t => t.originalVideo && !t.oculto);
  const point=videoPoint(editor,time);
  // While a look is pending, preview the unfiltered video with a CSS approximation; once baked, show the saved MP4 as is.
  const lookPending = !sameEffects(editor.efeitosVideo, editor.efeitosAplicados);
  const source = original && overlay?.originalVideo ? overlay.originalVideo : lookPending && overlay?.videoSemEfeitos ? overlay.videoSemEfeitos : overlay?.video;
  const look = !original && lookPending ? effectsCss(editor.efeitosVideo) : undefined;
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (!source) { setUrl(''); return; }
    const next = URL.createObjectURL(source); setUrl(next);
    const element=videoRef.current;
    return () => { if(element?.getAttribute('src')===next){element.pause();element.removeAttribute('src');element.load();}URL.revokeObjectURL(next); };
  }, [source]);
  useEffect(() => {
    const el = box.current; if (!el || editor.modulo !== "overlay") return;
    const resize = () => setScale(Math.min(el.clientWidth / editor.largura, el.clientHeight / editor.altura));
    const observer = new ResizeObserver(resize); observer.observe(el); resize();
    return () => observer.disconnect();
  }, [editor.largura, editor.altura, editor.modulo]);
  useEffect(()=>{
    const video=videoRef.current;if(!video||original)return;
    video.playbackRate=point.speed;video.preservesPitch=true;
    if(Math.abs(video.currentTime-point.source)>0.12)video.currentTime=point.source;
  },[time,run,point.source,point.speed,original,videoRef]);
  useEffect(() => {
    const video = videoRef.current; if (!video || !overlay) return;
    if (!audio.current) {
      const context = new AudioContext();
      const source = context.createMediaElementSource(video);
      const grave = context.createBiquadFilter(); grave.type = "lowshelf"; grave.frequency.value = 180;
      const agudo = context.createBiquadFilter(); agudo.type = "highshelf"; agudo.frequency.value = 3200;
      const gain = context.createGain(); source.connect(grave).connect(agudo).connect(gain).connect(context.destination);
      audio.current = { context, gain, grave, agudo };
    }
    if (playing) void audio.current.context.resume();
    audio.current.gain.gain.value = original ? (original.mudo ? 0 : original.volume) : videoTrack?.mudo ? 0 : (videoTrack?.volume ?? 1)*(point.clip?.volume??1);
    audio.current.grave.gain.value = (videoTrack?.grave ?? 0)+(point.clip?.grave??0);
    audio.current.agudo.gain.value = (videoTrack?.agudo ?? 0)+(point.clip?.agudo??0);
  }, [overlay, videoTrack, videoRef, playing, original,point.clip]);

  if (editor.modulo === "motion" && motion) {
    const scenes = motion.cenas.filter((c) => c.html);
    let elapsed = 0, index = 0;
    for (let i = 0; i < scenes.length; i++) {
      const duration = scenes[i]?.duracao ?? 0;
      if (time < elapsed + duration || i === scenes.length - 1) { index = i; break; }
      elapsed += duration;
    }
    return <div className="h-[42vh] min-h-[260px] sm:h-[50vh]"><ScenePlayer key={run} scenes={scenes} width={editor.largura} height={editor.altura} start={index} startOffset={Math.max(0, time - elapsed)} playing={playing} noLoop /></div>;
  }
  if (!overlay) return <div className="grid h-[42vh] place-items-center rounded-lg border border-border bg-stage text-sm text-muted-foreground">Prévia indisponível</div>;
  const atCursor = original ? undefined : overlay.overlays.find((o) => time >= o.inicio && time < o.fim);
  const current = editor.videoDirty || !atCursor?.html ? undefined : atCursor;
  const tr = !original && point.clip ? transitionAmount(point.clip, time - point.clip.inicio) : null;
  const fx = tr ? transitionCss(tr.id, tr.amount, tr.edge) : null;
  const notice = !atCursor ? "" : editor.videoDirty ? "Overlays aparecem de novo quando a edição do vídeo for aplicada" : !atCursor.html ? "Este overlay ainda está sendo criado" : "";
  return (
    <div ref={box} onDoubleClick={toggleFull} className={`relative grid place-items-center overflow-hidden bg-stage ${full ? "h-screen w-screen bg-black" : "h-[42vh] min-h-[260px] rounded-lg grid-lines sm:h-[50vh]"}`}>
      <div className="relative overflow-hidden bg-background shadow-glow" style={{ width: editor.largura * scale, height: editor.altura * scale }}>
        <div className="absolute inset-0 bg-black"><div className="absolute inset-0" style={fx?.layer}>
        <video ref={videoRef} src={url || undefined} controls={!!original} controlsList="nofullscreen" disablePictureInPicture playsInline preload="auto" className="absolute inset-0 h-full w-full object-cover" style={{ ...camera(current?.camera, current ? current.fim - current.inicio : 0), ...(look ? { filter: look } : {}) }} />
        </div>{!!fx?.white && <div className="pointer-events-none absolute inset-0 bg-white" style={{ opacity: fx.white }} />}</div>
        {current?.html && <iframe key={`${current.id}-${run}`} title="Overlay da prévia" srcDoc={prepareSceneHtml(current.html, editor.largura, editor.altura)} sandbox="allow-scripts" className="pointer-events-none absolute left-0 top-0" style={{ width: editor.largura, height: editor.altura, transform: `scale(${scale})`, transformOrigin: "0 0", border: 0, background: "transparent", colorScheme: "normal" }} />}
      </div>
      {notice && <p role="status" className="pointer-events-none absolute bottom-2 left-1/2 z-10 max-w-[90%] -translate-x-1/2 rounded-md bg-background/80 px-3 py-1 text-center text-xs text-muted-foreground backdrop-blur-sm">{notice}</p>}
      <button type="button" onClick={toggleFull} aria-label={full ? "Sair da tela cheia" : "Tela cheia com overlays"} title={full ? "Sair da tela cheia" : "Tela cheia com overlays"} className="absolute right-2 top-2 z-10 grid size-9 place-items-center rounded-md bg-background/70 text-foreground backdrop-blur-sm hover:bg-background">{full ? <Minimize className="size-4" /> : <Maximize className="size-4" />}</button>
    </div>
  );
}
