import { supabase } from "@/integrations/supabase/client";
export type DesktopProfile = { expiresAt: string | null; plan: string; name: string; generated: number; rendered: number; generationMs: number | null; renderMs: number | null; storageBytes: number; reclaimableBytes: number; freeBytes: number | null };
export type DesktopLogs = { entries: { time: string; operation: string; status: number; elapsedMs: number; detail?: string }[]; services: Record<string,string>; youtube: string[]; cuts?: string[]; overlays?: string[] };
export async function desktopRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const { data } = await supabase.auth.getSession();
  if (!data.session) throw new Error("Entre novamente.");
  const r = await fetch(path, { ...init, headers: { ...init.headers, Authorization: `Bearer ${data.session.access_token}`, "Content-Type": "application/json" } });
  const body = await r.json();
  if (!r.ok) throw new Error(body.erro || "Não foi possível consultar o programa local.");
  return body as T;
}