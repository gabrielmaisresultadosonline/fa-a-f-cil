import { describe, expect, it } from "vitest";
import { effectsCss, isNeutral, NEUTRAL_EFFECTS, normalizeEffects, sameEffects } from "./videoEffects";

describe("exposição do vídeo", () => {
  it("aceita exposição positiva e negativa na prévia", () => {
    expect(effectsCss({ ...NEUTRAL_EFFECTS, exposicao: 1 })).toContain("brightness(2.000)");
    expect(effectsCss({ ...NEUTRAL_EFFECTS, exposicao: -1 })).toContain("brightness(0.500)");
  });

  it("limita a exposição a -2 e +2 EV", () => {
    expect(normalizeEffects({ exposicao: -9 }).exposicao).toBe(-2);
    expect(normalizeEffects({ exposicao: 9 }).exposicao).toBe(2);
  });

  it("detecta exposição pendente sem alterar projetos antigos", () => {
    expect(isNeutral({ brilho: 0, contraste: 1, saturacao: 1, filtro: "nenhum" })).toBe(true);
    expect(sameEffects(NEUTRAL_EFFECTS, { ...NEUTRAL_EFFECTS, exposicao: 0.25 })).toBe(false);
  });
});
