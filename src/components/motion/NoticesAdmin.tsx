import { useCallback, useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { ChevronDown, Copy, Loader2, Megaphone, Plus, Send, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { noticesAdmin } from "@/lib/desktopNotices.functions";

type Data = Awaited<ReturnType<typeof noticesAdmin>>;
const field = "mt-2 w-full rounded-md border border-input bg-background px-3 py-2 text-sm outline-none focus:border-primary";
const when = (v: string | null) => (v ? new Date(v).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "—");

function useNoticesData() {
  const call = useServerFn(noticesAdmin);
  const [data, setData] = useState<Data | null>(null);
  const [busy, setBusy] = useState(false);
  const run = useCallback(async (input: Parameters<typeof noticesAdmin>[0]["data"], ok?: string) => {
    setBusy(true);
    try { setData(await call({ data: input })); if (ok) toast.success(ok); return true; }
    catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível concluir."); return false; }
    finally { setBusy(false); }
  }, [call]);
  useEffect(() => { void run({ action: "read" }); const t = setInterval(() => { if (!document.hidden) void run({ action: "read" }); }, 20000); return () => clearInterval(t); }, [run]);
  return { data, busy, run };
}

/** Same look as the Windows gadget (deploy/windows/notice-gadget.ps1) so the admin previews what customers will see. */
export function GadgetPreview({ title, body, imageUrl, buttonText }: { title: string; body: string; imageUrl: string; buttonText: string }) {
  return (
    <div className="w-full max-w-[360px] overflow-hidden rounded-xl border border-amber-400/40 bg-[#101218] text-white shadow-2xl">
      <div className="flex items-center gap-2 px-4 pt-3 text-xs text-amber-300"><img src="/favicon.svg" alt="" className="size-5 rounded" />MotionMRO<X className="ml-auto size-4 text-white/60" /></div>
      {imageUrl && <img src={imageUrl} alt="" className="mt-3 h-32 w-full object-cover" />}
      <div className="px-4 pb-4 pt-3">
        <p className="font-semibold leading-snug">{title || "Título do aviso"}</p>
        {body && <p className="mt-1 whitespace-pre-line text-sm text-white/75">{body}</p>}
        {buttonText && <span className="mt-3 inline-block rounded-md bg-amber-400 px-3 py-1.5 text-sm font-semibold text-black">{buttonText}</span>}
      </div>
    </div>
  );
}

export function DesktopNoticesAdmin() {
  const { data, busy, run } = useNoticesData();
  const [f, setF] = useState({ title: "", body: "", imageUrl: "", buttonText: "", buttonUrl: "", durationSeconds: 0, audience: "all" as "all" | "users", userIds: [] as string[], repeatEachSession: false, validDays: 7 });
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const people = data?.people ?? [];
  const found = useMemo(() => people.filter((p) => `${p.name} ${p.email}`.toLowerCase().includes(search.toLowerCase())).slice(0, 30), [people, search]);
  const online = people.filter((p) => p.online);
  const send = async () => {
    if (!f.title.trim()) { toast.error("Informe o título."); return; }
    if (!confirm(`Enviar este aviso para ${f.audience === "all" ? "todos os computadores" : `${f.userIds.length} cliente(s)`}?`)) return;
    if (await run({ action: "send", notice: f }, "Aviso enviado. Computadores ligados recebem em até 30 segundos.")) setF((v) => ({ ...v, title: "", body: "", imageUrl: "", buttonText: "", buttonUrl: "" }));
  };
  return (
    <section className="space-y-10">
      <div>
        <h2 className="flex items-center gap-2 text-xl font-semibold"><Megaphone className="size-5" />Enviar aviso para o computador</h2>
        <p className="mt-2 text-sm text-muted-foreground">O aviso aparece no canto inferior direito da tela do cliente, por cima de qualquer programa, sem precisar abrir o MotionMRO. Quem estiver desligado recebe ao ligar, enquanto o aviso for válido.</p>
        <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div className="grid gap-4">
            <label className="text-sm">Título<input maxLength={80} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} className={field} /></label>
            <label className="text-sm">Mensagem<textarea maxLength={400} rows={3} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} className={field} /></label>
            <label className="text-sm">Imagem (opcional, link https)<input value={f.imageUrl} onChange={(e) => setF({ ...f, imageUrl: e.target.value })} placeholder="https://..." className={field} /></label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="text-sm">Texto do botão (opcional)<input maxLength={30} value={f.buttonText} onChange={(e) => setF({ ...f, buttonText: e.target.value })} placeholder="Ver novidade" className={field} /></label>
              <label className="text-sm">Destino do botão<input value={f.buttonUrl} onChange={(e) => setF({ ...f, buttonUrl: e.target.value })} placeholder="https://... ou /aulas" className={field} /><span className="mt-1 block text-xs text-muted-foreground">Link https abre no navegador; caminho como /aulas abre essa tela do MotionMRO.</span></label>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <label className="text-sm">Tempo na tela<select value={f.durationSeconds} onChange={(e) => setF({ ...f, durationSeconds: Number(e.target.value) })} className={field}><option value={0}>Até o cliente fechar</option><option value={10}>10 segundos</option><option value={30}>30 segundos</option><option value={60}>1 minuto</option><option value={300}>5 minutos</option></select></label>
              <label className="text-sm">Válido por<select value={f.validDays} onChange={(e) => setF({ ...f, validDays: Number(e.target.value) })} className={field}>{[1, 3, 7, 15, 30].map((d) => <option key={d} value={d}>{d} {d === 1 ? "dia" : "dias"}</option>)}</select></label>
              <label className="text-sm">Exibição<select value={f.repeatEachSession ? "s" : "u"} onChange={(e) => setF({ ...f, repeatEachSession: e.target.value === "s" })} className={field}><option value="u">Uma única vez</option><option value="s">A cada vez que ligar o PC</option></select></label>
            </div>
            <fieldset className="text-sm">
              <legend>Destinatários</legend>
              <div className="mt-2 flex flex-wrap gap-2">
                <Button type="button" variant={f.audience === "all" ? "default" : "outline"} onClick={() => setF({ ...f, audience: "all" })}>Todos os computadores</Button>
                <Button type="button" variant={f.audience === "users" ? "default" : "outline"} onClick={() => setF({ ...f, audience: "users" })}>Clientes específicos ({f.userIds.length})</Button>
              </div>
              {f.audience === "users" && <div className="mt-3 rounded-md border border-border p-3">
                <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar por nome ou e-mail" className={field} />
                <div className="mt-2 max-h-56 overflow-y-auto">{found.map((p) => <label key={p.id} className="flex items-center gap-3 py-1.5"><input type="checkbox" checked={f.userIds.includes(p.id)} onChange={(e) => setF({ ...f, userIds: e.target.checked ? [...f.userIds, p.id] : f.userIds.filter((x) => x !== p.id) })} /><span className="min-w-0 truncate">{p.name || "Sem nome"} <span className="text-muted-foreground">{p.email}</span></span>{p.online && <span className="ml-auto text-xs text-success">online</span>}</label>)}</div>
              </div>}
            </fieldset>
            <div><Button disabled={busy} onClick={() => void send()}>{busy ? <Loader2 className="animate-spin" /> : <Send />}Enviar aviso</Button></div>
          </div>
          <div><p className="mb-3 text-sm text-muted-foreground">Prévia na tela do Windows</p><div className="rounded-xl bg-[radial-gradient(circle_at_30%_20%,#0e7490,#0b3b4a)] p-5 pt-24"><GadgetPreview {...f} /></div></div>
        </div>
      </div>

      <div>
        <h3 className="text-lg font-semibold">Clientes conectados agora ({online.length})</h3>
        <div className="mt-3 flex flex-wrap gap-2">{online.length ? online.map((p) => <span key={p.id} className="rounded-full border border-success/40 px-3 py-1 text-xs"><span className="mr-1 text-success">●</span>{p.name || p.email}</span>) : <p className="text-sm text-muted-foreground">Nenhum computador conectado neste momento.</p>}</div>
      </div>

      <div>
        <h3 className="text-lg font-semibold">Avisos enviados</h3>
        {!data && <Loader2 className="mt-4 animate-spin" />}
        <div className="mt-3 divide-y divide-border">{data?.notices.map((n) => (
          <div key={n.id} className="py-4">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
              <button className="min-w-0 text-left" onClick={() => setOpen(open === n.id ? null : n.id)}>
                <b className="block truncate">{n.title}</b>
                <span className="text-xs text-muted-foreground">{when(n.created_at)} · {n.audience === "all" ? "Todos" : "Específicos"} · {n.stats.received}/{n.stats.targets} receberam · {n.stats.seen} viram · {n.stats.clicked} clicaram{n.expires_at && Date.parse(n.expires_at) < Date.now() ? " · expirado" : ""}</span>
              </button>
              <Button size="icon" variant="ghost" aria-label="Apagar aviso" onClick={() => { if (confirm("Apagar este aviso? Quem ainda não recebeu não verá mais.")) void run({ action: "delete", id: n.id }, "Aviso apagado."); }}><Trash2 /></Button>
            </div>
            {open === n.id && <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[820px] text-left text-sm"><thead className="text-xs text-muted-foreground"><tr><th className="py-2">Cliente</th><th>Agora</th><th>Recebeu</th><th>Como recebeu</th><th>Viu</th><th>Fechou</th><th>Clicou</th><th>Último acesso</th></tr></thead><tbody>{n.rows.map((r) => (
              <tr key={r.id} className="border-t border-border"><td className="py-2"><b>{r.name || "Sem nome"}</b><span className="block text-xs text-muted-foreground">{r.email}</span></td><td className={r.online ? "text-success" : "text-muted-foreground"}>{r.online ? "Online" : "Offline"}</td><td>{when(r.deliveredAt)}</td><td>{r.deliveredAt ? (r.deliveredOnline ? "Estava online" : "Recebeu ao ligar (estava offline)") : "Ainda não recebeu"}</td><td className={r.shownAt ? "text-success" : "text-muted-foreground"}>{r.shownAt ? when(r.shownAt) : "Não viu ainda"}</td><td>{when(r.closedAt)}</td><td>{when(r.clickedAt)}</td><td>{when(r.lastSeen)}{r.machine && <span className="block text-xs text-muted-foreground">{r.machine} · {r.os}</span>}</td></tr>
            ))}</tbody></table>{!n.rows.length && <p className="py-3 text-sm text-muted-foreground">Nenhum computador instalado entre os destinatários.</p>}</div>}
          </div>
        ))}{data && !data.notices.length && <p className="py-6 text-sm text-muted-foreground">Nenhum aviso enviado.</p>}</div>
      </div>
    </section>
  );
}

