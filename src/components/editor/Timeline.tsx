import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Waveform } from "./Waveform";
import { Music2, Video, Sparkles, X, Undo2, Combine, Unlink, Volume2, VolumeX, Waves, Mic2, AudioLines, CheckSquare2, Copy } from "lucide-react";
import { joinClip, splitClip, trimClipTo, updateTrack, type EditorClip, type EditorProject, type EditorTrack } from "@/lib/editor";
import { Button } from "@/components/ui/button";
import { joinVideo, splitVideo, trimVideo } from "@/lib/videoEdits";
import { moveClipsBy } from "@/lib/editorSelection";
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuTrigger } from "@/components/ui/context-menu";
import { toast } from "sonner";
import type { Overlay } from "@/lib/overlays";

interface DragState {
  id: string;
  mode: "move" | "inicio" | "fim";
  x: number;
  clip: EditorClip;
  project: EditorProject;
  selectedIds: string[];
  started: boolean;
}
interface MarqueeState {
  startX: number;
  startY: number;
  currentX: number;
  currentY: number;
  trackId: string;
  baseIds: string[];
  additive: boolean;
  active: boolean;
}

const icons = { video: Video, efeitos: Waves, musica: Music2, gravacao: Mic2, audio: AudioLines };

export function Timeline({ project, time, px, tool, selectedClip, selectedClips = [], selectedTrack, onSelectClips, onSelectTrack, onSeek, onChange, peaks = {}, disabled = false, overlays, onRemoveOverlay, onOpenOverlay, onOpenTransition, onUndo, onDuplicate, canUndo = false, onSplitAudio, audioSeparated = false }: {
  onUndo?: () => void;
  onDuplicate?: () => void;
  canUndo?: boolean;
  onSplitAudio?: () => void;
  audioSeparated?: boolean;
  overlays?: Overlay[];
  onRemoveOverlay?: (id: string) => void;
  onOpenOverlay?: (id: string) => void;
  onOpenTransition?: (clipId: string, edge: "entrada" | "saida") => void;
  disabled?: boolean;
  selectedClips?: string[];
  peaks?: Record<string, Float32Array>;
  project: EditorProject;
  time: number;
  px: number;
  tool: "select" | "cut";
  selectedClip: string | undefined;
  selectedTrack: string | undefined;
  onSelectClips: (ids: string[], trackId?: string) => void;
  onSelectTrack: (id: string) => void;
  onSeek: (time: number) => void;
  onChange: (project: EditorProject, kind?: "drag" | "step") => void;
}) {
  const drag = useRef<DragState | null>(null);
  const marqueeRef = useRef<MarqueeState | null>(null);
  const selectionArea = useRef<HTMLDivElement>(null);
  const [marquee, setMarquee] = useState<MarqueeState | null>(null);
  const contentEnd = Math.max(project.duracao, ...project.tracks.flatMap((t) => t.clips.map((c) => c.inicio + c.duracao)));
  const laneWidth = Math.max(420, contentEnd * px);
  const step = project.duracao <= 15 ? 1 : project.duracao <= 60 ? 5 : project.duracao <= 180 ? 15 : 60;
  const marks = Array.from({ length: Math.floor(project.duracao / step) + 1 }, (_, i) => i * step);
  const currentIds = selectedClips.length ? selectedClips : selectedClip ? [selectedClip] : [];

  function selectionFor(clip: EditorClip, multiple: boolean) {
    if (multiple) return currentIds.includes(clip.id) ? currentIds.filter((id) => id !== clip.id) : [...currentIds, clip.id];
    return currentIds.includes(clip.id) ? currentIds : [clip.id];
  }

  function down(e: ReactPointerEvent<HTMLElement>, track: EditorTrack, clip: EditorClip, mode: DragState["mode"]) {
    e.stopPropagation();
    if (disabled) return;
    const multiple = e.ctrlKey || e.metaKey || e.shiftKey;
    const ids = selectionFor(clip, multiple);
    if (e.button !== 0) {
      if (!currentIds.includes(clip.id)) onSelectClips([clip.id], track.id);
      return;
    }
    onSelectClips(ids, track.id);
    if (multiple) return;
    const isVideo = track.tipo === "video";
    if (tool === "cut" && mode === "move") {
      const rect = e.currentTarget.getBoundingClientRect();
      onChange((isVideo ? splitVideo : splitClip)(project, clip.id, clip.inicio + (e.clientX - rect.left) / px));
      return;
    }
    if (isVideo && mode === "move") return;
    drag.current = { id: clip.id, mode, x: e.clientX, clip: { ...clip }, project, selectedIds: ids, started: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function move(e: ReactPointerEvent<HTMLElement>) {
    const current = drag.current;
    if (!current) return;
    // A plain click only selects; editing starts after a deliberate 4px drag.
    if (!current.started && Math.abs(e.clientX - current.x) < 4) return;
    current.started = true;
    const delta = (e.clientX - current.x) / px;
    if (current.mode === "move") {
      onChange(moveClipsBy(current.project, current.selectedIds, delta), "drag");
      return;
    }
    const isVideo = project.tracks.some((track) => track.tipo === "video" && track.clips.some((clip) => clip.id === current.id));
    const baseline = isVideo
      ? { ...current.project, tracks: current.project.tracks.map((track) => ({ ...track, clips: track.clips.map((clip) => clip.id === current.id ? current.clip : clip) })) }
      : current.project;
    onChange((isVideo ? trimVideo : trimClipTo)(baseline, current.id, current.mode, (current.mode === "inicio" ? current.clip.inicio : current.clip.inicio + current.clip.duracao) + delta), "drag");
  }

  function up(e: ReactPointerEvent<HTMLElement>) {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    drag.current = null;
  }

  function marqueeSelection(current: MarqueeState) {
    const area = selectionArea.current?.getBoundingClientRect();
    if (!area) return current.baseIds;
    const left = area.left + Math.min(current.startX, current.currentX);
    const right = area.left + Math.max(current.startX, current.currentX);
    const top = area.top + Math.min(current.startY, current.currentY);
    const bottom = area.top + Math.max(current.startY, current.currentY);
    const matches = Array.from(selectionArea.current?.querySelectorAll<HTMLElement>("[data-clip-id]") ?? [])
      .filter((element) => {
        const rect = element.getBoundingClientRect();
        return rect.left <= right && rect.right >= left && rect.top <= bottom && rect.bottom >= top;
      })
      .map((element) => element.dataset["clipId"])
      .filter((id): id is string => !!id);
    return current.additive ? [...current.baseIds, ...matches.filter((id) => !current.baseIds.includes(id))] : matches;
  }

  function startMarquee(e: ReactPointerEvent<HTMLDivElement>, track: EditorTrack) {
    if (disabled || tool !== "select" || e.button !== 0 || e.target !== e.currentTarget) return;
    const area = selectionArea.current?.getBoundingClientRect();
    if (!area) return;
    e.preventDefault();
    const current: MarqueeState = {
      startX: e.clientX - area.left,
      startY: e.clientY - area.top,
      currentX: e.clientX - area.left,
      currentY: e.clientY - area.top,
      trackId: track.id,
      baseIds: currentIds,
      additive: e.ctrlKey || e.metaKey || e.shiftKey,
      active: false,
    };
    marqueeRef.current = current;
    setMarquee(current);
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function moveMarquee(e: ReactPointerEvent<HTMLDivElement>) {
    const current = marqueeRef.current;
    const area = selectionArea.current?.getBoundingClientRect();
    if (!current || !area) return;
    current.currentX = e.clientX - area.left;
    current.currentY = e.clientY - area.top;
    if (!current.active && Math.hypot(current.currentX - current.startX, current.currentY - current.startY) < 4) return;
    current.active = true;
    setMarquee({ ...current });
    onSelectClips(marqueeSelection(current));
  }

  function endMarquee(e: ReactPointerEvent<HTMLDivElement>) {
    const current = marqueeRef.current;
    if (!current) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    if (current.active) onSelectClips(marqueeSelection(current));
    else {
      onSelectTrack(current.trackId);
      onSelectClips([]);
    }
    marqueeRef.current = null;
    setMarquee(null);
  }

  function clipButton(track: EditorTrack, clip: EditorClip) {
    const active = currentIds.includes(clip.id);
    const isVideo = track.tipo === "video";
    const join = (direction: "anterior" | "proximo") => {
      try {
        onChange((isVideo ? joinVideo : joinClip)(project, clip.id, direction));
        toast.success("Recorte desfeito: trechos juntados.");
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Não foi possível juntar.");
      }
    };
    return (
      <ContextMenu key={clip.id}>
        <ContextMenuTrigger asChild disabled={disabled}>
          <button
            disabled={disabled}
            type="button"
            data-clip-id={clip.id}
            aria-label={`${clip.nome}, ${clip.inicio.toFixed(1)} a ${(clip.inicio + clip.duracao).toFixed(1)} segundos`}
            aria-pressed={active}
            onPointerDown={(e) => down(e, track, clip, "move")}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={up}
            onClick={(e) => e.stopPropagation()}
            onDoubleClick={(e) => { if (!isVideo || !onOpenTransition || disabled) return; const r = e.currentTarget.getBoundingClientRect(); onOpenTransition(clip.id, e.clientX - r.left > r.width / 2 ? "saida" : "entrada"); }}
            title={isVideo && onOpenTransition ? "Clique duas vezes no início ou no final para animar" : undefined}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onSelectClips(selectionFor(clip, e.ctrlKey || e.metaKey || e.shiftKey), track.id);
              }
            }}
            data-selected={active}
            className={`group absolute inset-y-2 min-w-3 touch-none overflow-hidden rounded-md border bg-secondary text-left text-[11px] shadow-sm outline-none data-[selected=true]:border-primary data-[selected=true]:bg-primary/15 data-[selected=true]:ring-1 data-[selected=true]:ring-primary ${tool === "cut" ? "cursor-crosshair" : "cursor-grab active:cursor-grabbing"}`}
            style={{ left: clip.inicio * px, width: Math.max(12, clip.duracao * px) }}
          >
            {peaks[`${clip.assetId}:${clip.stem ?? "original"}`] ? <span className="pointer-events-none absolute inset-0 flex text-primary/60">{(clip.videoParts ?? [{ offset: clip.offset, duration: clip.duracao, speed: 1 }]).map((part, index) => <span key={index} className="relative h-full shrink-0" style={{ width: `${(part.duration / part.speed / Math.max(0.001, clip.duracao)) * 100}%` }}><Waveform peaks={peaks[`${clip.assetId}:${clip.stem ?? "original"}`]} total={clip.sourceDuration} from={part.offset} to={part.offset + part.duration} /></span>)}</span> : <span className="pointer-events-none absolute inset-0 opacity-40" style={{ backgroundImage: "repeating-linear-gradient(90deg, var(--primary) 0 2px, transparent 2px 8px)" }} />}
            <span className="relative block truncate px-4 font-medium text-foreground">{clip.nome}</span>
            <span className="relative block truncate px-4 font-mono text-[9px] text-muted-foreground">{clip.duracao.toFixed(1)}s · {Math.round(clip.volume * track.volume * 100)}%</span>
            {clip.transicaoEntrada && <span aria-hidden className="pointer-events-none absolute inset-y-0 left-0 w-4 bg-linear-to-r from-primary/70 to-transparent" />}
            {clip.transicaoSaida && <span aria-hidden className="pointer-events-none absolute inset-y-0 right-0 w-4 bg-linear-to-l from-primary/70 to-transparent" />}
            <span role="button" tabIndex={0} aria-label={`Aparar início de ${clip.nome}`} onPointerDown={(e) => down(e, track, clip, "inicio")} onPointerMove={move} onPointerUp={up} className="absolute inset-y-0 left-0 z-10 w-3 cursor-ew-resize touch-none border-r border-primary/50 bg-primary/10 opacity-0 group-hover:opacity-100 group-focus:opacity-100" />
            <span role="button" tabIndex={0} aria-label={`Aparar fim de ${clip.nome}`} onPointerDown={(e) => down(e, track, clip, "fim")} onPointerMove={move} onPointerUp={up} className="absolute inset-y-0 right-0 z-10 w-3 cursor-ew-resize touch-none border-l border-primary/50 bg-primary/10 opacity-0 group-hover:opacity-100 group-focus:opacity-100" />
          </button>
        </ContextMenuTrigger>
        <ContextMenuContent className="w-60">
          {onDuplicate && <ContextMenuItem disabled={disabled} onSelect={onDuplicate}><Copy className="mr-2 h-4 w-4" />Duplicar seleção <span className="ml-auto text-[10px] text-muted-foreground">Ctrl+D</span></ContextMenuItem>}
          <ContextMenuItem onSelect={() => join("anterior")}><Undo2 className="mr-2 h-4 w-4" />Desfazer recorte (juntar com o anterior)</ContextMenuItem>
          <ContextMenuItem onSelect={() => join("proximo")}><Combine className="mr-2 h-4 w-4" />Juntar com o próximo trecho</ContextMenuItem>
          {isVideo && onSplitAudio && <><ContextMenuSeparator /><ContextMenuItem disabled={audioSeparated} onSelect={onSplitAudio}><Unlink className="mr-2 h-4 w-4" />{audioSeparated ? "Áudio já separado do vídeo" : "Separar áudio do vídeo"}</ContextMenuItem></>}
          {onUndo && <><ContextMenuSeparator /><ContextMenuItem disabled={!canUndo} onSelect={onUndo}><Undo2 className="mr-2 h-4 w-4" />Desfazer última edição <span className="ml-auto text-[10px] text-muted-foreground">Ctrl+Z</span></ContextMenuItem></>}
        </ContextMenuContent>
      </ContextMenu>
    );
  }

  return (
    <div className="overflow-x-auto rounded-lg border border-border bg-card" aria-label="Linha do tempo do vídeo">
      <div className="min-w-max">
        <div className="flex h-9 border-b border-border">
          <div className="sticky left-0 z-20 flex w-36 shrink-0 items-center border-r border-border bg-card px-3 font-mono text-[10px] uppercase tracking-widest text-muted-foreground sm:w-44">Camadas</div>
          <div className="relative h-full cursor-crosshair bg-background/50" style={{ width: laneWidth }} onPointerDown={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            onSeek(Math.max(0, Math.min(project.duracao, (e.clientX - rect.left) / px)));
          }}>
            {marks.map((mark) => <span key={mark} className="pointer-events-none absolute top-0 h-full border-l border-border pl-1 pt-1 font-mono text-[9px] text-muted-foreground" style={{ left: mark * px }}>{mark}s</span>)}
            <span className="pointer-events-none absolute -bottom-1 top-0 z-30 w-px bg-primary" style={{ left: time * px }}><span className="absolute -left-1.5 top-0 h-2.5 w-3 rounded-sm bg-primary" /></span>
          </div>
        </div>
        {overlays && overlays.length > 0 && <div className="flex h-16 border-b border-border" aria-label="Camada de overlays">
          <div className="sticky left-0 z-20 flex w-36 shrink-0 items-center gap-2 border-r border-border bg-card px-2 sm:w-44 sm:px-3">
            <Sparkles className="h-4 w-4 shrink-0 text-primary" /><span className="min-w-0"><span className="block truncate text-xs font-medium">Overlays</span><span className="block text-[10px] text-muted-foreground">{overlays.filter((overlay) => overlay.html).length === overlays.length ? `${overlays.length} overlay(s)` : `${overlays.filter((overlay) => overlay.html).length}/${overlays.length} prontos`}</span></span>
          </div>
          <div className="relative bg-background/40" style={{ width: laneWidth }}>
            {overlays.map((overlay, index) => {
              const label = overlay.texto || overlay.tipo || `Overlay ${index + 1}`;
              const ready = !!overlay.html;
              return <div key={overlay.id} title={ready ? label : `${label} — ainda sendo criado`} data-ready={ready} className="group absolute inset-y-2 flex min-w-3 items-center overflow-hidden rounded-md border text-[11px] data-[ready=true]:border-primary/50 data-[ready=true]:bg-primary/15 data-[ready=false]:border-dashed data-[ready=false]:border-muted-foreground/40 data-[ready=false]:bg-muted/40 data-[ready=false]:text-muted-foreground" style={{ left: overlay.inicio * px, width: Math.max(12, (overlay.fim - overlay.inicio) * px) }}>
                <button type="button" className="min-w-0 flex-1 truncate px-2 text-left font-medium text-current" title="Clique duas vezes para ver e regenerar" onClick={() => onSeek(overlay.inicio)} onDoubleClick={() => onOpenOverlay?.(overlay.id)}>{ready ? label : `⏳ ${label}`}</button>
                {onRemoveOverlay && <button type="button" disabled={disabled} aria-label={`Excluir overlay ${label}`} onClick={() => onRemoveOverlay(overlay.id)} className="mr-1 shrink-0 rounded p-0.5 text-muted-foreground hover:bg-destructive/15 hover:text-destructive disabled:opacity-40"><X className="h-3.5 w-3.5" /></button>}
              </div>;
            })}
            <span className="pointer-events-none absolute inset-y-0 z-30 w-px bg-primary/80" style={{ left: time * px }} />
          </div>
        </div>}
        <div ref={selectionArea} className="relative">
          {project.tracks.map((track) => {
            const Icon = icons[track.tipo];
            const trackClipIds = track.clips.map((clip) => clip.id);
            const allSelected = !!trackClipIds.length && trackClipIds.every((id) => currentIds.includes(id));
            return (
              <div key={track.id} className="flex h-20 border-b border-border last:border-0" data-selected={selectedTrack === track.id}>
                <div className="sticky left-0 z-20 flex w-36 shrink-0 items-center gap-1 border-r border-border bg-card px-2 sm:w-44 sm:px-3 data-[selected=true]:bg-secondary" data-selected={selectedTrack === track.id}>
                  <button className="flex min-w-0 flex-1 items-center gap-2 text-left" onClick={() => { onSelectTrack(track.id); onSelectClips([]); }}>
                    <Icon className="h-4 w-4 shrink-0 text-primary" /><span className="min-w-0"><span className="block truncate text-xs font-medium">{track.nome}</span><span className="block text-[10px] text-muted-foreground">{track.tipo === "video" ? "imagem + som original" : `${track.clips.length} clipe(s)`}</span></span>
                  </button>
                  <button type="button" disabled={disabled || !trackClipIds.length} aria-label={`Selecionar camada inteira ${track.nome}`} aria-pressed={allSelected} title="Selecionar todos os trechos desta camada" data-on={allSelected} onClick={(e) => { e.stopPropagation(); onSelectTrack(track.id); onSelectClips(trackClipIds, track.id); }} className="shrink-0 rounded p-1.5 text-muted-foreground hover:bg-secondary hover:text-primary disabled:opacity-30 data-[on=true]:bg-primary/15 data-[on=true]:text-primary"><CheckSquare2 className="h-4 w-4" /></button>
                  <button type="button" aria-label={track.mudo ? `Ativar ${track.nome}` : `Silenciar ${track.nome}`} onClick={() => onChange(updateTrack(project, track.id, { mudo: !track.mudo }))} className="shrink-0 rounded p-1.5 text-muted-foreground hover:bg-secondary hover:text-primary">{track.mudo ? <VolumeX className="h-4 w-4 text-destructive" /> : <Volume2 className="h-4 w-4" />}</button>
                </div>
                <div className={`relative bg-background/40 ${tool === "select" ? "touch-none" : ""}`} style={{ width: laneWidth }} onPointerDown={(e) => startMarquee(e, track)} onPointerMove={moveMarquee} onPointerUp={endMarquee} onPointerCancel={endMarquee}>
                  {track.originalVideo && <Button variant="secondary" className="absolute inset-y-2 left-0 h-auto justify-start text-muted-foreground" style={{ width: Math.max(12, project.duracao * px) }} onClick={() => onChange({ ...project, tracks: project.tracks.map((item) => item.id === track.id ? { ...item, oculto: !item.oculto, mudo: !item.oculto } : item) })}><Video />{track.oculto ? "Original oculto e mudo · ouvir original" : "Original ativo · voltar ao editado"}</Button>}
                  {track.tipo === "video" && !track.originalVideo && !track.clips.length && <button onClick={() => { onSelectTrack(track.id); onSelectClips([]); }} className="absolute inset-y-2 left-0 flex items-center overflow-hidden rounded-md border border-primary/40 bg-primary/10 px-3 text-xs font-medium text-primary" style={{ width: Math.max(12, project.duracao * px) }}><Video className="mr-2 h-4 w-4 shrink-0" /><span className="truncate">Vídeo criado · {project.duracao.toFixed(1)}s</span></button>}
                  {track.clips.map((clip) => clipButton(track, clip))}
                  {!track.clips.length && track.tipo !== "video" && <span className="pointer-events-none absolute left-3 top-7 text-xs text-muted-foreground">Arraste ou adicione um áudio</span>}
                  <span className="pointer-events-none absolute inset-y-0 z-30 w-px bg-primary/80" style={{ left: time * px }} />
                </div>
              </div>
            );
          })}
          {marquee?.active && <div aria-hidden="true" className="pointer-events-none absolute z-10 rounded-sm border border-primary bg-primary/15" style={{ left: Math.min(marquee.startX, marquee.currentX), top: Math.min(marquee.startY, marquee.currentY), width: Math.abs(marquee.currentX - marquee.startX), height: Math.abs(marquee.currentY - marquee.startY) }} />}
        </div>
      </div>
    </div>
  );
}
