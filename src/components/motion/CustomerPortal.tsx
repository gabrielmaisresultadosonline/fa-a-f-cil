import { DESKTOP_SUPPORT_URL } from "@/lib/desktopExperience";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { CalendarClock, Clapperboard, Download, Loader2, LogOut, Monitor, Play, ShieldCheck, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useAccount } from "@/components/motion/AccountProvider";
import { getTutorials } from "@/lib/tutorials.functions";
import { AdaptiveVideo } from "@/components/motion/AdaptiveVideo";
import { streamReady, tutorialAsset } from "@/lib/tutorials";
import { useServerFn } from "@tanstack/react-start";
import { redeemDesktopTrial } from "@/lib/desktopNotices.functions";
import { desktopAllowed, desktopDaysLeft, desktopOffers } from "@/lib/desktopPolicy";
import { renderFetch } from "@/lib/renderAuth";
import { servidorUrl } from "@/lib/serverRender";

const LABEL: Record<string, string> = { mensal: "Mensal", trimestral: "Trimestral", semestral: "Semestral", anual: "Anual", vitalicio: "Vitalício" };

/** VPS customer area: plan status, localhost download and welcome videos. No creation or editing here. */
function PromoRedeem({ onDone }: { onDone: () => void }) {
  const redeem = useServerFn(redeemDesktopTrial);
  const [code, setCode] = useState(""); const [busy, setBusy] = useState(false);
  return <form className="mt-4 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]" onSubmit={async (e) => { e.preventDefault(); setBusy(true); try { const r = await redeem({ data: { code } }); toast.success(`Teste grátis liberado até ${new Date(r.expiresAt).toLocaleDateString("pt-BR")}.`); setCode(""); onDone(); } catch (err) { toast.error(err instanceof Error ? err.message : "Código inválido."); } finally { setBusy(false); } }}>
    <input aria-label="Código promocional" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="Tem um código promocional?" className="min-w-0 rounded-md border border-input bg-background px-3 py-2" />
    <Button type="submit" variant="outline" disabled={busy || code.trim().length < 4}>{busy ? <Loader2 className="animate-spin" /> : null}Ativar teste grátis</Button>
  </form>;
}
export function CustomerPortal() {
  const { info, signOut } = useAccount();
  const uid = info?.profile.id;
  const license = useQuery({ queryKey: ["my-license", uid], enabled: !!uid, refetchInterval: 15000, queryFn: async () => {
    if (!uid) throw new Error("Entre novamente para consultar seu plano.");
    const { data, error } = await supabase.from("desktop_licenses").select("plan_type,expires_at,enabled,access_status").eq("user_id", uid).maybeSingle();
    if (error) throw new Error("Não foi possível carregar seu plano.");
    return data;
  } });
  const tutorials = useQuery({ queryKey: ["public-tutorials"], queryFn: () => getTutorials(), staleTime: 30000 });
  const [busy, setBusy] = useState(false);
  const [playing, setPlaying] = useState<{ file: string; title: string; cover?: string | undefined } | null>(null);
  const l = license.data;
  const active = !!l && l.access_status === "active" && desktopAllowed(l.plan_type, l.expires_at, l.enabled);
  const days = desktopDaysLeft(l?.plan_type, l?.expires_at);

  async function download() {
    setBusy(true);
    try {
      const r = await renderFetch(`${servidorUrl()}/desktop-installer`);
      if (!r.ok) throw new Error(r.status === 500 || r.status === 403 ? "Seu plano precisa estar ativo para baixar." : "Não foi possível preparar o download. Tente em instantes.");
      const url = URL.createObjectURL(await r.blob()), a = document.createElement("a");
      a.href = url; a.download = "MotionMRO-Windows.zip"; a.click(); setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erro ao baixar."); } finally { setBusy(false); }
  }

  const catalog = tutorials.data?.catalog;
  const first = name(info?.profile);
  return <main className="public-experience min-h-screen text-foreground">
    <nav className="public-wrap flex items-center justify-between gap-3 py-5">
      <Link to="/" className="public-brand"><Clapperboard /><span>Motion<span className="text-primary">MRO</span></span></Link>
      <div className="flex items-center gap-1"><Button variant="ghost" asChild><Link to="/perfil">Perfil</Link></Button><Button variant="outline" onClick={() => void signOut()}><LogOut />Sair</Button></div>
    </nav>
    <section className="public-wrap grid gap-6 py-8 lg:grid-cols-[minmax(0,1fr)_380px] lg:py-12">
      <div className="relative min-w-0 overflow-hidden rounded-2xl border border-border bg-card p-6 sm:p-10">
        <div aria-hidden className="pointer-events-none absolute -right-24 -top-24 size-72 rounded-full bg-primary/20 blur-3xl" />
        <p className="public-eyebrow">Sua área MotionMRO</p>
        <h1 className="mt-5 break-words text-3xl font-semibold sm:text-4xl">Olá{first ? `, ${first}` : ""}.<span className="block text-primary">Seu estúdio roda no seu computador.</span></h1>
        <p className="mt-4 max-w-xl text-sm leading-7 text-muted-foreground">Baixe o MotionMRO, instale no Windows e entre com este mesmo e-mail e senha. Toda criação e edição acontece lá, com uso ilimitado e seu próprio token do ChatGPT.</p>
        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          <div className="rounded-xl border border-border bg-background/60 p-5">
            <p className="flex items-center gap-2 font-mono text-[11px] uppercase text-muted-foreground"><ShieldCheck className="size-4 text-accent" />Plano</p>
            {license.isLoading ? <Loader2 className="mt-3 animate-spin" /> : <>
              <p className="mt-2 text-2xl font-semibold">{l?.plan_type ? LABEL[l.plan_type] ?? l.plan_type : "Sem plano"}</p>
              <p className={`mt-1 text-xs font-medium ${active ? "text-success" : "text-destructive"}`}>{active ? "Ativo · uso ilimitado" : l?.access_status && l.access_status !== "active" ? "Acesso suspenso" : "Aguardando ativação"}</p>
            </>}
          </div>
          <div className="rounded-xl border border-border bg-background/60 p-5">
            <p className="flex items-center gap-2 font-mono text-[11px] uppercase text-muted-foreground"><CalendarClock className="size-4 text-accent" />Dias restantes</p>
            <p className="mt-2 text-2xl font-semibold">{!active ? "—" : days === Infinity ? "Sem vencimento" : `${days} ${days === 1 ? "dia" : "dias"}`}</p>
            {active && l?.expires_at && <p className="mt-1 text-xs text-muted-foreground">Válido até {new Date(l.expires_at).toLocaleDateString("pt-BR")}</p>}
          </div>
        </div>
        {!license.isLoading && !active && <div className="mt-6 rounded-xl border border-primary/40 bg-primary/10 p-5 text-sm">
          <p className="font-medium">Seu plano ainda não está ativo.</p>
          <p className="mt-1 text-muted-foreground">A compra pela área do cliente estará disponível em breve. Por enquanto, a ativação é feita pela nossa equipe.</p>
          <PromoRedeem onDone={() => void license.refetch()} />
          <Button asChild className="mt-4"><a href={DESKTOP_SUPPORT_URL} target="_blank" rel="noreferrer">Falar com o suporte</a></Button>
          <ul className="mt-4 grid gap-2 sm:grid-cols-2">{desktopOffers.map((o) => <li key={o.id} className="flex justify-between rounded-md border border-border px-3 py-2"><span>{o.name}</span><b>R$ {o.price}</b></li>)}</ul>
        </div>}
      </div>
      <aside className="flex min-w-0 flex-col rounded-2xl border border-border bg-card p-6">
        <span className="grid size-12 place-items-center rounded-xl bg-primary/15 text-primary"><Monitor /></span>
        <h2 className="mt-5 text-xl font-semibold">MotionMRO para Windows</h2>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">Arquivo ZIP com o instalador. Abra INSTALAR e siga as etapas na tela. Windows 10 ou 11, internet e 10 GB livres.</p>
        <ol className="mt-5 space-y-2 text-sm">{["Baixe o ZIP e extraia", "Execute INSTALAR", "Entre com seu e-mail e senha", "Vincule seu token do ChatGPT"].map((s, i) => <li key={s} className="flex gap-3"><span className="font-mono text-primary">0{i + 1}</span>{s}</li>)}</ol>
        <Button size="lg" className="public-cta mt-auto w-full pt-0" disabled={!active || busy} onClick={() => void download()}>{busy ? <Loader2 className="animate-spin" /> : <Download />}{busy ? "Preparando…" : "Baixar instalador"}</Button>
        {!active && <p className="mt-2 text-center text-xs text-muted-foreground">Liberado assim que o plano for ativado.</p>}
      </aside>
    </section>
    <section id="boas-vindas" className="public-wrap scroll-mt-6 pb-16">
      <p className="public-eyebrow">Boas-vindas</p>
      <h2 className="mt-4 text-2xl font-semibold sm:text-3xl">Comece por aqui</h2>
      {playing && <div className="mt-6 overflow-hidden rounded-2xl border border-border bg-card"><div className="flex items-center justify-between gap-3 p-3"><b className="min-w-0 truncate">{playing.title}</b><Button size="icon" variant="ghost" aria-label="Fechar vídeo" onClick={() => setPlaying(null)}><X /></Button></div><AdaptiveVideo key={playing.file} file={playing.file} cover={playing.cover} adaptive={streamReady(catalog, playing.file)} autoPlay className="aspect-video max-h-[70dvh] w-full bg-background" /></div>}
      {tutorials.isLoading && <Loader2 className="mt-6 animate-spin" />}
      {catalog && !catalog.modules.length && <p className="mt-6 text-muted-foreground">Os vídeos de boas-vindas chegam em breve.</p>}
      {catalog?.modules.map((m) => { const videos = catalog.videos.filter((v) => v.moduleId === m.id); if (!videos.length) return null; return <div key={m.id} className="mt-8">
        <h3 className="text-lg font-semibold">{m.title}</h3>
        <div className="mt-3 flex snap-x gap-4 overflow-x-auto pb-3">{videos.map((v) => { const cover = v.cover || m.cover; return <button key={v.id} type="button" onClick={() => { setPlaying({ file: v.file, title: v.title, cover: cover || undefined }); document.getElementById("boas-vindas")?.scrollIntoView({ behavior: "smooth" }); }} className="group w-64 shrink-0 snap-start text-left sm:w-72">
          <span className="relative block aspect-video overflow-hidden rounded-lg border border-border bg-secondary transition-all group-hover:border-primary">{cover ? <img src={tutorialAsset(cover)} alt="" loading="lazy" className="size-full object-cover transition-transform motion-safe:group-hover:scale-105" /> : <Sparkles className="absolute inset-0 m-auto size-10 text-muted-foreground" />}<span className="absolute bottom-2 right-2 grid size-9 place-items-center rounded-full bg-primary text-primary-foreground"><Play className="size-4" /></span></span>
          <span className="mt-2 block truncate text-sm font-medium">{v.title}</span>
        </button>; })}</div>
      </div>; })}
    </section>
  </main>;
}
function name(p: unknown) { const n = (p as { name?: string } | undefined)?.name ?? ""; return n.split(" ")[0] ?? ""; }
