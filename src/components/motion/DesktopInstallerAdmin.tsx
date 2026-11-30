import { useEffect, useState } from "react";
import { Download, Eye, Loader2, Monitor, RefreshCw, ChevronLeft, ChevronRight } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { desktopAdmin } from "@/lib/desktopAdmin.functions";
import { renderFetch } from "@/lib/renderAuth";
import { servidorUrl } from "@/lib/serverRender";

type Data=Awaited<ReturnType<typeof desktopAdmin>>;
type Item={label:string;html:string;rejected:string};
export function DesktopInstallerAdmin(){
  const [data,setData]=useState<Data|null>(null),[page,setPage]=useState(0),[error,setError]=useState(""),[busy,setBusy]=useState(false),[detail,setDetail]=useState<Data["detail"]>(null);
  async function load(){try{setData(await desktopAdmin({data:{action:"read",page}}));setError("");}catch(e){setError(e instanceof Error?e.message:"Não foi possível carregar.");}}
  useEffect(()=>{void load();},[page]);
  async function download(){setBusy(true);try{
    const r=await renderFetch(`${servidorUrl()}/admin/desktop-installer`);
    if(!r.ok)throw new Error("Não foi possível preparar o ZIP. Atualize o servidor de renderização.");
    const b=await r.blob(),url=URL.createObjectURL(b),a=document.createElement("a");a.href=url;a.download="MotionMRO-Windows.zip";a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);
  }catch(e){toast.error(e instanceof Error?e.message:"Erro ao baixar.");}finally{setBusy(false);}}
  return <section className="min-w-0 space-y-8">
    <header className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-6"><div><h2 className="flex items-center gap-2 text-xl font-semibold"><Monitor/>Instalador localhost</h2><p className="mt-2 text-sm text-muted-foreground">Windows 10/11 · INSTALAR.cmd · início automático ao entrar no Windows</p></div><Button disabled={busy} onClick={()=>void download()}>{busy?<Loader2 className="animate-spin"/>:<Download/>}Baixar ZIP Windows</Button></header>
    <p className="text-sm text-muted-foreground">Exige internet, virtualização e 20 GB livres. Pode pedir reinicialização. O cliente usa a conta MotionMRO e configura seu token OpenAI no Admin local. O ZIP acompanha o código instalado nesta VPS; ATUALIZAR baixa a versão atual sem apagar dados.</p>
    <p className="text-sm text-primary">Instalação Windows ainda aguardando validação em computador real.</p>
    {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
    <div className="flex items-center justify-between gap-3"><h3 className="text-lg font-semibold">Acesso dos clientes</h3><Button size="icon" variant="ghost" title="Atualizar instalações" aria-label="Atualizar instalações" onClick={()=>void load()}><RefreshCw/></Button></div>
    {!data&&!error&&<p className="flex gap-2 text-muted-foreground"><Loader2 className="animate-spin"/>Carregando…</p>}
    <ul className="divide-y divide-border">{data?.licenses.map(l=><li key={l.user_id} className="flex flex-wrap items-center justify-between gap-3 py-4"><div className="min-w-0"><b className="block break-words">{l.profiles?.name||l.profiles?.email}</b><p className="break-all text-xs text-muted-foreground">{l.profiles?.email}</p><p className="mt-1 text-xs text-muted-foreground">{data.installations.filter(i=>i.user_id===l.user_id).map(i=>`${i.version} · ${new Date(i.last_seen).toLocaleString("pt-BR")}`).join(" / ")||"Nenhuma instalação nesta página"}</p></div><label className="flex items-center gap-3 text-sm">{l.enabled?"Liberado":"Bloqueado"}<Switch checked={l.enabled} onCheckedChange={async enabled=>{try{await desktopAdmin({data:{action:"license",userId:l.user_id,enabled,page}});await load();}catch{toast.error("Não foi possível alterar o acesso.");}}}/></label></li>)}</ul>
    {data&&!data.licenses.length&&<p className="text-sm text-muted-foreground">Nenhum cliente vinculou uma instalação local.</p>}
    <h3 className="text-lg font-semibold">Gerações recebidas dos computadores</h3>
    <ul className="divide-y divide-border">{data?.generations.map(g=><li key={g.id} className="flex flex-wrap items-center justify-between gap-4 py-4"><div className="min-w-0"><b className="block break-words">{g.name||"Sem nome"}</b><p className="text-xs text-muted-foreground">{g.profiles?.name||g.profiles?.email} · {g.kind} · {g.video_path?"MP4 recebido":"HTML recebido"}</p><p className="mt-1 text-xs text-muted-foreground">{g.allow_public?"Cliente autorizou publicação":"Privado · publicação não autorizada"}</p></div><div className="flex flex-wrap items-center gap-3"><Button variant="outline" size="sm" onClick={async()=>{try{setDetail((await desktopAdmin({data:{action:"detail",id:g.id,page}})).detail);}catch{toast.error("Não foi possível abrir.");}}}><Eye/>Ver geração</Button><label className="flex items-center gap-2 text-sm">Na vitrine<Switch disabled={!g.allow_public||!g.video_path} checked={g.published} onCheckedChange={async enabled=>{try{await desktopAdmin({data:{action:"publish",id:g.id,enabled,page}});await load();}catch(e){toast.error(e instanceof Error?e.message:"Não foi possível publicar.");}}}/></label></div></li>)}</ul>
    {data&&!data.generations.length&&<p className="text-sm text-muted-foreground">Nenhuma geração local recebida.</p>}
    {detail&&<section className="space-y-4 border-t border-border pt-5"><div className="flex justify-between"><h3 className="font-semibold">Prévia da geração</h3><Button variant="ghost" size="sm" onClick={()=>setDetail(null)}>Fechar</Button></div>{detail.url&&<video controls preload="metadata" src={detail.url} className="max-h-96 w-full bg-background"/>}{(Array.isArray(detail.items)?detail.items:[]).map((item,index)=>{const i=item as Item;return <details key={index}><summary className="cursor-pointer py-2 text-sm">{i.label||`Cena ${index+1}`}</summary><iframe title={`Geração local ${index+1}`} sandbox="allow-scripts" srcDoc={i.html||i.rejected} className="aspect-video w-full border border-border bg-background"/><details className="mt-2"><summary className="cursor-pointer text-xs">Código</summary><pre className="max-h-80 overflow-auto whitespace-pre-wrap break-all text-xs">{i.html||i.rejected}</pre></details></details>;})}</section>}
    <div className="flex items-center justify-end gap-3"><Button variant="outline" size="icon" aria-label="Página anterior" disabled={!page} onClick={()=>setPage(page-1)}><ChevronLeft/></Button><span className="text-xs text-muted-foreground">Página {page+1}</span><Button variant="outline" size="icon" aria-label="Próxima página" disabled={!data||(page+1)*20>=data.count} onClick={()=>setPage(page+1)}><ChevronRight/></Button></div>
  </section>;
}