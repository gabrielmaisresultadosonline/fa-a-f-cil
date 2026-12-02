// Server-only: transient network failures ("fetch failed", resets, timeouts) are retried with backoff and reported by service name.
const TRANSIENT = /fetch failed|ECONNRESET|ECONNREFUSED|ETIMEDOUT|EAI_AGAIN|ENOTFOUND|UND_ERR|socket|network|TimeoutError/i;
export function isTransient(e: unknown) {
  const err = e as { message?: string; name?: string; cause?: { code?: string; message?: string } };
  return TRANSIENT.test(`${err?.name ?? ""} ${err?.message ?? ""} ${err?.cause?.code ?? ""} ${err?.cause?.message ?? ""}`);
}
export async function fetchWithRetry(service: string, url: string, init: () => RequestInit, attempts = 4, timeoutMs = 180000) {
  let last: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      const r = await fetch(url, { ...init(), signal: AbortSignal.timeout(timeoutMs) });
      if (r.status >= 500 && i < attempts - 1) { last = new Error(`${service} ${r.status}`); await new Promise(res => setTimeout(res, 1500 * 2 ** i)); continue; }
      return r;
    } catch (e) {
      last = e;
      const code = (e as { cause?: { code?: string } })?.cause?.code ?? (e as Error)?.name ?? "erro";
      console.error(`[REDE] ${service} tentativa ${i + 1}/${attempts} falhou: ${code}`);
      if (!isTransient(e) || i === attempts - 1) break;
      await new Promise(res => setTimeout(res, 1500 * 2 ** i));
    }
  }
  if (isTransient(last)) throw new Error(`Sem conexão estável com ${service} após ${attempts} tentativas. Confira a internet do PC e clique em Continuar.`);
  throw last instanceof Error ? last : new Error(`${service} indisponível.`);
}
