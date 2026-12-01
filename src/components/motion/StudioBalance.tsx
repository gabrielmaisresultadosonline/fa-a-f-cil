import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Ticket, ArrowRight, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useAccount } from "./AccountProvider";
import { redeemTrial } from "@/lib/saas.functions";
export function StudioBalance() {
  const {info,sales,refresh}=useAccount();const [code,setCode]=useState("");const [busy,setBusy]=useState(false);
  useEffect(()=>{setCode(sessionStorage.getItem("motionmro:pending-trial") || "");},[]);
  async function redeem(){setBusy(true);try{await redeemTrial({data:{code}});sessionStorage.removeItem("motionmro:pending-trial");setCode("");await refresh();toast.success("Teste ativado: 90 segundos para suas produções.");}catch(e){toast.error(e instanceof Error?e.message:"Não foi possível ativar o teste.");}finally{setBusy(false);}}
  const trial=info?.account.trial_seconds ?? 0;
  if(info?.localInstallation)return null;
  return <section className="mb-6 grid gap-4 border-b border-border pb-5 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-start">
    <div className="min-w-0"><p className="text-sm text-muted-foreground">{info?.profile.name || "Seu estúdio"}</p><p className="text-lg font-semibold">{info?.admin ? "Conta administrativa" : `${info?.account.credits ?? 0} créditos`}</p>
      {sales && <Button asChild className="mt-3"><Link to="/planos">Escolher plano<ArrowRight/></Link></Button>}</div>
    {!info?.admin && <div className="w-full max-w-md rounded-xl border border-amber-400/50 bg-amber-400/10 p-4 shadow-[0_0_30px_-12px] shadow-amber-400/60">
      <p className="flex items-center gap-2 text-sm font-semibold text-amber-300"><Sparkles className="size-4 shrink-0"/>Teste grátis</p>
      {trial>0
        ? <p className="mt-1 text-2xl font-bold text-amber-200">{trial}s disponíveis</p>
        : <><p className="mt-1 text-sm text-foreground/80">Tem um código de teste? Ative agora ou quando quiser.</p>
          <div className="mt-3 grid grid-cols-[minmax(0,1fr)_auto] gap-2"><input aria-label="Código de teste" value={code} onChange={(e)=>setCode(e.target.value)} placeholder="Código de teste" className="h-9 min-w-0 rounded-md border border-amber-400/40 bg-background px-3 text-sm"/><Button className="bg-amber-400 text-black hover:bg-amber-300" disabled={busy||code.trim().length<4} onClick={()=>void redeem()}><Ticket/>{busy?"Ativando…":"Ativar teste"}</Button></div></>}
    </div>}
  </section>;
}
