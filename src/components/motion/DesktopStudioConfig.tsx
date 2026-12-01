import { useState } from "react";
import { Button } from "@/components/ui/button";
import { adminAction } from "@/lib/saas.functions";
import { toast } from "sonner";
import { Loader2, Save } from "lucide-react";

export function DesktopStudioConfig({configured,onSaved}:{model:string;engine:string;configured:boolean;onSaved:()=>Promise<void>}){
  const [token,setToken]=useState(""),[busy,setBusy]=useState(false);
  const field="mt-2 w-full rounded-md border border-input bg-background px-3 py-2 text-sm";
  async function save(){setBusy(true);try{await adminAction({data:{action:"settings",token}});setToken("");await onSaved();toast.success("Configurações locais salvas.");}catch(e){toast.error(e instanceof Error?e.message:"Não foi possível salvar.");}finally{setBusy(false);}}
  return <section className="max-w-3xl space-y-5"><h2 className="text-xl font-semibold">Meu estúdio</h2><label className="block text-sm">Meu token OpenAI<input type="password" autoComplete="new-password" value={token} onChange={e=>setToken(e.target.value)} className={field} placeholder="Informe para cadastrar ou substituir"/><span className="mt-2 block text-xs text-muted-foreground">{configured?"Token protegido neste computador. O valor não é exibido.":"Configure seu token antes de gerar."} O consumo é cobrado na sua conta OpenAI.</span></label><Button disabled={busy||!token.trim()} onClick={()=>void save()}>{busy?<Loader2 className="animate-spin"/>:<Save/>}Salvar token</Button></section>;
}