function CodeMessage({ id, value, onSave }: { id: string; value: string; onSave: (id: string, v: string) => void }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return <div className="grid w-full gap-2 sm:grid-cols-[minmax(0,1fr)_auto]"><input value={v} maxLength={500} onChange={(e) => setV(e.target.value)} placeholder="Aviso quando o código for travado (ex.: Seu teste acabou, adquira um plano)" className="min-w-0 rounded-md border border-input bg-background px-3 py-2 text-sm" /><Button variant="outline" disabled={v === value} onClick={() => onSave(id, v)}>Salvar aviso</Button></div>;
}

function CodeDays({ id, value, busy, onSave }: { id: string; value: number; busy: boolean; onSave: (id: string, days: number) => void }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return <span className="flex items-center gap-2 text-sm"><input type="number" aria-label="Dias de teste" min={1} max={365} value={v} onChange={(e) => setV(Math.max(1, Math.min(365, Number(e.target.value) || 1)))} className="w-16 rounded-md border border-input bg-background px-2 py-1.5" />{v === 1 ? "dia" : "dias"}{v !== value && <Button size="sm" variant="outline" disabled={busy} onClick={() => onSave(id, v)}>Salvar</Button>}</span>;
}
const STATUS: Record<NonNullable<Data>["codes"][number]["users"][number]["status"], { label: string; tone: string }> = {
  teste: { label: "Em teste", tone: "text-success" },
  travado: { label: "Travado", tone: "text-destructive" },
  encerrado: { label: "Teste encerrado", tone: "text-muted-foreground" },
  plano: { label: "Com plano", tone: "text-primary" },
};
function CodeUsers({ users }: { users: NonNullable<Data>["codes"][number]["users"] }) {
  if (!users.length) return <p className="text-sm text-muted-foreground">Ninguém se cadastrou neste teste ainda.</p>;
  return (
    <details className="group rounded-md border border-border">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-sm font-medium"><ChevronDown className="size-4 transition-transform group-open:rotate-180" />Ver quem se cadastrou ({users.length})</summary>
      <ul className="max-h-96 divide-y divide-border overflow-y-auto border-t border-border">{users.map((u) => (
        <li key={u.id} className="grid gap-1 px-3 py-2 text-sm sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-4">
          <span className="min-w-0"><span className="block truncate font-medium">{u.name}</span><span className="block truncate text-xs text-muted-foreground">{u.email || "—"}</span></span>
          <span className="text-xs text-muted-foreground sm:text-right"><b className={STATUS[u.status].tone}>{STATUS[u.status].label}</b> · entrou {when(u.claimedAt)}{u.expiresAt && <> · até {when(u.expiresAt)}</>}</span>
        </li>
      ))}</ul>
    </details>
  );
}

