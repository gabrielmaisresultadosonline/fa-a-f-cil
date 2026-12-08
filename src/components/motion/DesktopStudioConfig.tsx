import { useState } from "react";
import { Button } from "@/components/ui/button";
import { adminAction } from "@/lib/saas.functions";
import { toast } from "sonner";
import { ExternalLink, Loader2, Save } from "lucide-react";

export function DesktopStudioConfig({configured,onSaved}:{model:string;engine:string;configured:boolean;onSaved:()=>Promise<void>}){
  const [token,setToken]=useState(""),[busy,setBusy]=useState(false);
  const field="mt-2 w-full rounded-md border border-input bg-background px-3 py-2 text-sm";
  async function save(){setBusy(true);try{await adminAction({data:{action:"settings",token}});setToken("");await onSaved();toast.success("Configurações locais salvas.");}catch(e){toast.error(e instanceof Error?e.message:"Não foi possível salvar.");}finally{setBusy(false);}}
  return <section className="max-w-3xl space-y-5"><h2 className="text-xl font-semibold">Meu estúdio</h2><div><div className="flex flex-wrap items-center justify-between gap-2"><label htmlFor="desktop-openai-token" className="text-sm">Meu token OpenAI</label><Button asChild variant="outline" size="sm"><a href="https://platform.openai.com/api-keys" target="_blank" rel="noopener noreferrer"><ExternalLink/>Buscar token</a></Button></div><input id="desktop-openai-token" type="password" autoComplete="new-password" value={token} onChange={e=>setToken(e.target.value)} className={field} placeholder="Informe para cadastrar ou substituir"/><span className="mt-2 block text-xs text-muted-foreground">{configured?"Token protegido neste computador. O valor não é exibido.":"Configure seu token antes de gerar."} O consumo é cobrado na sua conta OpenAI.</span></div><Button disabled={busy||!token.trim()} onClick={()=>void save()}>{busy?<Loader2 className="animate-spin"/>:<Save/>}Salvar token</Button></section>;
}