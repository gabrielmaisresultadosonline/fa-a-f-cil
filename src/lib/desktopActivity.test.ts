import { describe, expect, it, vi } from "vitest";
import { ACTIVITY_INTERVAL_MS, createActivityReporter } from "./desktopActivity";

describe("sinal de uso do localhost", () => {
  it("avisa no primeiro movimento e no máximo uma vez por minuto", () => {
    let t = 0; const send = vi.fn();
    const report = createActivityReporter(send, () => t);
    expect(report()).toBe(true);
    t = ACTIVITY_INTERVAL_MS - 1; expect(report()).toBe(false);
    t = ACTIVITY_INTERVAL_MS; expect(report()).toBe(true);
    expect(send).toHaveBeenCalledTimes(2);
  });
});
