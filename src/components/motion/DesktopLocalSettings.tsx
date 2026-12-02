import { useEffect, useState } from "react";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { RefreshCw } from "lucide-react";
import { AutoContinueControl } from './AutoContinueControl';
import { useAutoContinuePreference } from '@/hooks/use-auto-continue';
type Status={version:string;allowPublic:boolean;lastSync:string|null;syncError:string};
export function DesktopLocalSettings(){
  const retry = useAutoContinuePreference();
  const [status,setStatus]=useState<Status|null>(null),[error,setError]=useState("");
  async function request(path:string,init:RequestInit={}){const {data}=await supabase.auth.getSession();if(!data.session)throw new Error("Entre novamente.");const r=await fetch(path,{...init,headers:{Authorization:`Bearer ${data.session.access_token}`,"Content-Type":"application/json"}});if(!r.ok)throw new Error("Conexão com o MotionMRO pendente.");return r.json();}
  async function load(){try{setStatus(await request("/desktop/status") as Status);setError("");}catch(e){setError(e instanceof Error?e.message:"Não foi possível consultar.");}}
  useEffect(()=>{void load();},[]);
  return <><section className="max-w-3xl space-y-4 border-b border-border pb-6"><h2 className="text-xl font-semibold">Retomada de Motion e Overlay</h2><AutoContinueControl {...retry}/><p className="text-xs text-muted-foreground">Novas tentativas podem gerar cobranças no seu token OpenAI.</p></section><section className="max-w-3xl space-y-4 border-b border-border pb-6"><h2 className="text-xl font-semibold">Publicação de exemplos</h2><label className="flex items-start justify-between gap-4 text-sm"><span>Autorizo a publicação dos meus vídeos como exemplos na página inicial.</span><Switch checked={status?.allowPublic||false} disabled={!status} onCheckedChange={async enabled=>{try{await request("/desktop/consent",{method:"POST",body:JSON.stringify({enabled})});await load();}catch(e){setError(e instanceof Error?e.message:"Não foi possível salvar.");}}}/></label>{(error||status?.syncError)&&<p role="alert" className="text-sm text-destructive">{error||status?.syncError}</p>}<Button variant="outline" size="sm" onClick={()=>void load()}><RefreshCw/>Atualizar autorização</Button></section></>;
}