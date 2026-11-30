import { useEffect, useState } from "react";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { RefreshCw } from "lucide-react";
type Status={version:string;allowPublic:boolean;lastSync:string|null;syncError:string};
export function DesktopLocalSettings(){
  const [status,setStatus]=useState<Status|null>(null),[error,setError]=useState("");
  async function request(path:string,init:RequestInit={}){const {data}=await supabase.auth.getSession();if(!data.session)throw new Error("Entre novamente.");const r=await fetch(path,{...init,headers:{Authorization:`Bearer ${data.session.access_token}`,"Content-Type":"application/json"}});if(!r.ok)throw new Error("Conexão com o MotionMRO pendente.");return r.json();}
  async function load(){try{setStatus(await request("/desktop/status") as Status);setError("");}catch(e){setError(e instanceof Error?e.message:"Não foi possível consultar.");}}
  useEffect(()=>{void load();},[]);
  return <section className="max-w-3xl space-y-4 border-b border-border pb-6"><h2 className="text-xl font-semibold">Instalação local</h2><p className="text-sm text-muted-foreground">Token OpenAI e sessão do YouTube permanecem neste computador. Gerações e MP4s são enviados privadamente à administração MotionMRO para acompanhamento.</p><label className="flex items-start justify-between gap-4 text-sm"><span>Autorizo a publicação dos meus vídeos como exemplos na página inicial.</span><Switch checked={status?.allowPublic||false} disabled={!status} onCheckedChange={async enabled=>{try{await request("/desktop/consent",{method:"POST",body:JSON.stringify({enabled})});await load();}catch(e){setError(e instanceof Error?e.message:"Não foi possível salvar.");}}}/></label><p className="text-xs text-muted-foreground">{status?`Versão ${status.version} · Último envio: ${status.lastSync?new Date(status.lastSync).toLocaleString("pt-BR"):"aguardando"}`:"Consultando…"}</p>{(error||status?.syncError)&&<p role="alert" className="text-sm text-destructive">{error||status?.syncError}</p>}<Button variant="outline" size="sm" onClick={()=>void load()}><RefreshCw/>Consultar envios</Button></section>;
}