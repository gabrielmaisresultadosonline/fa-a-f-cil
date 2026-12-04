import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { UserRound, Clock, HardDrive, Film, Sparkles, Trash2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { AppShell } from "@/components/motion/AppShell";
import { useAccount } from "@/components/motion/AccountProvider";
import { Button } from "@/components/ui/button";
import { DesktopLocalSettings } from "@/components/motion/DesktopLocalSettings";
import { FaceReferenceSettings } from "@/components/motion/FaceReference";
import { desktopRequest, type DesktopProfile } from "@/lib/desktopClient";
import { pageHead } from "@/lib/head";
export const Route=createFileRoute("/_authenticated/perfil")({head:()=>pageHead("Perfil local","Validade do acesso, produções e armazenamento privado do seu MotionMRO no computador."),component:Profile});
const bytes=(n:number)=>n>=1073741824?`${(n/1073741824).toFixed(2)} GB`:`${(n/1048576).toFixed(1)} MB`;
const duration=(n:number|null)=>n===null?"Sem medição":`${Math.floor(n/60000)} min ${Math.round((n%60000)/1000)} s`;
function Profile(){
  const {info}=useAccount();const [data,setData]=useState<DesktopProfile|null>(null),[error,setError]=useState(""),[busy,setBusy]=useState(false);
  async function load(){setBusy(true);try{setData(await desktopRequest<DesktopProfile>("/desktop/profile"));setError("");}catch(e){setError(e instanceof Error?e.message:"Não foi possível consultar.");}finally{setBusy(false);}}
  useEffect(()=>{if(info?.localInstallation)void load();},[info?.localInstallation]);
  async function clean(){if(!confirm("Remover do PC os MP4s concluídos já enviados ao domínio? Projetos, áudios e vídeos originais serão preservados."))return;setBusy(true);try{const r=await desktopRequest<{freedBytes:number}>("/desktop/cleanup",{method:"POST"});toast.success(`${bytes(r.freedBytes)} liberados.`);await load();}catch(e){setError(e instanceof Error?e.message:"Não foi possível limpar.");setBusy(false);}}
  return <AppShell title="Perfil" actions={info?.localInstallation?<Button variant="outline" size="icon" aria-label="Atualizar perfil" disabled={busy} onClick={()=>void load()}><RefreshCw className={busy?"animate-spin":""}/></Button>:null}>
    {!info?.localInstallation?<p className="text-muted-foreground">Disponível no MotionMRO instalado no computador.</p>:<div className="max-w-5xl space-y-8">
      <section className="border-b border-border pb-6"><UserRound className="mb-3 text-primary"/><h2 className="break-words text-2xl font-semibold">{data?.name||info.profile.name}</h2><p className="mt-2 break-all text-sm text-muted-foreground">{info.profile.email}</p><p className="mt-3 text-accent">{data?(data.expiresAt?`Acesso válido até ${new Date(data.expiresAt).toLocaleString("pt-BR")}`:"Acesso sem vencimento"):"Consultando validade…"}</p></section>
      {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
      <section className="grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-4">{[{label:"Vídeos gerados",value:data?.generated,icon:Sparkles},{label:"MP4s renderizados",value:data?.rendered,icon:Film},{label:"Média de geração",value:data?duration(data.generationMs):null,icon:Clock},{label:"Média de renderização",value:data?duration(data.renderMs):null,icon:Clock}].map(item=><div key={item.label} className="border-t border-border py-4"><item.icon className="mb-3 h-5 w-5 text-accent"/><p className="text-sm text-muted-foreground">{item.label}</p><p className="mt-2 text-xl font-semibold">{item.value??"—"}</p></div>)}</section>
      <section className="space-y-4 border-t border-border pt-6"><h2 className="flex items-center gap-2 text-xl font-semibold"><HardDrive/>Armazenamento no PC</h2><dl className="grid gap-4 sm:grid-cols-3"><div><dt className="text-sm text-muted-foreground">Arquivos desta conta</dt><dd className="mt-1 font-semibold">{data?bytes(data.storageBytes):"—"}</dd></div><div><dt className="text-sm text-muted-foreground">MP4s que podem ser limpos</dt><dd className="mt-1 text-primary">{data?bytes(data.reclaimableBytes):"—"}</dd></div><div><dt className="text-sm text-muted-foreground">Livre no disco</dt><dd className="mt-1 font-semibold">{data?.freeBytes!=null?bytes(data.freeBytes):"—"}</dd></div></dl><Button variant="outline" disabled={busy||!data?.reclaimableBytes} onClick={()=>void clean()}><Trash2/>Limpar MP4s já enviados</Button></section>
      <FaceReferenceSettings/>
      <DesktopLocalSettings/>
    </div>}
  </AppShell>;
}