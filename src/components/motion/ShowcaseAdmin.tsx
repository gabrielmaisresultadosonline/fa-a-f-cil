import { useEffect, useState } from "react";
import { Eye, EyeOff, Trash2, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { getStudioSettings, resolveRenderBase } from "@/lib/settings";
import { renderFetch } from "@/lib/renderAuth";

interface Row { id: string; kind: string; width: number; height: number; duration: number; hidden: boolean; created_at: string; user_id: string; profiles: { name: string; email: string } | null }

export function ShowcaseAdmin() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [busy, setBusy] = useState("");
  const base = resolveRenderBase(getStudioSettings().servidor);
  async function load() {
    const { data, error } = await supabase.from("showcase_videos").select("id,kind,width,height,duration,hidden,created_at,user_id,profiles(name,email)").order("created_at", { ascending: false }).limit(200);
    if (error) { toast.error("Não foi possível carregar os vídeos de exemplo."); return; }
    setRows(data as unknown as Row[]);
  }
  useEffect(() => { void load(); }, []);
  async function toggle(r: Row) {
    setBusy(r.id);
    const { error } = await supabase.from("showcase_videos").update({ hidden: !r.hidden }).eq("id", r.id);
    setBusy(""); if (error) { toast.error("Não foi possível alterar."); return; }
    toast.success(r.hidden ? "Vídeo voltou para a página inicial." : "Vídeo ocultado da página inicial."); void load();
  }
  async function remove(r: Row) {
    if (!confirm("Remover este vídeo de exemplo definitivamente?")) return;
    setBusy(r.id);
    const { error } = await supabase.from("showcase_videos").delete().eq("id", r.id);
    if (!error) await renderFetch(`${base}/admin/showcase/${r.id}`, { method: "DELETE" }).catch(() => null);
    setBusy(""); if (error) { toast.error("Não foi possível remover."); return; }
    toast.success("Vídeo removido."); void load();
  }
  if (!rows) return <p className="text-sm text-muted-foreground">Carregando…</p>;
  return <section className="space-y-5">
    <div><h2 className="text-xl font-semibold">Vídeos de exemplo</h2><p className="mt-2 text-sm text-muted-foreground">Todo MP4 renderizado pelos clientes aparece na página inicial. Oculte ou remova os que não devem aparecer.</p></div>
    {!rows.length && <p className="text-sm text-muted-foreground">Nenhum vídeo renderizado ainda.</p>}
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {rows.map((r) => <article key={r.id} className="overflow-hidden rounded-xl border border-border bg-card">
        {r.hidden ? <div style={{ aspectRatio: `${r.width} / ${r.height}` }} className="grid max-h-80 w-full place-items-center bg-muted text-sm text-muted-foreground"><span className="flex items-center gap-2"><EyeOff className="size-4" />Oculto</span></div>
          : <video src={`${base}/showcase/${r.id}.mp4`} style={{ aspectRatio: `${r.width} / ${r.height}` }} className="block max-h-80 w-full bg-black object-contain" controls muted playsInline preload="metadata" />}
        <div className="space-y-3 p-3">
          <div className="min-w-0 text-xs text-muted-foreground"><p className="truncate font-medium text-foreground">{r.profiles?.name || r.profiles?.email || "Cliente"}</p><p>{r.kind === "overlay" ? "Overlay" : "Motion"} · {Math.round(Number(r.duration))}s · {new Date(r.created_at).toLocaleString("pt-BR")}</p></div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" disabled={busy === r.id} onClick={() => void toggle(r)}>{busy === r.id ? <Loader2 className="animate-spin" /> : r.hidden ? <Eye /> : <EyeOff />}{r.hidden ? "Mostrar" : "Ocultar"}</Button>
            <Button size="sm" variant="ghost" className="text-destructive" disabled={busy === r.id} onClick={() => void remove(r)}><Trash2 />Remover</Button>
          </div>
        </div>
      </article>)}
    </div>
  </section>;
}
