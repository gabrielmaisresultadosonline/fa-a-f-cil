import { describe, it, expect, vi, afterEach } from "vitest";
import { fetchWithRetry, isTransient } from "./netRetry.server";
afterEach(() => vi.unstubAllGlobals());
describe("fetchWithRetry", () => {
  it("retries a dropped connection and succeeds", async () => {
    vi.useFakeTimers();
    const f = vi.fn().mockRejectedValueOnce(Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNRESET" } })).mockResolvedValue(new Response("ok"));
    vi.stubGlobal("fetch", f);
    const p = fetchWithRetry("a OpenAI", "https://x", () => ({}));
    await vi.runAllTimersAsync();
    expect(await (await p).text()).toBe("ok"); expect(f).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });
  it("gives a clear message instead of 'fetch failed' after all attempts", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("fetch failed")));
    const p = fetchWithRetry("a OpenAI", "https://x", () => ({}), 2);
    const check = expect(p).rejects.toThrow(/Sem conexão estável com a OpenAI/);
    await vi.runAllTimersAsync(); await check;
    vi.useRealTimers();
  });
  it("does not treat a validation error as transient", () => { expect(isTransient(new Error("Áudio inválido"))).toBe(false); });
});
