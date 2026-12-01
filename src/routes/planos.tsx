import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { Clapperboard } from "lucide-react";
import { isDesktopInstallation } from "@/lib/desktopEntry";
import { Button } from "@/components/ui/button";
import { useAccount } from "@/components/motion/AccountProvider";
import { PlanCards } from "@/components/motion/PlanCards";
import { pageHead } from "@/lib/head";

export const Route=createFileRoute("/planos")({beforeLoad:()=>{if(isDesktopInstallation())throw redirect({to:"/dashboard",replace:true});},head:()=>pageHead("Planos","Valor único com uso ilimitado: mensal, trimestral, semestral ou anual."),component:Plans});
function Plans(){const {info}=useAccount();
return <main className="public-experience min-h-screen px-5 py-8 text-foreground"><div className="mx-auto max-w-7xl"><nav className="flex items-center justify-between gap-4"><Link to="/" className="public-brand"><Clapperboard/><span>Motion<span className="text-primary">MRO</span></span></Link><Button asChild variant="outline"><Link to={info?"/dashboard":"/auth"}>{info?"Minha área":"Entrar"}</Link></Button></nav><header className="py-14"><p className="public-eyebrow">Valor único · uso ilimitado</p><h1 className="mt-4 text-4xl font-bold sm:text-5xl">Planos MotionMRO</h1><p className="mt-4 max-w-2xl text-muted-foreground">Sem créditos e sem limite de vídeos. Você conecta seu token do ChatGPT e usa o estúdio completo no seu computador.</p><p className="mt-4 text-primary">A ativação dos planos é feita pela nossa equipe. Cadastre-se e fale com o suporte.</p></header><PlanCards signedIn={!!info}/></div></main>;}
