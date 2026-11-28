import { describe, expect, it } from "vitest";
import { canRegenerateScene } from "./access";
describe("regenerar cena", () => {
  it("bloqueia contas de teste sem plano", () => { expect(canRegenerateScene("none")).toBe(false); expect(canRegenerateScene(undefined)).toBe(false); });
  it("libera clientes com plano ativo", () => { expect(canRegenerateScene("starter")).toBe(true); });
});
