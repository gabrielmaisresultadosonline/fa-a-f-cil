import { getStudioSettings } from "@/lib/settings";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Circle, Loader2, RefreshCw, Wand2, SlidersHorizontal } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import { AppShell } from "@/components/motion/AppShell";
import { RenderStatus } from "@/components/motion/RenderStatus";
import { Button } from "@/components/ui/button";
import { ProjectLoading } from "@/components/motion/ProjectLoading";
import type { LoadProgress } from "@/lib/cloudRepository";
import { SfxToggle } from "@/components/motion/SfxToggle";
import { getOverlay, saveOverlay, type OverlayProject } from "@/lib/overlays";
import { generateOverlay, runOverlayPipeline, type OverlayProgress } from "@/lib/overlayPipeline";
import { scheduleSons } from "@/lib/sfx";
import { enfileirar } from "@/lib/queue";
import { prepareSceneHtml } from "@/lib/sceneLayout";
import { AutoCutStatus } from '@/components/editor/AutoCutStatus';
import { getOrCreateEditor } from '@/lib/editor';
import { finalizeVideo } from '@/lib/finalizeVideo';
import { sameEffects } from '@/lib/videoEffects';
import { createOverlaysFromEditor } from '@/lib/createOverlaysFromEditor';
import { useAutoContinue } from '@/hooks/use-auto-continue';
import { activeOverlay, startOverlayProduction, stopOverlayProduction, watchOverlay } from '@/lib/overlayProduction';

