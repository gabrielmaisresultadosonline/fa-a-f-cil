import { describe, expect, it } from "vitest";
import { savePendingTrial, takePendingTrial } from "./pendingTrial";

function memory() {
  const m = new Map<string, string>();
  return { setItem: (k: string, v: string) => void m.set(k, v), getItem: (k: string) => m.get(k) ?? null, removeItem: (k: string) => void m.delete(k) };
}
describe("código promocional do cadastro", () => {
  it("guarda o código digitado no cadastro e entrega uma única vez", () => {
    const s = memory();
    savePendingTrial(" teste0001 ", s);
    expect(takePendingTrial(s)).toBe("TESTE0001");
    expect(takePendingTrial(s)).toBeNull();
  });
  it("ignora campo vazio ou curto demais", () => {
    const s = memory();
    savePendingTrial("  ", s); savePendingTrial("ab", s);
    expect(takePendingTrial(s)).toBeNull();
  });
});
