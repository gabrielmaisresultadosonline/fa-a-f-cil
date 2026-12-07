import { getStudioSettings } from "@/lib/settings";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, AudioLines, Film, Layers3, Unlink, Loader2, Mic2, MousePointer2, Pause, Play, Scissors, Split, Square, SunMedium, Trash2, Upload, Volume2, Youtube, Wand2, Combine, Undo2, MessageSquareText, Copy } from "lucide-react";
import { NARRATION_TRACK, voiceNarration, writeNarrationScript } from "@/lib/editorNarration";
import { toast } from "sonner";
import { ProjectLoading } from "@/components/motion/ProjectLoading";
import type { LoadProgress } from "@/lib/cloudRepository";
import { AppShell } from "@/components/motion/AppShell";
import { RenderStatus } from "@/components/motion/RenderStatus";
import { Timeline } from "@/components/editor/Timeline";
import { VideoPreview } from "@/components/editor/VideoPreview";
import { MusicTrimmer } from "@/components/editor/MusicTrimmer";
import { AudioStudioPanel } from "@/components/editor/AudioStudioPanel";
import { AutoCutStatus } from '@/components/editor/AutoCutStatus';
import { runOverlayPipeline } from '@/lib/overlayPipeline';
import { preferredOverlay, startOverlayProduction, stopOverlayProduction, watchOverlay } from '@/lib/overlayProduction';
import { peaksFromBuffer } from "@/lib/waveform";
import { Button } from "@/components/ui/button";
import { addClip, findClip, getOrCreateEditor, saveEditor, setClipWindow, splitClip, updateClip, updateTrack, vocalsRemovedFor, replaceClipAudio, restoreClipOriginal, reapplyTreatment, untreatedSource, attachClipMedia, clipUrl, type EditorClip, type EditorModule, type EditorProject } from "@/lib/editor";
import { deleteSelectedClips, duplicateSelectedClips } from "@/lib/editorSelection";
import { EditorAudioEngine } from "@/lib/editorAudio";
import { audioDuration, separateVocals, downloadYoutubeAudio, denoiseVoice, importMedia } from "@/lib/media";
import { useAccount } from "@/components/motion/AccountProvider";
import { getProject, type Project } from "@/lib/projects";
import { getOverlay, saveOverlay, type OverlayProject } from "@/lib/overlays";
import { compactVideo, speedVideo, splitVideo, videoClips, videoParts, videoPoint } from '@/lib/videoEdits';
import { finalizeVideo } from '@/lib/finalizeVideo';
import { discardPendingVideoEdits } from '@/lib/pendingVideoEdits';
import { createOverlaysFromEditor } from '@/lib/createOverlaysFromEditor';
import { allOverlaysFinished } from '@/lib/overlayMerge';
import { pipelineLog } from '@/lib/pipelineLog';
import { VideoEffectsPanel } from '@/components/editor/VideoEffectsPanel';
import { EditorToolPanel } from '@/components/editor/EditorToolPanel';
import { TransitionDialog } from '@/components/editor/TransitionDialog';
import { setClipTransition, TRANSITIONS, type TransitionEdge } from '@/lib/videoTransitions';
import { OverlayEditDialog } from '@/components/editor/OverlayEditDialog';
import { OverlayCreationStatus } from '@/components/editor/OverlayCreationStatus';
import { sameEffects } from '@/lib/videoEffects';
import { enfileirar } from "@/lib/queue";
import { servidorUrl } from "@/lib/serverRender";
import { renderFetch } from "@/lib/renderAuth";