export function PromoCodesAdmin() {
  const { data, busy, run } = useNoticesData();
  const [code, setCode] = useState(""); const [days, setDays] = useState(7); const [message, setMessage] = useState("");
  return (
    <section>
      <h2 className="text-xl font-semibold">Códigos promocionais (teste grátis do localhost)</h2>
      <p className="mt-2 text-sm text-muted-foreground">O cliente digita o código na área dele e ganha acesso grátis pelos dias definidos. Cada cadastro e cada IP usam um teste só. Ao travar um código, todos que estão usando perdem o acesso na hora e veem o aviso que você escrever.</p>
      {data && (() => { const w = data.codes.find((c) => c.code === data.signupTrial.code); const span = w ? (w.days === 1 ? "24 horas" : `${w.days} dias`) : "24 horas"; return (
        <div className="mt-6 space-y-4 rounded-md border border-border p-4">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4">
            <div className="min-w-0"><h3 className="font-semibold">Teste grátis inicial em todo cadastro novo</h3><p className="mt-1 text-sm text-muted-foreground">{data.signupTrial.enabled ? <>Ligado: o cadastro já vem com o código <code className="font-mono text-primary">{data.signupTrial.code}</code> preenchido e travado, e a conta entra com {span} grátis.</> : "Desligado: cadastros novos só usam o MotionMRO depois que você ativar um plano. Quem já está em teste continua até o fim do prazo."}</p></div>
            <label className="flex shrink-0 items-center gap-3 text-sm">{data.signupTrial.enabled ? "Ligado" : "Desligado"}<Switch aria-label="Teste grátis no cadastro" disabled={busy} checked={data.signupTrial.enabled} onCheckedChange={(enabled) => void run({ action: "signupTrial", enabled }, enabled ? "Teste grátis do cadastro ligado." : "Teste grátis do cadastro desligado.")} /></label>
          </div>
          {w && <>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-border pt-4">
              <span className="flex flex-wrap items-center gap-2 text-sm">Duração do teste:<CodeDays id={w.id} value={w.days} busy={busy} onSave={(id, days) => void run({ action: "codeUpdate", id, days }, "Duração do teste salva. Vale para os próximos cadastros.")} /></span>
              <span className="mr-auto text-sm text-muted-foreground"><b className="text-foreground">{w.activeUsers}</b> em teste agora · {w.claims} cadastros no total</span>
              <Button variant={w.enabled ? "destructive" : "default"} disabled={busy} onClick={() => { if (w.enabled && !confirm(`Travar o teste inicial? ${w.activeUsers} cliente(s) perdem o acesso agora e verão o aviso para falar com o administrador. Cadastros novos também ficam sem teste.`)) return; void run({ action: "codeUpdate", id: w.id, enabled: !w.enabled }, w.enabled ? "Teste travado para todos." : "Teste liberado de novo."); }}>{w.enabled ? "Travar acesso de todos no teste" : "Liberar o teste de novo"}</Button>
            </div>
            {!w.enabled && <p className="text-sm text-destructive">Travado: quem estava no teste vê o aviso abaixo com o botão do WhatsApp do suporte, e cadastros novos entram sem teste.</p>}
            <CodeMessage id={w.id} value={w.message} onSave={(id, v) => void run({ action: "codeUpdate", id, message: v }, "Aviso salvo.")} />
            <CodeUsers users={w.users} />
          </>}
        </div>
      ); })()}
      <div className="my-6 grid gap-3 sm:grid-cols-[minmax(0,1fr)_120px] lg:grid-cols-[220px_120px_minmax(0,1fr)_auto]">
        <input aria-label="Código" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="Ex.: TESTE7" className="min-w-0 rounded-md border border-input bg-background px-3 py-2 text-sm" />
        <label className="flex items-center gap-2 text-sm"><input type="number" min={1} max={365} value={days} onChange={(e) => setDays(Math.max(1, Math.min(365, Number(e.target.value) || 1)))} className="w-16 rounded-md border border-input bg-background px-2 py-2" />dias</label>
        <input aria-label="Aviso ao travar" value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Aviso ao travar (opcional)" className="min-w-0 rounded-md border border-input bg-background px-3 py-2 text-sm" />
        <Button disabled={busy || code.length < 4} onClick={async () => { if (await run({ action: "codeCreate", code, days, message }, "Código criado.")) { setCode(""); setMessage(""); } }}><Plus />Criar código</Button>
      </div>
      {!data && <Loader2 className="animate-spin" />}
      <div className="divide-y divide-border">{data?.codes.map((c) => (
        <div key={c.id} className="space-y-3 py-4">
          <div className="flex flex-wrap items-center gap-4">
            <code className="font-mono text-primary">{c.code}</code>
            <Button size="icon" variant="ghost" aria-label={`Copiar ${c.code}`} onClick={() => { void navigator.clipboard.writeText(c.code); toast.success("Código copiado."); }}><Copy /></Button>
            <CodeDays id={c.id} value={c.days} busy={busy} onSave={(id, days) => void run({ action: "codeUpdate", id, days }, "Duração salva. Vale para os próximos resgates.")} />{c.code === data.signupTrial.code && <span className="rounded-sm border border-border px-2 py-1 text-xs text-muted-foreground">Cadastro automático</span>}
            <span className="mr-auto text-sm text-muted-foreground"><b className="text-foreground">{c.activeUsers}</b> usando agora · {c.claims} resgates no total</span>
            <label className="flex items-center gap-3 text-sm">{c.enabled ? "Liberado" : "Travado"}<Switch checked={c.enabled} onCheckedChange={(enabled) => { if (!enabled && c.activeUsers && !confirm(`Travar ${c.code}? ${c.activeUsers} cliente(s) perdem o acesso agora e verão o aviso.`)) return; void run({ action: "codeUpdate", id: c.id, enabled }, enabled ? "Código liberado." : "Código travado para todos."); }} /></label>
          </div>
          <CodeMessage id={c.id} value={c.message} onSave={(id, v) => void run({ action: "codeUpdate", id, message: v }, "Aviso salvo.")} />
          <CodeUsers users={c.users} />
        </div>
      ))}{data && !data.codes.length && <p className="py-6 text-sm text-muted-foreground">Nenhum código criado.</p>}</div>
    </section>
  );
}
