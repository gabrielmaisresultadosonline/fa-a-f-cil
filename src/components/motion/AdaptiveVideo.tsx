import { useEffect, useRef, useState } from "react";
import type { RefObject, VideoHTMLAttributes } from "react";
import type Hls from "hls.js";
import { tutorialAsset, tutorialStream } from "@/lib/tutorials";

type Level = { index: number; label: string };

/**
 * Plays an admin video in the quality the device and connection handle (like YouTube),
 * falling back to the original MP4 while the multi-quality version is not ready or cannot play.
 */
export function AdaptiveVideo({ file, cover, adaptive, autoPlay = false, className, videoRef, videoProps, showQuality = true }: { file: string; cover?: string | undefined; adaptive: boolean; autoPlay?: boolean; className?: string; videoRef?: RefObject<HTMLVideoElement | null>; videoProps?: VideoHTMLAttributes<HTMLVideoElement>; showQuality?: boolean }) {
  const internalRef = useRef<HTMLVideoElement>(null);
  const ref = videoRef ?? internalRef;
  const player = useRef<Hls | null>(null);
  const [levels, setLevels] = useState<Level[]>([]);
  const [level, setLevel] = useState(-1);

  useEffect(() => {
    const video = ref.current;
    if (!video) return undefined;
    const mp4 = tutorialAsset(file);
    let cancelled = false;
    setLevels([]);
    setLevel(-1);
    const useOriginal = () => { if (!cancelled && video.src !== mp4) video.src = mp4; };
    if (!adaptive) {
      video.src = mp4;
    } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
      // iPhone, iPad and Safari switch qualities on their own.
      video.addEventListener("error", useOriginal, { once: true });
      video.src = tutorialStream(file);
    } else {
      void import("hls.js").then(({ default: HlsPlayer }) => {
        if (cancelled) return;
        if (!HlsPlayer.isSupported()) return useOriginal();
        const hls = new HlsPlayer({ capLevelToPlayerSize: true });
        player.current = hls;
        hls.on(HlsPlayer.Events.MANIFEST_PARSED, (_event, data) => setLevels(data.levels.map((l, index) => ({ index, label: `${Math.min(l.width, l.height)}p` })).reverse()));
        hls.on(HlsPlayer.Events.ERROR, (_event, data) => {
          if (!data.fatal) return;
          hls.destroy();
          player.current = null;
          setLevels([]);
          useOriginal();
        });
        hls.loadSource(tutorialStream(file));
        hls.attachMedia(video);
      }).catch(useOriginal);
    }
    return () => {
      cancelled = true;
      video.removeEventListener("error", useOriginal);
      player.current?.destroy();
      player.current = null;
      video.removeAttribute("src");
      video.load();
    };
  }, [file, adaptive, ref]);

  return <div className="min-w-0">
    <video ref={ref} poster={cover ? tutorialAsset(cover) : undefined} controls autoPlay={autoPlay} playsInline className={className} {...videoProps} />
    {showQuality && levels.length > 1 && <label className="mt-2 flex items-center justify-end gap-2 text-xs text-muted-foreground">Qualidade
      <select value={level} onChange={(e) => { const next = Number(e.target.value); setLevel(next); if (player.current) player.current.currentLevel = next; }} className="h-8 rounded-md border border-input bg-background px-2 text-foreground">
        <option value={-1}>Automática</option>
        {levels.map((l) => <option key={l.index} value={l.index}>{l.label}</option>)}
      </select>
    </label>}
  </div>;
}
