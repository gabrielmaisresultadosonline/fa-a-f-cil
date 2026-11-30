import { useEffect, useState } from "react";
import { Play } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { resolveRenderBase } from "@/lib/settings";

interface Item { id: string; kind: string; width: number; height: number; duration: number; url?:string }

/** Vídeos renderizados por clientes e não ocultados no Admin, servidos pelo servidor de renderização. */
export function ShowcaseGallery() {
  const [items, setItems] = useState<Item[]>([]);
  const [base, setBase] = useState("");
  const [failed, setFailed] = useState<Set<string>>(new Set());
  useEffect(() => {
    let alive = true;
    void (async () => {
      const { data } = await supabase.from("app_settings").select("render_url").maybeSingle();
      const b = resolveRenderBase(data?.render_url || undefined);
      const [r,local] = await Promise.all([fetch(`${b}/showcase`).catch(() => null),fetch("/api/public/desktop-showcase").catch(()=>null)]);
      if (!alive) return;
      const remoteItems=r?.ok?await r.json() as Item[]:[];
      const localItems=local?.ok?await local.json() as Item[]:[];
      setBase(b); setItems([...remoteItems,...localItems]);
    })();
    return () => { alive = false; };
  }, []);
  const visible = items.filter((i) => !failed.has(i.id));
  if (!visible.length) return null;
  return <section className="public-wrap py-16 md:py-24" aria-labelledby="showcase-title">
    <p className="public-eyebrow"><Play className="size-3" />Feito com MotionMRO</p>
    <h2 id="showcase-title" className="mt-5 text-3xl font-semibold sm:text-4xl">Vídeos criados pelos nossos clientes</h2>
    <div className="mt-10 columns-1 gap-4 sm:columns-2 lg:columns-3">
      {visible.map((v) => <figure key={v.id} className="mb-4 break-inside-avoid overflow-hidden rounded-xl border border-border bg-card">
        <video src={v.url||`${base}/showcase/${v.id}.mp4`} style={{ aspectRatio: `${v.width} / ${v.height}` }} className="block w-full bg-background object-cover" muted loop playsInline controls preload="metadata"
          onError={() => setFailed((s) => new Set(s).add(v.id))} />
        <figcaption className="px-3 py-2 text-xs text-muted-foreground">{v.kind === "overlay" ? "Video Overlay" : "Motion IA"} · {Math.round(Number(v.duration))}s</figcaption>
      </figure>)}
    </div>
  </section>;
}