export const Route = createFileRoute("/_authenticated/editor/$modulo/$id")({
  head: () => ({ meta: [
    { title: "Editor de vídeo por camadas — MotionMRO" },
    { name: "description", content: "Corte, mova e mixe vídeo, músicas, gravações e efeitos antes de renderizar o MP4." },
    { property: "og:title", content: "Editor de vídeo por camadas — MotionMRO" },
    { property: "og:description", content: "Corte, mova e mixe vídeo, músicas, gravações e efeitos antes de renderizar o MP4." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: VideoEditor,
});

const field = "w-full rounded-md border border-input bg-background px-3 py-2 text-sm outline-none focus:border-primary";

function AudioControls({ volume, grave, agudo, onChange }: { volume: number; grave: number; agudo: number; onChange: (patch: { volume?: number; grave?: number; agudo?: number }) => void }) {
  return <div className="space-y-4">
    <label className="block text-xs"><span className="flex justify-between text-muted-foreground"><span>Volume</span><b className="font-mono text-foreground">{Math.round(volume * 100)}%</b></span><input aria-label="Volume" type="range" min={0} max={2} step={0.01} value={volume} onChange={(e) => onChange({ volume: Number(e.target.value) })} className="mt-2 w-full accent-primary" /></label>
    <label className="block text-xs"><span className="flex justify-between text-muted-foreground"><span>Graves</span><b className="font-mono text-foreground">{grave > 0 ? "+" : ""}{grave.toFixed(1)} dB</b></span><input aria-label="Graves" type="range" min={-12} max={12} step={0.5} value={grave} onChange={(e) => onChange({ grave: Number(e.target.value) })} className="mt-2 w-full accent-primary" /></label>
    <label className="block text-xs"><span className="flex justify-between text-muted-foreground"><span>Agudos</span><b className="font-mono text-foreground">{agudo > 0 ? "+" : ""}{agudo.toFixed(1)} dB</b></span><input aria-label="Agudos" type="range" min={-12} max={12} step={0.5} value={agudo} onChange={(e) => onChange({ agudo: Number(e.target.value) })} className="mt-2 w-full accent-primary" /></label>
  </div>;
}

function VideoEditor() {
  const {info}=useAccount();
  const [openTool,setOpenTool]=useState("camadas"),[youtubeLink,setYoutubeLink]=useState(""),[youtubeConsent,setYoutubeConsent]=useState(false);
  const { modulo: rawModule, id } = Route.useParams();
  const modulo = (rawModule === "overlay" ? "overlay" : "motion") as EditorModule;
  const [editor, setEditor] = useState<EditorProject | null>(null);
  const [motion, setMotion] = useState<Project | null>(null);
  const [overlay, setOverlay] = useState<OverlayProject | null>(null);
  const overlayRef = useRef<OverlayProject | null>(null); overlayRef.current = overlay;
  const [error, setError] = useState("");
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [run, setRun] = useState(0);
  const [tool, setTool] = useState<"select" | "cut">("select");
  const [selectedClip, setSelectedClip] = useState<string>();
  const [selectedClips,setSelectedClips]=useState<string[]>([]);
  const [selectedTrack, setSelectedTrack] = useState<string>();
  const [px, setPx] = useState(18);
  const [busy, setBusy] = useState("");
  const [progress, setProgress] = useState<number | null>(null);
  const [splitStage, setSplitStage] = useState("");
  const [peaks, setPeaks] = useState<Record<string, Float32Array>>({});
  const peaksLoading = useRef(new Set<string>());
  const keysRef = useRef<{ toggle: () => void; remove: () => void; undo: () => void; duplicate: () => void }>({ toggle: () => {}, remove: () => {}, undo: () => {}, duplicate: () => {} });
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [sending, setSending] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<EditorAudioEngine | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordStartedRef = useRef(0);
  const recordTimelineRef = useRef(0);
  const editorRef = useRef<EditorProject | null>(null);
  const cutController = useRef<AbortController | null>(null);
  const editController = useRef<AbortController | null>(null);
  const [editStage, setEditStage] = useState('');
  const mounted = useRef(true);
  const timeRef = useRef(0);
  editorRef.current = editor; timeRef.current = time;
  useEffect(() => {
    setSelectedClips(current => selectedClip && !current.includes(selectedClip) ? [selectedClip] : !selectedClip && current.length ? [] : current);
  }, [selectedClip]);
  // Undo history: drags coalesce into one step; a rebuilt video starts a fresh history because older pieces point to the previous video.
  const history = useRef<EditorProject[]>([]), lastPush = useRef(0), undoing = useRef(false), prevEditor = useRef<EditorProject | null>(null);
  const [undoCount, setUndoCount] = useState(0);
  // Deleted overlays keep their finished animation so Desfazer can put them back; stamped to interleave with editor steps.
  const historyAt = useRef<number[]>([]), removedOverlays = useRef<{ item: OverlayProject['overlays'][number]; index: number; at: number }[]>([]);
  const syncUndoCount = () => setUndoCount(history.current.length + removedOverlays.current.length);
  useEffect(() => {
    const prev = prevEditor.current; prevEditor.current = editor;
    if (!prev || !editor || prev === editor) return;
    if (undoing.current) { undoing.current = false; return; }
    if (prev.id !== editor.id || prev.videoRevision !== editor.videoRevision) { history.current = []; historyAt.current = []; syncUndoCount(); return; }
    const now = Date.now();
    if (now - lastPush.current > 700) { history.current = [...history.current.slice(-49), prev]; historyAt.current = [...historyAt.current.slice(-49), now]; syncUndoCount(); }
    lastPush.current = now;
  }, [editor]);
  const originalActive = !!editor?.tracks.some(t => t.originalVideo && !t.oculto);
  // All overlays animated counts as ready even if a stale status was saved, so render is never blocked by it.
  const overlayReady = !!overlay && (overlay.status === 'pronto' || allOverlaysFinished(overlay));
  const playbackDuration = originalActive ? overlay?.originalDuration ?? editor?.duracao ?? 0 : editor?.duracao ?? 0;
  const [loadProgress, setLoadProgress] = useState<LoadProgress | null>(null);
  const [loadStart, setLoadStart] = useState(() => Date.now());
  const audioEngine = () => { if (!audioRef.current) audioRef.current = new EditorAudioEngine(); return audioRef.current; };

  useEffect(() => {
    let active = true;
    if (!["motion", "overlay"].includes(rawModule)) { setError("Tipo de projeto inválido"); return; }
    setLoadStart(Date.now()); setLoadProgress(null);
    const report = (prog: LoadProgress) => { if (active) setLoadProgress(prog); };
    // Sequential so one large video is downloaded once at a time with visible progress.
    (async () => [await getOrCreateEditor(modulo, id, false, report), modulo === "motion" ? await getProject(id, report) : await getOverlay(id, report)] as const)().then(([project, source]) => {
      if (!active) return;
      setEditor(project); setSelectedTrack(project.tracks[0]?.id);
      if (modulo === "motion") setMotion(source as Project); else { const loaded=source as OverlayProject|null; setOverlay(current=>preferredOverlay(loaded,current?.id===loaded?.id?current:null)); }
      setPx(Math.max(5, Math.min(20, 850 / project.duracao)));
    }).catch((e) => { if (active) setError(e instanceof Error ? e.message : "Não foi possível abrir o editor"); });
    return () => { active = false; };
  }, [id, modulo, rawModule]);

  useEffect(() => {
    if (!editor) return;
    const timer = setTimeout(() => { void saveEditor(editor).catch(e=>toast.error(e instanceof Error?e.message:'Não foi possível salvar.')); }, 250);
    audioRef.current?.update(editor);
    return () => clearTimeout(timer);
  }, [editor]);

  useEffect(() => {
    if (!playing || !editor) return;
    let raf = 0;
    const startedAt = performance.now(), initial = timeRef.current;
    const tick = () => {
      const current = originalActive ? videoRef.current?.currentTime ?? timeRef.current : Math.min(playbackDuration, initial + (performance.now() - startedAt) / 1000);
      setTime(Math.min(playbackDuration, current));
      if (current >= playbackDuration - 0.025) {
        videoRef.current?.pause(); audioRef.current?.stop(); setPlaying(false); setTime(playbackDuration); return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, run, editor?.id, playbackDuration, modulo]); // eslint-disable-line react-hooks/exhaustive-deps

  // Waveforms: decode each audio once (shared with playback) and keep its peaks.
  useEffect(() => {
    if (!editor) return;
    for (const clip of editor.tracks.flatMap((t) => t.tipo === "video" ? [] : t.clips)) {
      const key = `${clip.assetId}:${clip.stem ?? "original"}`;
      if (!clip.blob && !clip.mediaId) continue;
      if (peaks[key] || peaksLoading.current.has(key)) continue;
      peaksLoading.current.add(key);
      audioEngine().loadBuffer(clip).then((buffer) => setPeaks((p) => ({ ...p, [key]: peaksFromBuffer(buffer) })))
        .catch(() => { /* waveform is optional */ }).finally(() => peaksLoading.current.delete(key));
    }
  }, [editor, peaks]); // eslint-disable-line react-hooks/exhaustive-deps

  // Space plays/pauses; Delete or Backspace removes the selected clip (except while typing).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName))) return;
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "z") { e.preventDefault(); keysRef.current.undo(); }
      else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "d") { e.preventDefault(); keysRef.current.duplicate(); }
      else if (e.code === "Space") { e.preventDefault(); keysRef.current.toggle(); }
      else if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); keysRef.current.remove(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => { mounted.current=true;return () => { mounted.current=false;audioRef.current?.stop(); recorderRef.current?.stream.getTracks().forEach((t) => t.stop()); }; }, []);
  useEffect(() => {
    if(modulo!=='overlay')return;
    let active=true;let off:(()=>void)|undefined;
    void watchOverlay(id,(next,producing)=>{if(active){setOverlay(next);setBusy(b=>producing?(next.cortesAutomaticos?'cortes':'overlays'):(b==='cortes'||b==='overlays'?'':b));}}).then(unsubscribe=>{if(active)off=unsubscribe;else unsubscribe();}).catch(()=>{});
    return()=>{active=false;off?.();};
  },[id,modulo]);
  useEffect(() => { if (modulo === 'overlay' && busy === 'overlays') setOpenTool('overlays'); }, [busy, modulo]);
  useEffect(() => { if (editor?.videoDirty) setOpenTool('progresso'); }, [editor?.videoDirty]);
  useEffect(() => {
    if (!recording) return;
    const timer = setInterval(() => setRecordSeconds((Date.now() - recordStartedRef.current) / 1000), 250);
    return () => clearInterval(timer);
  }, [recording]);

  function pause() { setPlaying(false); videoRef.current?.pause(); audioRef.current?.stop(); }
  async function togglePlay() {
    const project = editorRef.current; if (!project) return;
    if (playing) { pause(); return; }
    const start = timeRef.current >= playbackDuration ? 0 : timeRef.current;
    try {
      if (start !== timeRef.current) { setTime(start); setRun((r) => r + 1); }
      if (!originalActive) await audioEngine().play(project, start);
      if (modulo === "overlay" && videoRef.current) { const point=videoPoint(project,start);videoRef.current.currentTime = originalActive?start:point.source;videoRef.current.playbackRate=originalActive?1:point.speed; await videoRef.current.play(); }
      setTime(start); setPlaying(true);
    } catch (e) { pause(); toast.error(e instanceof Error ? e.message : "Não foi possível tocar a prévia"); }
  }
  function seek(next: number) {
    pause(); const value = Math.max(0, Math.min(playbackDuration, next));
    setTime(value); if (videoRef.current&&editor) videoRef.current.currentTime = originalActive?value:videoPoint(editor,value).source; setRun((r) => r + 1);
  }
  async function writeNarration() {
    const project = editorRef.current; if (!project || busy) return;
    pause(); setBusy('narracao-texto');
    try { const text = await writeNarrationScript(project, overlay, motion); setEditor(cur => cur ? { ...cur, narracaoRoteiro: text } : cur); toast.success('Roteiro da narração pronto. Revise e edite antes de gerar a voz.'); }
    catch (e) { toast.error(e instanceof Error ? e.message : 'Não foi possível escrever a narração.'); }
    finally { setBusy(''); }
  }
  async function generateNarration() {
    const project = editorRef.current; if (!project?.narracaoRoteiro?.trim() || busy) return;
    pause(); setBusy('narracao-voz');
    try {
      const blob = await voiceNarration(project, project.narracaoRoteiro, overlay, motion);
      const seconds = await audioDuration(blob);
      const current = editorRef.current ?? project;
      // A new voice replaces the previous AI narration layer; Ctrl+Z brings it back.
      const without = { ...current, tracks: current.tracks.filter(t => t.nome !== NARRATION_TRACK) };
      const next = addClip(without, { nome: NARRATION_TRACK, sourceDuration: seconds, inicio: 0, blob, tipo: 'audio', novaFaixa: true });
      audioRef.current?.reset(); setEditor(next); setSelectedClip(next.tracks.at(-1)?.clips.at(-1)?.id);
      toast.success('Narração criada numa camada própria. Ajuste o volume ou edite como os outros áudios.');
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Não foi possível gerar a voz.'); }
    finally { setBusy(''); }
  }
  function undo() {
    if (busy) return;
    const lastOverlay = removedOverlays.current.at(-1);
    if (lastOverlay && lastOverlay.at >= (historyAt.current.at(-1) ?? 0)) { removedOverlays.current.pop(); syncUndoCount(); void restoreOverlay(lastOverlay.item, lastOverlay.index); return; }
    const prev = history.current.pop(); historyAt.current.pop(); if (!prev) return;
    pause(); undoing.current = true; lastPush.current = 0; audioRef.current?.reset();
    setEditor(prev); syncUndoCount(); setTime(t => Math.min(t, prev.duracao)); selectClip(undefined);
    toast.success('Última edição desfeita.');
  }
  function changeFromTimeline(next: EditorProject, kind: "drag" | "step" = "step") { if(busy)return;if(kind==='step')lastPush.current=0;pause(); setEditor(next);setTime(t=>Math.min(t,next.duracao)); }
  function selectClips(ids:string[],trackId?:string){setSelectedClip(ids.at(-1));setSelectedClips(ids);if(trackId)setSelectedTrack(trackId);}
  function selectClip(id?:string,multiple=false){const ids=id?(multiple?(selectedClips.includes(id)?selectedClips.filter(x=>x!==id):[...selectedClips,id]):[id]):[];selectClips(ids);}

  async function addFiles(files: FileList | null) {
    if (!files?.length || !editor) return;
    setBusy("files");
    try {
      let next = editor, lastId = "";
      for (const file of Array.from(files)) {
        const duration = await audioDuration(file);
        next = addClip(next, { nome: file.name, sourceDuration: duration, inicio: timeRef.current, blob: file, tipo: "audio", novaFaixa: true });
        lastId = next.tracks.at(-1)?.clips.at(-1)?.id ?? lastId;
      }
      setEditor(next); setSelectedClip(lastId); toast.success(files.length === 1 ? "Áudio adicionado em uma nova camada" : `${files.length} áudios adicionados`);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível adicionar o áudio"); }
    finally { setBusy(""); }
  }
  async function addYoutube(){
    if(!editor||!info?.localInstallation||!youtubeConsent)return;
    setBusy("youtube");setProgress(0);
    try{
      const media=await downloadYoutubeAudio(youtubeLink,setProgress);
      const next=addClip(editorRef.current||editor,{nome:media.nome,sourceDuration:media.duracao,inicio:timeRef.current,mediaId:media.id,tipo:"audio",novaFaixa:true});
      setEditor(next);setSelectedClip(next.tracks.at(-1)?.clips.at(-1)?.id);setOpenTool("camadas");setYoutubeLink("");setYoutubeConsent(false);toast.success("Áudio adicionado.");
    }catch(e){toast.error(e instanceof Error?e.message:"Não foi possível baixar.");}finally{setBusy("");}
  }

  async function toggleRecording() {
    if (recording) { recorderRef.current?.stop(); return; }
    if (!editor) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus") ? "audio/webm;codecs=opus" : undefined;
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      const chunks: Blob[] = [];
      recordStartedRef.current = Date.now(); recordTimelineRef.current = timeRef.current;
      recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      recorder.onstop = () => {
        void (async () => {
          const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
          stream.getTracks().forEach((t) => t.stop()); setRecording(false); recorderRef.current = null;
          try {
            const elapsed = (Date.now() - recordStartedRef.current) / 1000;
            const duration = await audioDuration(blob).catch(() => elapsed);
            setEditor((current) => {
              if (!current) return current;
              const next = addClip(current, { nome: `Gravação ${new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`, sourceDuration: Math.max(0.1, duration), inicio: recordTimelineRef.current, blob, tipo: "gravacao" });
              setSelectedClip(next.tracks.find((t) => t.tipo === "gravacao")?.clips.at(-1)?.id);
              return next;
            });
            toast.success("Gravação adicionada à camada Gravações");
          } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível adicionar a gravação"); }
        })();
      };
      recorderRef.current = recorder; recorder.start(250); setRecordSeconds(0); setRecording(true);
      toast.success("Gravando pelo microfone");
    } catch { toast.error("Permita o acesso ao microfone para gravar"); }
  }


  async function changeStem(stem: "original" | "instrumental") {
    if (!editor) return;
    const selected = findClip(editor, selectedClip); if (!selected || (!selected.clip.mediaId && !selected.clip.blob)) return;
    pause();
    if (stem === "instrumental" && selected.clip.stem !== "instrumental") {
      setBusy("uvr"); setProgress(0);
      let info, mediaId = selected.clip.mediaId;
      try {
        if (!mediaId && selected.clip.blob) {
          // Uploads and recordings first become a local media item so UVR can separate them.
          mediaId = (await importMedia(selected.clip.blob, selected.clip.nome)).id;
          const importedId = mediaId;
          setEditor((cur) => cur ? attachClipMedia(cur, selected.clip.id, importedId) : cur);
        }
        if (!mediaId) throw new Error('Áudio não encontrado.');
        info = await separateVocals(mediaId, setProgress, { inicio: selected.clip.offset, fim: selected.clip.offset + selected.clip.duracao });
      } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível remover a voz"); setBusy(""); return; }
      setBusy("");
      audioRef.current?.reset();
      if (!mediaId) return;
      const current = attachClipMedia(editorRef.current ?? editor, selected.clip.id, mediaId);
      setEditor(updateClip(current, selected.clip.id, { stem, ...(info.faixaSemVoz ? { faixaSemVoz: info.faixaSemVoz } : {}) }));
      return;
    }
    audioRef.current?.reset();
    setEditor(updateClip(editor, selected.clip.id, { stem }));
  }

  async function loadClipBlob(clip: EditorClip): Promise<Blob> {
    if (clip.blob) return clip.blob;
    const response = await renderFetch(clipUrl(clip));
    if (!response?.ok) throw new Error("Não foi possível ler este áudio.");
    return await response.blob();
  }

  /** Always processes the untouched original, so two noise reducers are never chained. */
  async function removeNoise(motor: "economico" | "qualidade", intensidade: number) {
    if (!editor) return;
    const selected = findClip(editor, selectedClip); if (!selected) return;
    pause(); setBusy("ruido");
    try {
      const source = await loadClipBlob(untreatedSource(selected.clip));
      const clean = await denoiseVoice(source, motor, intensidade);
      audioRef.current?.reset();
      setEditor(replaceClipAudio(editorRef.current ?? editor, selected.clip.id, clean.blob, { motor, intensidade, modelo: clean.modelo, ganho: clean.ganho }));
      if (clean.modelo === 'ffmpeg-ruido') toast.warning('A IA de áudio não conseguiu iniciar; foi usada limpeza simples. Confira os registros do áudio na instalação.');
      else toast.success(`Ruído reduzido com ${clean.modelo}. Compare A/B e restaure o original se preferir.`);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível remover o ruído"); }
    finally { setBusy(""); }
  }

  /** Copies the Overlay video's sound into its own audio layer and mutes the video, so it can be cleaned or separated. */
  async function splitVideoAudio() {
    if (!editor || !overlay) return;
    pause(); setBusy("separar"); setProgress(0); setOpenTool("ferramentas");
    try {
      setSplitStage(editor.videoDirty ? "Aplicando edições do vídeo" : "Preparando vídeo");
      const completed=await finalizeVideo(editor,overlay,new AbortController().signal,(p)=>setProgress(Math.round(p*0.4)));
      setOverlay(completed.overlay);setEditor(completed.editor);
      setSplitStage("Extraindo o áudio"); setProgress(40);
      const media = await importMedia(completed.overlay.video, `Áudio do vídeo - ${overlay.nome}`, (p)=>{ setProgress(40+Math.round(p*0.55)); if (p>=100) setSplitStage("Criando camada de áudio"); });
      setProgress(100);
      let next = addClip(completed.editor, { nome: "Áudio do vídeo", sourceDuration: media.duracao, inicio: 0, mediaId: media.id, tipo: "audio", novaFaixa: true });
      const videoTrack = next.tracks.find((t) => t.tipo === "video" && !t.originalVideo);
      if (videoTrack) next = updateTrack(next, videoTrack.id, { mudo: true });
      audioRef.current?.reset();
      setEditor(next); setSelectedClip(next.tracks.at(-1)?.clips.at(-1)?.id);
      toast.success("Áudio separado do vídeo. Agora você pode remover ruído ou a voz dele.");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível separar o áudio do vídeo"); }
    finally { setBusy(""); setSplitStage(""); setProgress(null); }
  }

  async function intelligentCuts() {
    if (!overlay || !editor || busy || !info?.localInstallation) return;
    pause(); setBusy('cortes');
    const controller = new AbortController(); cutController.current = controller;
    try {
      const next: OverlayProject = { ...overlay, cortesAutomaticos: true };
      await saveEditor(editorRef.current ?? editor);
      controller.signal.addEventListener('abort',()=>void stopOverlayProduction(id),{once:true});
      await startOverlayProduction(next,runOverlayPipeline);
      // Rebuild only once a complete edited video exists; interruption never applies partial cuts.
      if (next.video !== overlay.video) {
        const rebuilt = await getOrCreateEditor('overlay', id, true);
        setEditor(rebuilt); setTime(0); setRun(r => r + 1); audioRef.current?.reset();
      }
      if (next.status === 'erro') toast.error(next.log.at(-1)?.msg ?? 'Não foi possível editar.');
      else if (!controller.signal.aborted) {setSelectedClips([]);setSelectedClip(undefined);toast.success('Cortes prontos para revisão. Crie os overlays quando terminar de editar.');}
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Não foi possível editar o vídeo.'); }
    finally { cutController.current = null; setBusy(''); }
  }

  async function createOverlays(){
    if(!overlay||!editor||busy)return;pause();setOpenTool('overlays');setBusy('overlays');setProgress(0);
    const controller=new AbortController();cutController.current=controller;
    try{
      controller.signal.addEventListener('abort',()=>void stopOverlayProduction(id),{once:true});
      await startOverlayProduction(overlay,async (input,update,signal)=>{
        const synced=await createOverlaysFromEditor(editor,input,update,signal,{onProgress:value=>{if(mounted.current)setProgress(value);},onFinalized:e=>{if(mounted.current){setEditor(e);setTime(0);setRun(r=>r+1);}}});
        if(synced){if(mounted.current)setEditor(synced);toast.success('Overlays criados sobre o vídeo revisado.');}
      });
    }catch(e){pipelineLog(`Criar overlays: ERRO — ${e instanceof Error?e.message:'desconhecido'}`);toast.error(e instanceof Error?e.message:'Não foi possível criar overlays.');}
    finally{cutController.current=null;setBusy('');setProgress(null);}
  }

  const [editingOverlay, setEditingOverlay] = useState<string | null>(null);
  const [transitionFor, setTransitionFor] = useState<{ clipId: string; edge: TransitionEdge } | null>(null);
  async function removeOverlay(overlayId: string) {
    if (!overlay || busy) return;
    const index = overlay.overlays.findIndex(o => o.id === overlayId), item = overlay.overlays[index];
    const next: OverlayProject = { ...overlay, overlays: overlay.overlays.filter(o => o.id !== overlayId) };
    setOverlay(next);
    try {
      await saveOverlay(next, undefined, { motivo: 'overlay excluído no editor', remover: [overlayId] });
      if (item) { removedOverlays.current = [...removedOverlays.current.slice(-49), { item, index, at: Date.now() }]; syncUndoCount(); }
      toast.success('Overlay excluído. Use Desfazer (Ctrl+Z) para trazê-lo de volta.');
    }
    catch (e) { setOverlay(overlay); toast.error(e instanceof Error ? e.message : 'Não foi possível excluir o overlay.'); }
  }
  async function restoreOverlay(item: OverlayProject['overlays'][number], index: number) {
    const cur = overlayRef.current; if (!cur) return;
    if (cur.overlays.some(o => o.id === item.id)) return;
    const list = [...cur.overlays]; list.splice(Math.min(index, list.length), 0, item);
    const next: OverlayProject = { ...cur, overlays: list.sort((a, b) => a.inicio - b.inicio) };
    setOverlay(next);
    try { await saveOverlay(next, undefined, { motivo: 'overlay restaurado (desfazer) no editor' }); toast.success('Overlay excluído voltou para a camada.'); }
    catch (e) { setOverlay(cur); removedOverlays.current = [...removedOverlays.current, { item, index, at: Date.now() }]; syncUndoCount(); toast.error(e instanceof Error ? e.message : 'Não foi possível restaurar o overlay.'); }
  }

  async function applyVideoEdits() {
    const current = editorRef.current, source = overlayRef.current;
    if (!current?.videoDirty || !source || busy || sending || recording) return;
    pause(); setOpenTool('progresso'); setBusy('edicao'); setProgress(0); setEditStage('Preparando edição');
    const controller = new AbortController(); editController.current = controller;
    try {
      const done = await finalizeVideo(current, source, controller.signal, value => { if (mounted.current) setProgress(value); }, { onStage: stage => { if (mounted.current) setEditStage(stage); } });
      if (mounted.current) { setEditor(done.editor); setOverlay(done.overlay); setTime(0); setRun(r => r + 1); audioRef.current?.reset(); }
      toast.success('Edição aplicada. Os overlays estão disponíveis novamente.');
    } catch (e) {
      toast.error(controller.signal.aborted ? 'Processamento cancelado. A edição continua pendente: aplique ou descarte.' : e instanceof Error ? e.message : 'Não foi possível aplicar a edição.');
    } finally {
      editController.current = null;
      if (mounted.current) { setBusy(''); setProgress(null); setEditStage(''); }
    }
  }

  async function discardVideoEdits() {
    const current = editorRef.current, source = overlayRef.current;
    if (!current?.videoDirty || !source || busy || sending || recording) return;
    pause(); setBusy('descartar');
    try {
      const restored = discardPendingVideoEdits(current, source);
      await saveEditor(restored);
      undoing.current = true; history.current = []; historyAt.current = []; syncUndoCount();
      setEditor(restored); setTime(0); setRun(r => r + 1); selectClip(undefined); audioRef.current?.reset();
      toast.success('Edições pendentes do vídeo descartadas. Overlays e áudios preservados.');
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Não foi possível descartar a edição.'); }
    finally { setBusy(''); }
  }

  async function render() {
    if (!editor) return;
    pause(); setSending(true);
    try {
      let current = editor;
      await saveEditor(current);
      // The render server requires a saved "pronto"; confirm it when every overlay is already animated.
      let source = overlay;
      if (modulo === 'overlay' && overlay && overlay.status !== 'pronto' && allOverlaysFinished(overlay)) {
        source = { ...overlay, status: 'pronto' };
        await saveOverlay(source, undefined, { motivo: 'confirmar pronto antes de renderizar' });
        if (mounted.current) setOverlay(source);
      }
      // Effects are previewed live; they are baked into the video only now, right before rendering.
      if (modulo === 'overlay' && source && !sameEffects(current.efeitosVideo, current.efeitosAplicados)) {
        setBusy('efeitos'); setOpenTool('progresso'); setProgress(0); setEditStage('Preparando efeitos'); toast.info('Aplicando os efeitos de cor no vídeo antes de renderizar…');
        const controller = new AbortController(); editController.current = controller;
        const completed = await finalizeVideo(current, source, controller.signal, value => { if (mounted.current) setProgress(value); }, { bakeEffects: true, onStage: stage => { if (mounted.current) setEditStage(stage); } });
        current = completed.editor;
        if (mounted.current) { setOverlay(completed.overlay); setEditor(completed.editor); }
        setBusy(''); setProgress(null);
      }
      await enfileirar({ modulo, alvoId: id, nome: current.nome, engine: getStudioSettings().motor ?? "hyperframes", editorId: current.id });
      toast.success("Envio confirmado. O servidor renderiza todas as camadas mesmo com o navegador fechado.");
    } catch (e) { toast.error(editController.current?.signal.aborted ? 'Aplicação cancelada. Nenhuma renderização foi enviada.' : e instanceof Error ? e.message : "Erro ao enviar a renderização"); }
    finally { editController.current = null; setSending(false); setBusy(''); setProgress(null); setEditStage(''); }
  }

  if (error) return <AppShell title="Editor de vídeo"><p className="text-destructive">{error}</p><Link to={modulo === "motion" ? "/projetos" : "/overlay"} className="mt-4 inline-block text-primary">Voltar</Link></AppShell>;
  if (!editor) return <AppShell title="Abrindo editor…"><ProjectLoading progress={loadProgress} startedAt={loadStart} /></AppShell>;
  const selected = findClip(editor, selectedClip);
  const selectedIds = selectedClips.length ? selectedClips : selectedClip ? [selectedClip] : [];
  const selectedVideoIds = videoClips(editor).filter(clip => selectedIds.includes(clip.id)).map(clip => clip.id);
  const track = selected?.track ?? editor.tracks.find((t) => t.id === selectedTrack) ?? editor.tracks[0];
  const audioClip = selected && selected.track.tipo !== "video" && (selected.clip.blob || selected.clip.mediaId) ? selected.clip : undefined;
  const videoSplit = editor.tracks.some((t) => t.clips.some((c) => c.nome === "Áudio do vídeo"));
  const canSplit = !!selected && !originalActive && time > selected.clip.inicio + 0.05 && time < selected.clip.inicio + selected.clip.duracao - 0.05;
  const backTo = modulo === "motion" ? "/projetos/$id" : "/overlay/$id";
  const removeSelected = () => { if (!selectedIds.length || busy || originalActive) return; pause();try{changeFromTimeline(deleteSelectedClips(editor,selectedIds));selectClip(undefined);toast.success(selectedIds.length>1?`${selectedIds.length} trechos removidos.`:'Trecho removido.');}catch(e){toast.error(e instanceof Error?e.message:'Não foi possível remover.');} };
  const duplicateSelected = () => { if (!selectedIds.length || busy || originalActive) return; try { const result=duplicateSelectedClips(editor,selectedIds);changeFromTimeline(result.project);selectClips(result.ids);toast.success(result.ids.length>1?`${result.ids.length} trechos duplicados na mesma camada.`:'Trecho duplicado na mesma camada.'); } catch(e) { toast.error(e instanceof Error?e.message:'Não foi possível duplicar.'); } };
  keysRef.current = { toggle: () => void togglePlay(), remove: removeSelected, undo, duplicate: duplicateSelected };
  const changeWindow = (offset: number, duracao: number) => {
    if (!selected) return;
    if (playing) pause();
    let next = setClipWindow(editor, selected.clip.id, offset, duracao);
    const clip = findClip(next, selected.clip.id)?.clip;
    if (clip?.stem === "instrumental" && !vocalsRemovedFor(clip)) {
      next = updateClip(next, clip.id, { stem: "original" }); audioRef.current?.reset();
      toast.info("O trecho mudou. Clique em Remover voz de novo para este trecho.");
    }
    setEditor(next);
  };

  return (
    <AppShell title={`Vídeo editor · ${editor.nome}`} actions={<>
      <Link to={backTo} params={{ id }} className="inline-flex items-center gap-2 rounded-md border border-border px-3 py-2 text-sm"><ArrowLeft className="h-4 w-4" />Voltar à prévia</Link>
      {modulo==='overlay'&&overlay&&(busy==='overlays'||(overlay.status!=='pronto'&&overlay.overlays.length===0))&&<Button onClick={()=>{if(busy==='overlays')setOpenTool('overlays');else void createOverlays();}} disabled={(!!busy&&busy!=='overlays')||recording||sending||originalActive}>{busy==='overlays'?<Loader2 className="animate-spin"/>:<Wand2/>}{busy==='overlays'?`Criando ${overlay.overlays.filter(o=>o.html).length}/${overlay.overlays.length||'…'}`:'Criar overlays'}</Button>}
      <Button onClick={render} disabled={sending || recording || !!busy || !!editor.videoDirty || !!editor.tracks.find(t => t.originalVideo && !t.oculto) || (modulo === 'overlay' && !overlayReady)}>{sending ? <Loader2 className="animate-spin" /> : <Film />}{busy === 'efeitos' ? `Aplicando efeitos · ${Math.round(progress ?? 0)}%` : sending ? "Enviando…" : "Renderizar vídeo"}</Button>
    </>}>
      <RenderStatus alvoId={id} />
      <div className="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-4">
          <VideoPreview editor={editor} motion={motion} overlay={overlay} time={time} playing={playing} run={run} videoRef={videoRef} videoTrack={editor.tracks.find((t) => t.tipo === "video" && !t.originalVideo)} />
          {modulo === 'overlay' && (editor.videoDirty || busy === 'edicao' || busy === 'efeitos') && <Button variant="outline" size="sm" className="max-w-full whitespace-normal text-left" onClick={() => { setOpenTool('progresso'); document.getElementById('editor-edicao-progresso')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }}>{busy === 'edicao' || busy === 'efeitos' ? <Loader2 className="shrink-0 animate-spin" /> : <Film className="shrink-0" />}{busy === 'edicao' || busy === 'efeitos' ? `Edição em andamento · ${Math.round(progress ?? 0)}%` : 'Edição pendente · ver progresso'}</Button>}
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" onClick={togglePlay}>{playing ? <Pause /> : <Play />}{playing ? "Pausar" : "Reproduzir tudo"}</Button>
            <span className="rounded-md bg-secondary px-3 py-2 font-mono text-xs tabular-nums">{time.toFixed(2)} / {playbackDuration.toFixed(2)}s</span>
            <span className="ml-auto text-xs text-muted-foreground">As alterações são salvas automaticamente</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-md border border-border bg-card p-1">
              <button aria-label="Cursor de seleção" title="Selecionar e mover" onClick={() => setTool("select")} data-on={tool === "select"} className="flex items-center gap-2 rounded px-3 py-1.5 text-xs data-[on=true]:bg-primary data-[on=true]:text-primary-foreground"><MousePointer2 className="h-4 w-4" />Seleção</button>
              <button aria-label="Cursor de corte" title="Clique em um clipe para dividir" onClick={() => setTool("cut")} data-on={tool === "cut"} className="flex items-center gap-2 rounded px-3 py-1.5 text-xs data-[on=true]:bg-primary data-[on=true]:text-primary-foreground"><Scissors className="h-4 w-4" />Corte</button>
            </div>
            <Button variant="outline" size="sm" disabled={!canSplit||!!busy} onClick={() => { if (selected) changeFromTimeline((selected.track.tipo==='video'?splitVideo:splitClip)(editor, selected.clip.id, time)); }}><Split />Dividir no cursor</Button>
            {modulo==='overlay'&&<Button variant="outline" size="sm" disabled={selectedVideoIds.length<2||!!busy||originalActive} onClick={()=>{try{changeFromTimeline(compactVideo(editor,selectedVideoIds));selectClip(selectedVideoIds[0]);}catch(e){toast.error(e instanceof Error?e.message:'Não foi possível compactar.');}}}><Combine/>Compactar seleção</Button>}
            <Button variant="outline" size="sm" disabled={!selectedIds.length||!!busy||originalActive} onClick={duplicateSelected} title="Ctrl+D"><Copy />Duplicar{selectedIds.length>1?` (${selectedIds.length})`:''}</Button>
            <Button variant="outline" size="sm" disabled={!selectedIds.length||!!busy||originalActive} onClick={removeSelected} className="text-destructive"><Trash2 />Remover{selectedIds.length>1?` (${selectedIds.length})`:''}</Button>
            {selectedIds.length>0&&<span className="rounded-md bg-primary/10 px-2 py-1.5 text-xs text-primary">{selectedIds.length} {selectedIds.length===1?'trecho selecionado':'trechos selecionados'}</span>}
            <Button variant="outline" size="sm" disabled={!undoCount||!!busy} onClick={undo} title="Ctrl+Z"><Undo2 />Desfazer{undoCount ? ` (${undoCount})` : ''}</Button>
            <label className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">Zoom<input aria-label="Zoom da linha do tempo" type="range" min={4} max={80} value={px} onChange={(e) => setPx(Number(e.target.value))} className="w-24 accent-primary" /></label>
          </div>
          <Timeline project={editor} time={time} px={px} tool={tool} selectedClip={selectedClip} selectedClips={selectedClips} selectedTrack={selectedTrack} onSelectClips={selectClips} onSelectTrack={setSelectedTrack} onDuplicate={duplicateSelected} onSeek={seek} onChange={changeFromTimeline} onUndo={undo} canUndo={undoCount>0&&!busy} {...(modulo==='overlay'?{onSplitAudio:()=>void splitVideoAudio(),audioSeparated:videoSplit}:{})} peaks={peaks} disabled={!!busy||originalActive} {...(modulo==='overlay'&&overlay&&(overlay.status==='pronto'||overlay.overlays.some(o=>o.html))?{overlays:overlay.overlays,onRemoveOverlay:removeOverlay,onOpenOverlay:(oid:string)=>{pause();setEditingOverlay(oid);}}:{})} {...(modulo==='overlay'?{onOpenTransition:(clipId:string,edge:TransitionEdge)=>{pause();setTransitionFor({clipId,edge});}}:{})} />
          {modulo==='overlay'&&<TransitionDialog clip={transitionFor?videoClips(editor).find(c=>c.id===transitionFor.clipId):undefined} edge={transitionFor?.edge??'entrada'} onEdge={(edge)=>setTransitionFor(t=>t&&{...t,edge})} onClose={()=>setTransitionFor(null)} onPick={(edge,tid)=>{if(!transitionFor)return;changeFromTimeline(setClipTransition(editor,transitionFor.clipId,edge,tid));toast.success(tid?`${TRANSITIONS.find(t=>t.id===tid)?.nome} no ${edge==='entrada'?'início':'final'} do trecho.`:'Animação removida.');}} />}
          {modulo==='overlay'&&overlay&&<OverlayEditDialog project={overlay} overlayId={editingOverlay} {...(videoRef.current?.currentSrc?{videoSrc:videoRef.current.currentSrc}:{})} onClose={()=>setEditingOverlay(null)} onSaved={(next)=>setOverlay(next)} />}
          {modulo==='overlay'&&<div className="flex flex-wrap gap-3">{videoClips(editor).map(c=><label key={c.id} className="flex items-center gap-2 text-xs"><input type="checkbox" aria-label={`Selecionar ${c.nome}`} disabled={!!busy||originalActive} checked={selectedClips.includes(c.id)} onChange={()=>selectClip(c.id,true)}/>{c.nome}</label>)}</div>}
          <p className="text-xs text-muted-foreground">Arraste numa área vazia para selecionar vários trechos ou use ✓ para selecionar a camada inteira. Arraste um trecho selecionado para mover os áudios em grupo. Duplicar (Ctrl+D) copia os trechos na mesma camada; Remover ou Delete exclui a seleção. Os trechos de vídeo mantêm a ordem da montagem. Espaço reproduz e pausa.</p>
        </div>

        <aside aria-label="Ferramentas do editor" className="min-w-0 space-y-2 lg:sticky lg:top-24 lg:self-start">
          {modulo === 'overlay' && <div id="editor-edicao-progresso"><EditorToolPanel id="progresso" title="Progresso da edição" icon={Film} open={openTool==='progresso'} onOpen={setOpenTool} status={<span className="text-[10px] text-primary">{busy==='edicao'||busy==='efeitos'?`${Math.round(progress??0)}%`:editor.videoDirty?'Pendente':'Em dia'}</span>}>
            <div className="space-y-3" role="status">
              <p className="break-words text-sm font-medium">{busy==='descartar'?'Descartando edição…':busy==='edicao'||busy==='efeitos'?editStage:editor.videoDirty?'Aguardando aplicar edição':'Nenhuma edição de vídeo pendente'}</p>
              {(busy==='edicao'||busy==='efeitos') ? <>
                <progress aria-label="Progresso da edição do vídeo" max={100} value={progress??0} className="h-2 w-full accent-primary" />
                <p className="text-xs text-muted-foreground">{Math.round(progress??0)}%</p>
                <Button variant="outline" size="sm" className="w-full" disabled={editStage==='Salvando vídeo e camadas'||!!editController.current?.signal.aborted} onClick={()=>{setEditStage('Cancelando processamento');editController.current?.abort();}}><Square/>Cancelar processamento</Button>
              </> : editor.videoDirty ? <>
                <Button size="sm" className="w-full" disabled={!!busy||sending||recording||originalActive} onClick={()=>void applyVideoEdits()}><Film/>Aplicar edição do vídeo</Button>
                <Button variant="outline" size="sm" className="w-full" disabled={!!busy||sending||recording} onClick={()=>void discardVideoEdits()}><Trash2/>Descartar edições pendentes</Button>
                <Button variant="outline" size="sm" className="w-full" disabled={!undoCount||!!busy||sending||recording} onClick={undo}><Undo2/>Desfazer última edição</Button>
              </> : null}
            </div>
          </EditorToolPanel></div>}
          <EditorToolPanel id="camadas" title="Camadas do vídeo" icon={Layers3} open={openTool==='camadas'} onOpen={setOpenTool} status={<span className="font-mono text-[10px] text-muted-foreground">{editor.tracks.length}</span>}>
            <div className="space-y-1">{editor.tracks.map((item) => <button key={item.id} data-on={track?.id === item.id} onClick={() => { setSelectedTrack(item.id); setSelectedClip(undefined); }} className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-xs hover:bg-secondary data-[on=true]:bg-primary/10 data-[on=true]:text-primary"><AudioLines className="h-3.5 w-3.5 shrink-0" /><span className="min-w-0 flex-1 truncate">{item.nome}</span><span className="font-mono text-[10px] text-muted-foreground">{item.tipo === "video" ? "vídeo" : item.clips.length}</span></button>)}</div>
            {track && <div className="mt-3 border-t border-border pt-3">
              <p className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">Camada selecionada</p>
              <h3 className="mt-1 break-words font-semibold text-primary">{selected?.clip.nome ?? track.nome}</h3>
              {selected?.track.tipo==='video'&&!originalActive&&<label className="mt-4 block text-xs">Velocidade<select aria-label="Velocidade da camada" className={`${field} mt-2`} disabled={!!busy} value={videoParts(selected.clip)[0]?.speed??1} onChange={e=>changeFromTimeline(speedVideo(editor,selectedClips.length?selectedClips:[selected.clip.id],Number(e.target.value)))}>{[0.25,0.5,0.75,1,1.25,1.5,1.75,2,2.5,3,4].map(s=><option key={s} value={s}>{s.toLocaleString('pt-BR')}×</option>)}</select></label>}
              {(selected?.clip.mediaId || selected?.clip.blob) ? <div className="mt-4 border-t border-border pt-4"><p className="mb-2 text-xs font-medium">Recortar música</p><MusicTrimmer clip={selected.clip} peaks={peaks[`${selected.clip.assetId}:${selected.clip.stem ?? "original"}`]} maxLength={editor.duracao - selected.clip.inicio} engine={audioEngine} onBeforePlay={pause} onWindow={changeWindow} /></div> : null}
              {selected && <div className="mt-4 grid grid-cols-2 gap-2"><Button variant="outline" size="sm" disabled={!!busy||originalActive} onClick={duplicateSelected}><Copy />Duplicar</Button><Button variant="outline" size="sm" disabled={!!busy||originalActive} className="text-destructive" onClick={removeSelected}><Trash2 />Remover{selectedIds.length>1?` (${selectedIds.length})`:''}</Button></div>}
            </div>}
          </EditorToolPanel>

          {modulo === 'overlay' && overlay && (!overlayReady || busy === 'overlays') && <EditorToolPanel id="overlays" title="Criar overlays" icon={Wand2} open={openTool==='overlays'} onOpen={setOpenTool} status={busy==='overlays'?<span className="flex items-center gap-1 font-mono text-[10px] text-primary"><Loader2 className="h-3 w-3 animate-spin" />{overlay.overlays.filter(item=>item.html).length}/{overlay.overlays.length}</span>:undefined}>
            {busy === 'overlays' ? <OverlayCreationStatus project={overlay} progress={progress} finalizing={!!editor.videoDirty} onStop={() => cutController.current?.abort()} /> : <div className="space-y-3">
              <p className="text-xs leading-relaxed text-muted-foreground">A IA ouve o vídeo, planeja os destaques e salva cada animação. Os mesmos overlays aparecem aqui e na prévia.</p>
              <Button className="w-full" disabled={recording||sending||originalActive} onClick={()=>void createOverlays()}><Wand2 />{overlay.overlays.some(o=>o.html)?`Continuar (faltam ${overlay.overlays.filter(o=>!o.html).length})`:overlay.status==='erro'?'Continuar criação':'Criar overlays'}</Button>
              {overlay.overlays.some(o=>o.html)&&<p className="text-[11px] text-muted-foreground">Os overlays já prontos são mantidos; só os que faltam são criados.</p>}
            </div>}
          </EditorToolPanel>}

          {modulo === 'overlay' && info?.localInstallation && <EditorToolPanel id="efeitos" title="Efeitos de vídeo" icon={SunMedium} open={openTool==='efeitos'} onOpen={setOpenTool} status={busy==='efeitos'?<Loader2 className="h-3.5 w-3.5 animate-spin text-primary"/>:undefined}>
            <VideoEffectsPanel value={editor.efeitosVideo} applied={editor.efeitosAplicados} disabled={(!!busy && busy !== 'efeitos') || busy === 'efeitos' || recording || sending || originalActive} applying={busy === 'efeitos'} progress={progress} onChange={efeitosVideo => { if (!busy) setEditor({ ...editor, efeitosVideo }); }} />
          </EditorToolPanel>}

          <EditorToolPanel id="narracao" title="Narração" icon={MessageSquareText} open={openTool==='narracao'} onOpen={setOpenTool} status={busy.startsWith('narracao')?<Loader2 className="h-3.5 w-3.5 animate-spin text-primary"/>:undefined}>
            <div className="space-y-3">
              <p className="text-xs text-muted-foreground">A IA revê todo o conteúdo do vídeo principal e escreve uma narração objetiva e impactante para o tempo inteiro ({editor.duracao.toFixed(0)}s). Você pode editar o texto antes de gerar a voz.</p>
              <Button variant="outline" size="sm" className="w-full" disabled={!!busy||recording} onClick={() => void writeNarration()}>{busy==='narracao-texto'?<Loader2 className="animate-spin"/>:<Wand2/>}{busy==='narracao-texto'?'Escrevendo roteiro…':editor.narracaoRoteiro?'Escrever de novo':'Criar roteiro da narração'}</Button>
              <textarea aria-label="Roteiro da narração" value={editor.narracaoRoteiro ?? ''} disabled={busy.startsWith('narracao')} onChange={e => { const v = e.target.value; setEditor(cur => cur ? { ...cur, narracaoRoteiro: v } : cur); }} placeholder="O roteiro aparece aqui. Você também pode escrever o seu." rows={8} className={`${field} min-h-40 resize-y text-xs leading-relaxed`} />
              <p className="text-[11px] text-muted-foreground">{(editor.narracaoRoteiro ?? '').trim().split(/\s+/).filter(Boolean).length} palavras · ideal ~{Math.round(editor.duracao * 2.7)}</p>
              <Button size="sm" className="w-full" disabled={!!busy||recording||!editor.narracaoRoteiro?.trim()} onClick={() => void generateNarration()}>{busy==='narracao-voz'?<Loader2 className="animate-spin"/>:<Mic2/>}{busy==='narracao-voz'?'Gerando voz…':'Gerar voz da narração'}</Button>
              <p className="text-[11px] text-muted-foreground">A voz usa a ElevenLabs configurada em Administração e entra na camada "{NARRATION_TRACK}".</p>
            </div>
          </EditorToolPanel>

          <EditorToolPanel id="volume" title="Volume da camada" icon={Volume2} open={openTool==='volume'} onOpen={setOpenTool}>
            {track ? <div className="space-y-4">
              <div><p className="mb-3 text-xs text-muted-foreground">Selecionado: <b className="text-foreground">{selected?.clip.nome ?? track.nome}</b></p><AudioControls volume={selected?.clip.volume ?? track.volume} grave={selected?.clip.grave ?? track.grave} agudo={selected?.clip.agudo ?? track.agudo} onChange={(patch) => setEditor(selected ? updateClip(editor, selected.clip.id, patch) : updateTrack(editor, track.id, patch))} /></div>
              {selected && <div className="border-t border-border pt-4"><p className="mb-3 text-xs text-muted-foreground">Ajustes da camada inteira: {track.nome}</p><AudioControls volume={track.volume} grave={track.grave} agudo={track.agudo} onChange={(patch) => setEditor(updateTrack(editor, track.id, patch))} /></div>}
            </div> : <p className="text-xs text-muted-foreground">Selecione uma camada na linha do tempo.</p>}
          </EditorToolPanel>

          <EditorToolPanel id="ferramentas" title="Ferramentas de áudio" icon={AudioLines} open={openTool==='ferramentas'} onOpen={setOpenTool}>
            <div className="space-y-4">
              <p className="text-xs text-muted-foreground">{audioClip ? <>Aplicando em: <b className="text-foreground">{audioClip.nome}</b></> : "Clique em um áudio na linha do tempo para usar as ferramentas."}</p>
              {modulo === "overlay" && <div className="space-y-2"><Button variant="outline" size="sm" className="w-full" disabled={!!busy || videoSplit} onClick={() => void splitVideoAudio()}>{busy === "separar" ? <Loader2 className="animate-spin" /> : <Unlink />}{videoSplit ? "Áudio do vídeo já separado" : busy === "separar" ? `Separando ${progress ?? 0}%` : "Separar áudio do vídeo"}</Button>{busy === "separar" && <div className="space-y-1" role="status"><div className="h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full bg-primary transition-all" style={{ width: `${progress ?? 0}%` }} /></div><p className="text-xs text-muted-foreground">{splitStage || "Separando"}… {progress ?? 0}%</p></div>}<p className="text-xs text-muted-foreground">Coloca o som do vídeo numa camada própria e silencia o original.</p></div>}
              <AudioStudioPanel key={audioClip?.id ?? "none"} clip={audioClip} busy={busy === "ruido"} loadBlob={loadClipBlob} onBeforePlay={pause} onProcess={removeNoise}
                onRestore={() => { if (audioClip) { audioRef.current?.reset(); setEditor(restoreClipOriginal(editorRef.current ?? editor, audioClip.id)); } }}
                onReapply={() => { if (audioClip) { audioRef.current?.reset(); setEditor(reapplyTreatment(editorRef.current ?? editor, audioClip.id)); } }} />
              <div className="space-y-2"><div className="grid grid-cols-2 gap-2"><Button variant={audioClip?.stem !== "instrumental" ? "secondary" : "outline"} size="sm" disabled={!audioClip?.mediaId || !!busy} onClick={() => void changeStem("original")}>Original</Button><Button variant={audioClip?.stem === "instrumental" ? "default" : "outline"} size="sm" disabled={!audioClip || !!busy} onClick={() => void changeStem("instrumental")}>{busy === "uvr" ? <Loader2 className="animate-spin" /> : <Scissors />}{busy === "uvr" ? `Removendo ${progress ?? 0}%` : "Remover voz"}</Button></div>
                {busy === "uvr" ? <div className="space-y-1"><div className="h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full bg-primary transition-all" style={{ width: `${progress ?? 0}%` }} /></div><p className="text-xs text-muted-foreground">Removendo a voz: {progress ?? 0}%. A primeira vez pode levar alguns minutos para começar.</p></div> : <p className="text-xs text-muted-foreground">Remover voz deixa só o instrumental.</p>}</div>
            </div>
          </EditorToolPanel>

          <EditorToolPanel id="adicionar" title="Adicionar áudio" icon={Upload} open={openTool==='adicionar'} onOpen={setOpenTool} status={busy==='files'?<Loader2 className="h-3.5 w-3.5 animate-spin text-primary"/>:undefined}>
            <label className="flex min-h-24 cursor-pointer flex-col items-center justify-center gap-2 rounded-md border border-dashed border-border px-3 py-4 text-center text-xs hover:border-primary">
              {busy === "files" ? <Loader2 className="h-5 w-5 animate-spin text-primary" /> : <Upload className="h-5 w-5 text-primary" />}
              <span>{busy === "files" ? "Adicionando…" : "Escolher um ou mais arquivos de áudio"}</span>
              <input aria-label="Arquivos de áudio" type="file" accept="audio/*" multiple className="hidden" disabled={busy === "files"} onChange={(e) => { void addFiles(e.target.files); e.target.value = ""; }} />
            </label>
          </EditorToolPanel>

          <EditorToolPanel id="gravar" title="Gravar áudio" icon={Mic2} open={openTool==='gravar'} onOpen={setOpenTool} status={recording?<span className="font-mono text-[10px] text-destructive">{recordSeconds.toFixed(1)}s</span>:undefined}>
            <div className="space-y-3">
              <Button type="button" variant={recording?"destructive":"outline"} className="w-full" onClick={toggleRecording} title="Gravar áudio agora">
                {recording ? <Square className="fill-current" /> : <Mic2 />}{recording ? `Parar gravação · ${recordSeconds.toFixed(1)}s` : "Iniciar gravação pelo microfone"}
              </Button>
              <p className="text-xs text-muted-foreground">A gravação entra na linha do tempo a partir do cursor.</p>
            </div>
          </EditorToolPanel>

          {info?.localInstallation && <EditorToolPanel id="youtube" title="Música do YouTube" icon={Youtube} open={openTool==='youtube'} onOpen={setOpenTool} status={busy==='youtube'?<Loader2 className="h-3.5 w-3.5 animate-spin text-primary"/>:undefined}>
            <div className="space-y-3">
              <input aria-label="Link do YouTube" type="url" value={youtubeLink} onChange={e => setYoutubeLink(e.target.value)} placeholder="https://www.youtube.com/watch?v=..." className={`${field} py-1.5 text-xs`} />
              <label className="flex items-start gap-2 text-xs text-muted-foreground"><input type="checkbox" checked={youtubeConsent} onChange={e => setYoutubeConsent(e.target.checked)} />Confirmo que posso utilizar este conteúdo.</label>
              <Button size="sm" className="w-full" disabled={!youtubeLink || !youtubeConsent || busy === "youtube"} onClick={() => void addYoutube()}>{busy === "youtube" ? <Loader2 className="animate-spin" /> : <DownloadYoutubeIcon />}{busy === "youtube" ? `Baixando ${progress || 0}%` : "Baixar e adicionar"}</Button>
              <p className="text-[11px] text-muted-foreground">Usa somente a internet deste computador.</p>
            </div>
          </EditorToolPanel>}

          {modulo === 'overlay' && info?.localInstallation && <EditorToolPanel id="cortes" title="Cortes inteligentes" icon={Scissors} open={openTool==='cortes'} onOpen={setOpenTool} status={busy==='cortes'&&overlay?.cutProgress?<span className="font-mono text-[10px] text-primary">{overlay.cutProgress.progresso}%</span>:undefined}>
            <div className="space-y-3">
              <Button variant="outline" size="sm" disabled={!!busy || recording || sending || editor.tracks.some(t => t.tipo !== 'video' && t.tipo !== 'efeitos' && t.clips.length > 0)} onClick={() => void intelligentCuts()}>{busy === 'cortes' ? <Loader2 className="animate-spin" /> : <Scissors />}Iniciar cortes inteligentes</Button>
              <p className="text-xs text-muted-foreground">A IA pode reorganizar ideias completas para formar início, meio e fim. Depois, você ainda pode mover os trechos na linha do tempo.</p>
              {overlay?.cutProgress && <AutoCutStatus embedded progress={overlay.cutProgress} {...(busy === 'cortes' && overlay.cortesAutomaticos ? { onStop: () => cutController.current?.abort() } : {})} />}
            </div>
          </EditorToolPanel>}

          <section className="rounded-lg border border-border bg-card p-3 text-xs text-muted-foreground">
            <h3 className="font-semibold text-foreground">Renderização final</h3>
            <p className="mt-2">O MP4 inclui o vídeo, os overlays, os cortes, o som original e todas as camadas ativas. Volume, graves e agudos são aplicados no servidor.</p>
          </section>
        </aside>
      </div>
    </AppShell>
  );
}
function DownloadYoutubeIcon(){return <Youtube/>;}
