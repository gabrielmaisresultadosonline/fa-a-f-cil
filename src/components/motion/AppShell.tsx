import { Link, useLocation } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import {
  Clapperboard,
  CreditCard,
  FolderOpen,
  GraduationCap,
  Layers,
  LayoutDashboard,
  ListVideo,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Settings2,
  ShieldCheck,
  Sparkles,
  Terminal,
  UserRound,
  Wallet,
} from "lucide-react";
import { acompanharFila, listJobMetadata, onQueue } from "@/lib/queue";
import { Button } from "@/components/ui/button";
import { useAccount } from "./AccountProvider";
import { DesktopControlGate } from "./DesktopControlGate";
import { DesktopWelcome } from "./DesktopWelcome";
import { ThemeToggle } from "./ThemeToggle";

const NAV = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/novo", label: "Motion IA", icon: Sparkles },
  { to: "/overlay", label: "Video Overlay IA", icon: Layers },
  { to: "/projetos", label: "Meus projetos", icon: FolderOpen },
  { to: "/fila", label: "Fila de renderização", icon: ListVideo },
  { to: "/planos", label: "Planos", icon: CreditCard },
] as const;
const ADMIN_NAV = [
  { to: "/admin/painel", label: "Administração", icon: ShieldCheck },
  { to: "/admin/custos", label: "Custos e consumo", icon: Wallet },
  { to: "/dashboard", label: "Abrir estúdio", icon: LayoutDashboard },
] as const;