export const Route = createFileRoute("/_authenticated/overlay/$id")({
  validateSearch: z.object({ iniciar: z.boolean().optional() }),
  head: () => ({ meta: [
    { title: "Editor de overlay — MotionMRO" },
    { name: "description", content: "Assista ao vídeo com overlays, câmera e sons gerados pela IA e exporte." },
    { property: "og:title", content: "Editor de overlay — MotionMRO" },
    { property: "og:description", content: "Assista ao vídeo com overlays, câmera e sons gerados pela IA e exporte." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: OverlayEditor,
});

function camera(kind: string | undefined, dur: number): CSSProperties {
  const t = (s: number) => `transform ${s}s cubic-bezier(.22,1,.36,1)`;
  switch (kind) {
    case "punch": return { transform: "scale(1.14)", transition: t(0.25) };
    case "zoom-in": return { transform: "scale(1.1)", transition: t(dur) };
    case "zoom-out": return { transform: "scale(1)", transition: t(dur) };
    case "pan-esquerda": return { transform: "scale(1.12) translateX(4%)", transition: t(dur) };
    case "pan-direita": return { transform: "scale(1.12) translateX(-4%)", transition: t(dur) };
    default: return { transform: "scale(1)", transition: t(0.8) };
  }
}

function LiveLog({ log }: { log: OverlayProject['log'] }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const recent = log.slice(-8).reverse();
  const last = recent[0];
  const first = log.slice().reverse().find((l) => /Iniciando a criação|Verificando sua conta/.test(l.msg)) ?? last;
  const fmt = (ms: number) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  const hora = (t: number) => new Date(t).toLocaleTimeString('pt-BR');
  return (
    <div role="status" aria-live="polite" aria-label="Acompanhamento em tempo real" className="space-y-2 rounded-lg border border-primary/40 bg-card p-3">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 text-sm">
        <span className="flex min-w-0 items-center gap-2 font-semibold"><Loader2 className="h-4 w-4 shrink-0 animate-spin text-primary" /><span className="truncate">{last?.msg ?? 'Iniciando…'}</span></span>
        <span className="font-mono text-xs text-muted-foreground">{first ? fmt(now - first.t) : '0:00'}</span>
      </div>
      {last && <p className="text-xs text-muted-foreground">Etapa atual há {fmt(now - last.t)}</p>}
      <ol className="max-h-40 space-y-1 overflow-auto font-mono text-xs">
        {recent.map((l, i) => <li key={`${l.t}-${i}`} className={i === 0 ? 'text-foreground' : 'text-muted-foreground'}><span className="text-primary">{hora(l.t)}</span> {l.msg}</li>)}
      </ol>
    </div>
  );
}

function OverlayEditor() {
  const { id } = Route.useParams();
  const navigate=Route.useNavigate();
  const { iniciar } = Route.useSearch();
  const [p, setP] = useState<OverlayProject | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [loadProgress, setLoadProgress] = useState<LoadProgress | null>(null);
  const [loadStart, setLoadStart] = useState(() => Date.now());
  const [regenProgress, setRegenProgress] = useState<OverlayProgress | null>(null);
  const [regenError, setRegenError] = useState("");
  const [active, setActive] = useState(-1);
  const [sel, setSel] = useState(0);
  const [ajuste, setAjuste] = useState("");
  const [srv, setSrv] = useState(false);
  const [scale, setScale] = useState(0.4);
  const started = useRef(false);
  const running = useRef(false);
  const mounted = useRef(true);
  const video = useRef<HTMLVideoElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (!p?.video) { setUrl(''); return; }
    const next = URL.createObjectURL(p.video); setUrl(next);
    const element=video.current;
    return () => { if(element?.getAttribute('src')===next){element.pause();element.removeAttribute('src');element.load();}URL.revokeObjectURL(next); };
  }, [p?.video]);
  useEffect(() => {
    mounted.current = true;
    let off: (() => void) | undefined;
    void watchOverlay(id, (next, producing) => { if(mounted.current){setP(next);setBusy(producing);} }).then(unsubscribe => { if(mounted.current) off=unsubscribe; else unsubscribe(); }).catch(()=>{});
    return () => { mounted.current=false;off?.(); };
  }, [id]);

  async function start(proj: OverlayProject) { const active=await activeOverlay(proj.id); if(active?.busy)setP({...active.value}); if(running.current){toast.info('A criação já está em andamento. Os overlays aparecem aqui conforme ficam prontos.');return;} if(active?.busy){setBusy(true);toast.info('A criação deste vídeo já está em andamento (pode ter começado no editor). Acompanhe o progresso ou interrompa no editor.');return;}running.current=true;setBusy(true); proj.log.push({ t: Date.now(), msg: 'Iniciando a criação dos overlays…' }); setP({ ...proj }); try { if(proj.awaitingReview){ /* Cuts were already reviewed or are being created from here: apply the saved editor edits and generate, exactly like the editor button. */ const editor=await getOrCreateEditor('overlay',proj.id); await startOverlayProduction(proj,(input,update,signal)=>createOverlaysFromEditor(editor,input,update,signal).then(()=>{})); } else { await startOverlayProduction(proj, runOverlayPipeline); if(proj.awaitingReview&&mounted.current)await navigate({to:'/editor/$modulo/$id',params:{modulo:'overlay',id:proj.id}}); } } catch(error) { if(!proj.awaitingReview){proj.status='erro';if(mounted.current)setP({...proj});}toast.error(error instanceof Error?error.message:'Não foi possível continuar os cortes. O original foi preservado.'); } finally { running.current=false;if(mounted.current)setBusy(false); } }
  const retry = useAutoContinue({ id, status: p?.status, busy, awaitingReview: p?.awaitingReview, run: attempt => {
    if (!p) return;
    p.log.push({ t: Date.now(), msg: `Retomada automática ${attempt}: continuando as etapas pendentes.` });
    void start(p);
  } });
  useEffect(() => {
    let active = true;
    setLoadStart(Date.now()); setLoadProgress(null);
    getOverlay(id, prog => { if (active) setLoadProgress(prog); }).then((proj) => {
      if(!active)return;
      // A running production (started here or in the editor) is newer than the saved copy that just finished loading.
      void activeOverlay(id).then(entry=>{if(!active)return;setP(entry?.busy?{...entry.value}:proj);setBusy(entry?.busy??false);});
      setP(current=>current&&current.id===proj?.id&&current.overlays.length>(proj?.overlays.length??0)?current:proj);
      if (proj && iniciar && !started.current && proj.status === "rascunho") { started.current = true; void start(proj); }
    }).catch(error=>{setP(null);toast.error(error instanceof Error?error.message:'Não foi possível abrir o projeto.');});
    return () => { active=false; };
  }, [id, iniciar]);

  useEffect(() => {
    const el = box.current; if (!el || !p) return;
    const ro = new ResizeObserver(() => setScale(Math.min(el.clientWidth / p.largura, el.clientHeight / p.altura)));
    ro.observe(el); return () => ro.disconnect();
  }, [p?.largura, p?.altura, p]);

  // acompanha o tempo do vídeo para ativar overlays
  useEffect(() => {
    if (!p) return; let raf = 0;
    const tick = () => {
      const t = video.current?.currentTime ?? 0;
      const idx = p.overlays.findIndex((o) => t >= o.inicio && t < o.fim && o.html);
      setActive((a) => (a === idx ? a : idx));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick); return () => cancelAnimationFrame(raf);
  }, [p]);

  const cur = p && active >= 0 ? p.overlays[active] : undefined;
  useEffect(() => {
    if (!cur || !p || video.current?.paused) return;
    return scheduleSons(cur.sons, p.sons, (video.current?.currentTime ?? cur.inicio) - cur.inicio);
  }, [cur, p]);

  if (p === undefined) return <AppShell title="Carregando…"><ProjectLoading progress={loadProgress} startedAt={loadStart} /></AppShell>;
  if (p === null) return <AppShell title="Projeto não encontrado"><Link to="/overlay" className="text-primary">Voltar</Link></AppShell>;
  const o = p.overlays[sel];

  async function renderizar() {
    if (!p) return;
    setSrv(true);
    try {
      // Color effects are a live preview in the editor; bake them into the video right before rendering.
      const ed = await getOrCreateEditor('overlay', p.id);
      if (!sameEffects(ed.efeitosVideo, ed.efeitosAplicados)) {
        toast.info("Aplicando os efeitos de cor no vídeo antes de renderizar…");
        const done = await finalizeVideo(ed, p, new AbortController().signal, () => {}, { bakeEffects: true });
        setP({ ...done.overlay });
      }
      await enfileirar({ modulo: "overlay", alvoId: p.id, nome: p.nome, engine: getStudioSettings().motor ?? "ffmpeg" });
      toast.success("Envio confirmado. Pode fechar o navegador; o servidor continua renderizando.");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erro ao enviar"); }
    finally { setSrv(false); }
  }
  async function regen() {
    if (!p || busy) return; setBusy(true); setRegenError("");
    setRegenProgress({ percent: 0, stage: "Preparando regeneração…" });
    try { await generateOverlay(p, sel, ajuste || undefined, false, setRegenProgress); setP({ ...p }); setAjuste(""); toast.success("Overlay atualizado"); }
    catch (e) { const message = e instanceof Error ? e.message : "Não foi possível regenerar o overlay."; setRegenError(message); toast.error(message); }
    finally { setBusy(false); }
  }

  return (
    <AppShell title={p.nome} actions={<>
      {!busy && <Link to="/editor/$modulo/$id" params={{ modulo: "overlay", id: p.id }} className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground"><SlidersHorizontal className="h-4 w-4" />Abrir vídeo editor</Link>}
      {!p.awaitingReview && (p.status === "erro" || (p.status === "rascunho" && !busy)) && <Button variant="outline" disabled={busy} onClick={() => start(p)}><RefreshCw className="h-4 w-4" />{p.status === "erro" ? "Continuar" : "Iniciar"}</Button>}
      <Button onClick={renderizar} disabled={busy || srv || !p.overlays.some((x) => x.html)}>
        {srv ? <Loader2 className="animate-spin" /> : <Circle className="fill-current" />}{srv ? "Enviando…" : "Renderizar agora"}</Button>
      <Button variant="outline" disabled={busy || srv || !p.overlays.some((x) => x.html)} onClick={renderizar}>Adicionar à fila</Button>
    </>}>
      <RenderStatus alvoId={id} />
      {retry.local && retry.pending && <p role="status" className="mb-4 text-xs text-muted-foreground">Tentativa automática {retry.pending.attempt} em {retry.pending.delay / 1000}s.</p>}
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <section className="flex min-w-0 flex-col gap-3">
          {p.cutProgress && <AutoCutStatus progress={p.cutProgress} {...(busy && p.cortesAutomaticos ? { onStop: () => void stopOverlayProduction(id) } : {})} />}
          <div ref={box} className="grid h-[60vh] min-h-[320px] place-items-center overflow-hidden rounded-lg bg-stage grid-lines">
            <div ref={stage} style={{ width: p.largura * scale, height: p.altura * scale }} className="relative overflow-hidden bg-background">
              <video ref={video} src={url} controls playsInline className="absolute inset-0 h-full w-full object-cover"
                style={camera(cur?.camera, cur ? cur.fim - cur.inicio : 0)} />
              {cur?.html && (
                <iframe key={cur.id} title="overlay" srcDoc={prepareSceneHtml(cur.html, p.largura, p.altura)} sandbox="allow-scripts" className="pointer-events-none absolute left-0 top-0"
                  style={{ width: p.largura, height: p.altura, transform: `scale(${scale})`, transformOrigin: "0 0", border: 0, background: "transparent", colorScheme: "normal" }} />
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <SfxToggle on={p.sons} onChange={async (v) => { p.sons = v; await saveOverlay(p); setP({ ...p }); }} />
            {p.overlays.length === 0 && !busy && <Button size="sm" disabled={srv} onClick={() => void start(p)} title='Criar os overlays deste vídeo'><Wand2 />Criar overlays</Button>}
            <span className="ml-auto font-mono text-xs text-muted-foreground">{p.overlays.filter((x) => x.html).length}/{p.overlays.length} overlays · {p.duracao.toFixed(1)}s</span>
          </div>
          {busy && !p.cutProgress && <LiveLog log={p.log} />}
          <div className="flex gap-2 overflow-x-auto rounded-lg border border-border bg-card p-3">
            {p.overlays.length === 0 && <span className="text-sm text-muted-foreground">{busy ? "A IA está ouvindo o vídeo…" : "Sem overlays ainda."}</span>}
            {p.overlays.map((x, i) => (
              <button key={x.id} disabled={busy} data-sel={i === sel} onClick={() => { setSel(i); setRegenProgress(null); setRegenError(""); if (video.current) video.current.currentTime = x.inicio; }}
                className="min-w-[130px] rounded-md border border-border bg-secondary p-2 text-left text-xs data-[sel=true]:border-primary">
                <div className="font-mono text-muted-foreground">{x.inicio.toFixed(1)}–{x.fim.toFixed(1)}s {!x.html && busy && <Loader2 className="inline h-3 w-3 animate-spin" />}</div>
                <div className="mt-1 truncate font-medium">{x.texto}</div>
              </button>
            ))}
          </div>
        </section>
        <aside className="space-y-4">
          {p.observacoes && <details className="rounded-lg border border-border bg-card p-4 text-sm">
            <summary className="cursor-pointer font-semibold">Observações do pedido</summary>
            <p className="mt-2 whitespace-pre-wrap break-words text-muted-foreground">{p.observacoes}</p>
          </details>}
          <div className="max-h-48 overflow-auto rounded-lg border border-border bg-card p-3 font-mono text-xs">
            {p.log.slice().reverse().map((l, i) => <div key={i} className="mb-1 text-muted-foreground">{l.msg}</div>)}
          </div>
          {o && (
            <div className="space-y-2 rounded-lg border border-border bg-card p-4 text-sm">
              <h3 className="font-semibold text-primary">{o.texto}</h3>
              <p className="text-xs text-muted-foreground">{o.tipo} · {o.modo ?? "texto"} · {o.posicao} · câmera: {o.camera}{o.sons?.length ? ` · sons: ${o.sons.map((s) => s.tipo).join(", ")}` : ""}</p>
              <textarea value={ajuste} disabled={busy} onChange={(e) => setAjuste(e.target.value)} rows={3} placeholder="Peça um ajuste neste overlay" className="w-full rounded-md border border-input bg-background p-2 text-sm" />
              <Button onClick={regen} disabled={busy} className="w-full whitespace-normal bg-gradient-primary font-semibold text-primary-foreground">
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />}{busy && regenProgress ? `Regenerando ${regenProgress.percent}%` : ajuste ? "Aplicar ajuste" : "Regenerar overlay"}</Button>
              {regenProgress && <div role="status" aria-live="polite" className="space-y-2 pt-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs"><span>{regenError ? "Regeneração interrompida" : regenProgress.stage}</span><span className="font-mono text-primary">{regenProgress.percent}%</span></div>
                <progress aria-label="Progresso da regeneração" max={100} value={regenProgress.percent} className="h-2 w-full overflow-hidden rounded-full [&::-webkit-progress-bar]:bg-secondary [&::-webkit-progress-value]:bg-primary [&::-moz-progress-bar]:bg-primary" />
                <p className="text-xs text-muted-foreground">Progresso por etapas</p>
              </div>}
              {regenError && <p role="alert" className="break-words text-xs text-destructive">{regenError}</p>}
            </div>
          )}
          {p.transcricao && (
            <details className="rounded-lg border border-border bg-card p-4 text-sm">
              <summary className="cursor-pointer font-semibold">Transcrição</summary>
              <div className="mt-2 space-y-1 text-xs text-muted-foreground">{p.transcricao.map((s, i) => <p key={i}><span className="font-mono text-primary">{s.inicio.toFixed(1)}s</span> {s.texto}</p>)}</div>
            </details>
          )}
        </aside>
      </div>
    </AppShell>
  );
}
