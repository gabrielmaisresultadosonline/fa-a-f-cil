import { Link } from "@tanstack/react-router";
import { ArrowRight, Check, Infinity as InfinityIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { desktopOffers } from "@/lib/desktopPolicy";

const PERKS = ["Uso ilimitado, sem créditos", "Motion com IA e voz natural", "Editor de vídeo e áudio", "Removedor de ruído e de voz", "Música do YouTube e efeitos sonoros"];

/** Single-price, unlimited plans; purchase is off for now, so the CTA leads to sign-up. */
export function PlanCards({ signedIn }: { signedIn: boolean }) {
  return <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
    {desktopOffers.map((p) => { const best = p.id === "anual"; return <article key={p.id} className={`relative flex min-w-0 flex-col rounded-2xl border bg-card p-6 transition-transform motion-safe:hover:-translate-y-1 ${best ? "border-primary shadow-glow" : "border-border"}`}>
      {best && <span className="absolute -top-3 left-6 rounded-full bg-primary px-3 py-1 font-mono text-[10px] uppercase text-primary-foreground">Melhor valor</span>}
      <h3 className="text-lg font-semibold">{p.name}</h3>
      <p className="mt-5 text-4xl font-bold">R$ {p.price}<span className="text-sm font-normal text-muted-foreground">,00</span></p>
      <p className="mt-2 flex items-center gap-2 text-sm text-accent"><InfinityIcon className="size-4" />{p.days} dias de uso ilimitado</p>
      <ul className="my-6 space-y-3 text-sm">{PERKS.map((t) => <li key={t} className="flex gap-2"><Check className="size-4 shrink-0 text-success" />{t}</li>)}</ul>
      <Button asChild className="mt-auto w-full" variant={best ? "default" : "outline"}><Link to={signedIn ? "/dashboard" : "/cadastro"}>{signedIn ? "Minha área" : "Cadastre-se"}<ArrowRight /></Link></Button>
    </article>; })}
  </div>;
}
