import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { ArrowUpRight, Clapperboard, Sparkles, Layers, AudioLines, Film, ArrowRight, ShieldCheck, Play, MoveUpRight, Mic, Music, Wand2, Volume2, KeyRound, Monitor, Infinity as InfinityIcon } from "lucide-react";
import { PlanCards } from "@/components/motion/PlanCards";
import { Button } from "@/components/ui/button";
import { MotionShowcase } from "@/components/motion/MotionShowcase";
import { ShowcaseGallery } from "@/components/motion/ShowcaseGallery";
import { IntroVideo } from "@/components/motion/IntroVideo";
import { useAccount } from "@/components/motion/AccountProvider";
import { pageHead } from "@/lib/head";
import { desktopEntryRedirect, isDesktopInstallation } from "@/lib/desktopEntry";

export const Route = createFileRoute("/")({
  beforeLoad: () => {
    if (desktopEntryRedirect("/", isDesktopInstallation())) throw redirect({ to: "/dashboard", replace: true });
  },
  head: () => pageHead("IA brasileira para vídeos", "Transforme suas ideias em vídeos com a IA MRO: direção criativa, roteiro, motion, efeitos, edição e MP4."),
  component: Sales,
});

function Sales() {
  const { info } = useAccount();
  const start = info ? "/dashboard" : "/cadastro";
  return <main className="public-experience min-h-screen text-foreground">
    <nav className="public-wrap flex flex-wrap items-center justify-between gap-3 py-5" aria-label="Navegação principal">
      <Link to="/" className="public-brand"><Clapperboard /><span>Motion<span className="text-primary">MRO</span></span></Link>
      <div className="flex items-center gap-1 sm:gap-4"><Button variant="ghost" asChild className="px-2 sm:px-4"><Link to="/tutoriais">Tutoriais</Link></Button><Button variant="ghost" asChild className="px-2 sm:px-4"><Link to="/planos">Planos</Link></Button><Button variant="outline" asChild><Link to={info ? "/dashboard" : "/auth"}>{info ? "Minha área" : "Entrar"}<ArrowUpRight /></Link></Button></div>
    </nav>
    <section className="public-hero">
      <div className="public-wrap public-hero-layout relative z-10 grid h-full items-center gap-8 py-8 md:grid-cols-2 md:gap-10 md:py-12">
        <div className="min-w-0 max-w-xl animate-fade-up">
          <p className="public-eyebrow">Inteligência brasileira. Liberdade criativa.</p>
          <h1 className="public-title mt-7">MotionMRO<span className="mt-3 block text-primary">Sua ideia.<br />Em movimento.</span></h1>
          <p className="mt-6 max-w-md text-base leading-7 text-muted-foreground">Vinculado ao ChatGPT: conecte seu token e crie motion videos com voz de qualidade, edite, remova ruídos, adicione música e efeitos. Uso ilimitado, por um valor único.</p>
          <div className="mt-8 flex flex-wrap gap-3"><Button asChild size="lg" className="public-cta"><Link to={start}>{info ? "Minha área" : "Cadastre-se"}<ArrowRight /></Link></Button>{!info && <Button asChild size="lg" variant="outline" className="h-12 px-5"><Link to="/auth">Entrar<ArrowUpRight /></Link></Button>}</div>
          <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-muted-foreground"><span className="flex items-center gap-2"><ShieldCheck className="size-4 text-accent" />Seu estúdio privado</span><span className="flex items-center gap-2"><InfinityIcon className="size-4 text-primary" />Uso ilimitado</span></div>
        </div>
        <IntroVideo />
      </div>
    </section>
    <section className="public-wrap grid grid-cols-2 gap-x-6 gap-y-7 border-b border-border py-9 md:grid-cols-4" aria-label="O estúdio em números">
      {[["∞", "vídeos sem créditos"], ["ChatGPT", "seu token vinculado"], ["MP4", "pronto para publicar"], ["No seu PC", "projetos privados"]].map(([value, label]) => <div key={value}><p className="text-xl font-semibold sm:text-2xl">{value}<span className="text-primary">.</span></p><p className="mt-2 text-xs text-muted-foreground sm:text-sm">{label}</p></div>)}
    </section>
    <section className="public-wrap py-16 md:py-24">
      <header className="grid items-center gap-6 md:grid-cols-2"><div><p className="public-eyebrow">Da ideia à última cena</p><h2 className="mt-5 text-3xl font-semibold leading-tight sm:text-4xl">Um estúdio completo.<br /><span className="text-muted-foreground">Um novo jeito de criar.</span></h2><p className="mt-5 max-w-xs text-sm leading-6 text-muted-foreground">Para campanhas, conteúdos e marcas que não querem passar despercebidos.</p></div><div className="relative h-72 overflow-hidden md:h-80"><MotionShowcase compact /></div></header>
      <div className="mt-12 grid gap-x-14 gap-y-4 md:grid-cols-2">
        {[{ icon: Mic, title: "Voz com qualidade", text: "Narração natural escrita no tempo do vídeo, com pausas e final marcado." }, { icon: Wand2, title: "Removedor de ruído", text: "Limpe gravações e mantenha só a voz, com IA rodando no seu computador." }, { icon: Music, title: "Música do YouTube", text: "Traga a trilha pelo link e remova a voz para deixar só o instrumental." }, { icon: Volume2, title: "Efeitos sonoros de transição", text: "Whooshes, impactos e sons que acompanham cada corte e animação." }, { icon: Sparkles, title: "Motion com personalidade", text: "Direção criativa, tipografia em movimento, gráficos e transições. Sua mensagem vira uma produção com identidade." }, { icon: Layers, title: "Seu vídeo, mais impactante", text: "O Video Overlay acompanha sua fala e destaca palavras, números e mensagens exatamente no momento certo." }, { icon: AudioLines, title: "O toque final é seu", text: "Adicione música, grave sua voz, corte as faixas e ajuste o som. Deixe cada detalhe do seu jeito." }, { icon: Film, title: "Renderize no seu computador", text: "O MP4 sai direto da sua máquina, sem fila e sem limite de vídeos." }].map((item, i) => <article key={item.title} className="public-feature"><div className="flex items-center justify-between"><item.icon className="size-7 text-accent" /><span className="font-mono text-xs text-muted-foreground">0{i + 1}</span></div><h3 className="mt-5 text-xl font-semibold">{item.title}</h3><p className="mt-3 max-w-lg text-sm leading-7 text-muted-foreground">{item.text}</p></article>)}
      </div>
    </section>
    <section className="public-wrap grid items-center gap-10 border-t border-border py-16 md:grid-cols-2 md:py-24">
      <div><p className="public-eyebrow"><KeyRound className="size-3" />Vinculado ao ChatGPT</p><h2 className="mt-5 text-3xl font-semibold leading-tight sm:text-4xl">Vincule seu token.<br /><span className="text-muted-foreground">Crie sem limite.</span></h2><p className="mt-5 max-w-md text-sm leading-7 text-muted-foreground">O MotionMRO funciona com o seu token do ChatGPT. Você paga um valor único pelo estúdio e usa à vontade: criador de vídeos, edição, motion videos com voz, removedor de ruído, música do YouTube, voz removida para instrumental, efeitos sonoros de transição e muito mais.</p></div>
      <ol className="grid gap-3">{[{ icon: ShieldCheck, t: "Cadastre-se", d: "Crie sua conta e tenha seu plano ativado." }, { icon: Monitor, t: "Baixe o MotionMRO", d: "Instale no Windows direto da sua área." }, { icon: KeyRound, t: "Vincule seu token", d: "Conecte o ChatGPT uma única vez." }, { icon: Play, t: "Crie e edite", d: "Tudo roda no seu computador, sem filas." }].map((s, i) => <li key={s.t} className="flex items-start gap-4 rounded-xl border border-border bg-card/60 p-4"><span className="grid size-10 shrink-0 place-items-center rounded-lg bg-primary/15 text-primary"><s.icon className="size-5" /></span><div className="min-w-0"><p className="font-semibold"><span className="mr-2 font-mono text-xs text-accent">0{i + 1}</span>{s.t}</p><p className="text-sm text-muted-foreground">{s.d}</p></div></li>)}</ol>
    </section>
    <ShowcaseGallery />
    <section className="public-wrap py-16 md:py-24"><p className="public-eyebrow">Valor único · uso ilimitado</p><h2 className="mt-5 mb-10 text-3xl font-semibold sm:text-4xl">Escolha seu período.</h2><PlanCards signedIn={!!info} /></section>
    <section className="relative overflow-hidden border-y border-border bg-card">
      <div className="public-wrap relative flex flex-wrap items-center justify-between gap-8 py-14 md:py-20"><div><p className="public-eyebrow"><Play className="size-3" />O próximo play é seu</p><h2 className="mt-5 text-3xl font-semibold sm:text-4xl">Coloque sua ideia em cena.</h2><p className="mt-4 max-w-lg text-sm leading-6 text-muted-foreground">Cadastre-se, ative seu plano e baixe o estúdio para criar vídeos ilimitados no seu computador.</p></div><Button asChild size="lg" className="public-cta"><Link to={start}>{info ? "Minha área" : "Cadastre-se"}<MoveUpRight /></Link></Button></div>
    </section>
    <footer className="public-wrap flex flex-wrap items-center justify-between gap-5 py-8"><Link to="/" className="public-brand"><Clapperboard /><span>Motion<span className="text-primary">MRO</span></span></Link><span className="text-xs text-muted-foreground">Feito no Brasil. Criado para suas ideias.</span><Link to="/privacidade" className="text-xs text-muted-foreground hover:text-foreground">Termos e privacidade<ArrowUpRight className="ml-1 inline size-3" /></Link></footer>
  </main>;
}
