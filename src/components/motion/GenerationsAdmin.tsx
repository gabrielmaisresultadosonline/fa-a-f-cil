import { useEffect, useState } from "react";
import { Code2, Eye, Copy, Loader2, ChevronLeft, ChevronRight } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { adminGenerations, adminGenerationHtml } from "@/lib/saas.functions";

type List = Awaited<ReturnType<typeof adminGenerations>>;
type Detail = Awaited<ReturnType<typeof adminGenerationHtml>>;

export function GenerationsAdmin() {
  const [page, setPage] = useState(0);
  const [list, setList] = useState<List | null>(null);
  const [open, setOpen] = useState<string>("");
  const [detail, setDetail] = useState<Detail | null>(null);
  const [loading, setLoading] = useState(false);
  const [code, setCode] = useState<Record<string, boolean>>({});
  useEffect(() => { adminGenerations({ data: { page } }).then(setList).catch((e) => toast.error(e instanceof Error ? e.message : "Erro ao carregar.")); }, [page]);
  async function view(id: string) {
    if (open === id) { setOpen(""); return; }
    setOpen(id); setDetail(null); setLoading(true);
    try { setDetail(await adminGenerationHtml({ data: { id } })); } catch (e) { toast.error(e instanceof Error ? e.message : "Erro ao abrir."); } finally { setLoading(false); }
  }
  if (!list) return <p className="flex gap-2 text-muted-foreground"><Loader2 className="animate-spin" />Carregando gerações…</p>;
  return <section>
    <h2 className="text-xl font-semibold">Gerações de todos os clientes</h2>
    <p className="mt-2 text-sm text-muted-foreground">Veja o HTML criado em cada projeto, mesmo sem ter sido renderizado.</p>
    <ul className="mt-5 space-y-3">{list.rows.map((r) => <li key={r.id} className="rounded-lg border border-border bg-card p-4">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <div className="min-w-0"><p className="truncate font-medium">{r.name || "Sem nome"}</p><p className="truncate text-xs text-muted-foreground">{r.kind === "overlay" ? "Video Overlay" : "Motion"} · {r.customer || r.email || "Cliente"} · {new Date(r.updated_at).toLocaleString("pt-BR")}</p></div>
        <Button variant="outline" size="sm" onClick={() => void view(r.id)}><Eye />{open === r.id ? "Fechar" : "Ver HTML"}</Button>
      </div>
      {open === r.id && <div className="mt-4 space-y-4">
        {loading && <p className="flex gap-2 text-sm text-muted-foreground"><Loader2 className="animate-spin" />Abrindo…</p>}
        {detail && detail.items.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma cena gerada neste projeto.</p>}
        {detail?.items.map((it, i) => { const html = it.html || it.rejected; const key = `${r.id}-${i}`; return <div key={key} className="rounded-md border border-border p-3">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
            <p className="min-w-0 truncate text-sm font-medium">#{i + 1} · {it.label} {it.duration ? `· ${it.duration.toFixed(1)}s` : ""} {!it.html && it.rejected && <span className="text-destructive">(rejeitado)</span>}</p>
            {html && <div className="flex shrink-0 gap-1"><Button size="sm" variant="ghost" onClick={() => setCode((c) => ({ ...c, [key]: !c[key] }))}><Code2 />Código</Button><Button size="sm" variant="ghost" onClick={() => { void navigator.clipboard.writeText(html); toast.success("HTML copiado."); }}><Copy />Copiar</Button></div>}
          </div>
          {!html ? <p className="mt-2 text-xs text-muted-foreground">Ainda não gerado.</p> : code[key]
            ? <pre className="mt-3 max-h-96 overflow-auto rounded bg-background p-3 text-xs whitespace-pre-wrap break-all">{html}</pre>
            : <iframe title={`Prévia ${i + 1}`} sandbox="allow-scripts" srcDoc={html} className="mt-3 aspect-video w-full rounded bg-black" />}
        </div>; })}
      </div>}
    </li>)}</ul>
    <div className="mt-5 flex items-center gap-3"><Button variant="outline" size="sm" disabled={page === 0} onClick={() => setPage(page - 1)}><ChevronLeft /></Button><span className="text-sm text-muted-foreground">Página {page + 1}</span><Button variant="outline" size="sm" disabled={(page + 1) * 30 >= list.count} onClick={() => setPage(page + 1)}><ChevronRight /></Button></div>
  </section>;
}
