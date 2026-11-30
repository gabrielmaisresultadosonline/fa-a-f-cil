import { useEffect, useRef, useState, type Ref } from "react";
import type { Scene } from "@/lib/projects";
import { scheduleSons } from "@/lib/sfx";
import { prepareSceneHtml } from "@/lib/sceneLayout";

export function ScenePlayer({ scenes, width, height, start = 0, startOffset = 0, playing, onIndex, loopSingle, sfx = false, stageRef, noLoop, narration }: {
  scenes: Scene[]; width: number; height: number; start?: number; startOffset?: number; playing: boolean; onIndex?: (i: number) => void; loopSingle?: boolean;
  sfx?: boolean; stageRef?: Ref<HTMLDivElement>; noLoop?: boolean; narration?: Blob;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.3);
  const [i, setI] = useState(start);
  const [nonce, setNonce] = useState(0);
  useEffect(() => setI(start), [start]);
  useEffect(() => {
    const el = box.current; if (!el) return;
    const ro = new ResizeObserver(() => setScale(Math.min(el.clientWidth / width, el.clientHeight / height)));
    ro.observe(el); return () => ro.disconnect();
  }, [width, height]);
  const cur = scenes[i];
  const voice = useRef<HTMLAudioElement | null>(null);
  useEffect(() => {
    if (!narration) return;
    const audio = new Audio(URL.createObjectURL(narration)); voice.current = audio;
    return () => { audio.pause(); URL.revokeObjectURL(audio.src); voice.current = null; };
  }, [narration]);
  useEffect(() => {
    const audio = voice.current; if (!audio) return;
    if (!playing || loopSingle) { audio.pause(); return; }
    const at = scenes.slice(0, i).reduce((sum, scene) => sum + scene.duracao, 0) + startOffset;
    if (Math.abs(audio.currentTime - at) > 0.25) audio.currentTime = at;
    void audio.play().catch(() => {});
  }, [playing, loopSingle, i, nonce, scenes, startOffset]);
  useEffect(() => { onIndex?.(i); }, [i, onIndex]);
  useEffect(() => {
    if (!playing || !cur) return;
    const cancel = scheduleSons(cur.sons, sfx);
    const t = setTimeout(() => {
      if (loopSingle) setNonce((n) => n + 1);
      else if (noLoop && i === scenes.length - 1) return;
      else setI((x) => (x + 1) % scenes.length);
    }, Math.max(0.05, cur.duracao - startOffset) * 1000);
    return () => { clearTimeout(t); cancel(); };
  }, [playing, cur, scenes.length, loopSingle, nonce, i, sfx, noLoop, startOffset]);
  return (
    <div ref={box} className="relative grid h-full w-full place-items-center overflow-hidden rounded-lg bg-stage grid-lines">
      <div ref={stageRef} style={{ width: width * scale, height: height * scale }} className="relative overflow-hidden rounded-md shadow-glow">
        {cur?.html ? (
          <iframe key={`${cur.id}-${nonce}-${playing}`} title={cur.titulo} srcDoc={prepareSceneHtml(cur.html, width, height)} sandbox="allow-scripts"
            style={{ width, height, transform: `scale(${scale})`, transformOrigin: "0 0", border: 0 }} />
        ) : (
          <div className="grid h-full place-items-center bg-card text-sm text-muted-foreground">Cena ainda não programada</div>
        )}
      </div>
    </div>
  );
}