export function AppShell({ children, title, actions }: { children: ReactNode; title: string; actions?: ReactNode }) {
  const { info, signOut } = useAccount();
  const location = useLocation();
  const admin = location.pathname.startsWith("/admin");
  const local = info?.localInstallation === true;
  const [menuOpen, setMenuOpen] = useState(false);
  const [fila, setFila] = useState(0);
  const localNav = [
    ...NAV.filter((item) => item.to !== "/planos"),
    { to: "/aulas" as const, label: "Tutoriais", icon: GraduationCap },
    { to: "/perfil" as const, label: "Perfil", icon: UserRound },
    { to: "/admin/painel" as const, label: "Configurações", icon: Settings2 },
  ];
  const nav = local ? localNav : admin ? ADMIN_NAV : NAV;

  useEffect(() => {
    if (admin) return;
    const update = () => listJobMetadata().then((jobs) => setFila(jobs.filter((job) => ["enviando", "na fila", "renderizando"].includes(job.status)).length)).catch(() => {});
    void update();
    const stop = acompanharFila();
    const off = onQueue(update);
    return () => { stop(); off(); };
  }, [admin]);

  useEffect(() => { setMenuOpen(false); }, [location.pathname]);
  useEffect(() => {
    if (!menuOpen) return;
    const timer = window.setTimeout(() => setMenuOpen(false), 8000);
    return () => window.clearTimeout(timer);
  }, [menuOpen]);

  return (
    <>
      <DesktopControlGate />
      <div id="studio-content" className="flex min-h-screen bg-background text-foreground">
        <aside className={`sticky top-0 hidden h-screen shrink-0 flex-col border-r border-sidebar-border bg-sidebar transition-[width] duration-200 md:flex ${menuOpen ? "w-60" : "w-20"}`} aria-label="Menu lateral">
          <div className={`flex py-4 ${menuOpen ? "justify-start px-4" : "justify-center"}`}>
            <ThemeToggle withLabel={menuOpen} />
          </div>
          <Link
            to={admin ? "/admin/painel" : "/dashboard"}
            aria-label="MotionMRO"
            className={`flex items-center gap-3 rounded-md py-3 ${menuOpen ? "px-5" : "justify-center"}`}
          >
            <Clapperboard className="h-7 w-7 shrink-0 text-primary" />
            {menuOpen && <span className="min-w-0">
              <span className="block whitespace-nowrap text-xl font-bold">Motion<span className="text-primary">MRO</span></span>
              <span className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">{admin ? "Administração" : "Estúdio de vídeo"}</span>
            </span>}
          </Link>
          <nav className="mt-3 space-y-1 px-3" aria-label="Navegação principal">
            <Button
              type="button"
              variant="ghost"
              size={menuOpen ? "default" : "icon"}
              aria-label={menuOpen ? "Recolher menu" : "Expandir menu"}
              title={menuOpen ? "Recolher menu" : "Expandir menu"}
              onClick={() => setMenuOpen((open) => !open)}
              className={`mb-2 text-muted-foreground ${menuOpen ? "w-full justify-start" : "w-full"}`}
            >
              {menuOpen ? <PanelLeftClose /> : <PanelLeftOpen />}
              {menuOpen && "Recolher menu"}
            </Button>
            {nav.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                preload="intent"
                activeOptions={{ exact: true }}
                aria-label={item.label}
                title={menuOpen ? undefined : item.label}
                onClick={() => setMenuOpen(false)}
                className={`relative flex items-center gap-3 rounded-md py-3 text-sm text-muted-foreground hover:bg-sidebar-accent data-[status=active]:bg-sidebar-accent data-[status=active]:text-primary ${menuOpen ? "px-3" : "justify-center"}`}
              >
                <item.icon className="h-4 w-4 shrink-0" />
                {menuOpen && item.label}
                {item.to === "/fila" && fila > 0 && <span className={menuOpen ? "ml-auto font-mono text-xs" : "absolute right-1 top-1 rounded-full bg-primary px-1 font-mono text-[9px] text-primary-foreground"}>{fila}</span>}
              </Link>
            ))}
          </nav>
          <div className={`mt-auto border-t border-border ${menuOpen ? "p-4" : "flex flex-col items-center gap-2 p-3"}`}>
            {menuOpen && <>
              <p className="truncate text-sm font-medium">{info?.profile.name}</p>
              <p className="mt-1 truncate text-xs text-muted-foreground">{info?.profile.email}</p>
            </>}
            {local && <Button asChild variant="ghost" size={menuOpen ? "sm" : "icon"} className={menuOpen ? "mt-3 w-full justify-start text-muted-foreground" : "text-muted-foreground"}>
              <Link to="/logs" target="_blank" aria-label="Logs" title="Logs"><Terminal />{menuOpen && "Logs"}</Link>
            </Button>}
            <Button variant="ghost" size={menuOpen ? "default" : "icon"} className={menuOpen ? "mt-3 w-full justify-start" : ""} aria-label="Sair" title="Sair" onClick={() => void signOut()}>
              <LogOut />{menuOpen && "Sair"}
            </Button>
          </div>
        </aside>
        <div className="min-w-0 flex-1">
          <header className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 border-b border-border bg-background/95 px-4 py-4 backdrop-blur sm:px-6">
            {local && <DesktopWelcome name={info?.profile.name || ""} />}
            <nav className="flex w-full flex-wrap gap-1 md:hidden" aria-label="Navegação móvel">
              {nav.map((item) => <Button key={item.to} asChild variant="ghost" size="icon"><Link to={item.to} aria-label={item.label} title={item.label}><item.icon /></Link></Button>)}
              <Button variant="ghost" size="icon" aria-label="Sair" onClick={() => void signOut()}><LogOut /></Button>
            </nav>
            <h1 className="min-w-0 break-words text-lg font-semibold">{title}</h1>
            <div className="flex max-w-full flex-wrap items-center gap-2">
              {actions}
              <span className="md:hidden"><ThemeToggle /></span>
              {local && <Button asChild variant="ghost" size="icon" className="md:hidden"><Link to="/logs" target="_blank" aria-label="Logs"><Terminal /></Link></Button>}
            </div>
          </header>
          <main className="min-w-0 p-4 sm:p-6">{children}</main>
        </div>
      </div>
    </>
  );
}
