import { describe, expect, it } from "vitest";
import { assemblyCuts, setClipTransition, transitionAmount, TRANSITIONS } from "./videoTransitions";
import { splitVideo } from "./videoEdits";
import type { EditorProject } from "./editor";
// @ts-expect-error plain JS module shared with the render server
import { TRANSITION_IDS, transitionFilter } from "../../render-server/transitions.mjs";

const project = (): EditorProject => ({ id: "e", modulo: "overlay", alvoId: "o", nome: "T", largura: 1080, altura: 1920, duracao: 10, criadoEm: 1, atualizadoEm: 1,
  tracks: [{ id: "v", tipo: "video", nome: "Vídeo", volume: 1, grave: 0, agudo: 0, mudo: false, clips: [{ id: "c", assetId: "a", nome: "Trecho 1", inicio: 0, offset: 0, duracao: 10, sourceDuration: 10, volume: 1, grave: 0, agudo: 0 }] }] });

describe("video piece animations", () => {
  it("offers 10 effects, same list in preview and export", () => {
    expect(TRANSITIONS).toHaveLength(10);
    expect(TRANSITIONS.map((t) => t.id)).toEqual(TRANSITION_IDS);
  });
  it("puts the entry on the start and the exit on the end of the piece", () => {
    let p = setClipTransition(project(), "c", "entrada", "zoom_in");
    p = setClipTransition(p, "c", "saida", "dissolver");
    expect(p.videoDirty).toBe(true);
    expect(assemblyCuts(p)).toEqual([{ inicio: 0, fim: 10, speed: 1, entrada: "zoom_in", saida: "dissolver" }]);
  });
  it("after a cut in the middle, start keeps the entry and end keeps the exit", () => {
    let p = setClipTransition(setClipTransition(project(), "c", "entrada", "flash"), "c", "saida", "girar");
    p = splitVideo(p, "c", 4);
    expect(assemblyCuts(p)).toEqual([{ inicio: 0, fim: 4, speed: 1, entrada: "flash" }, { inicio: 4, fim: 10, speed: 1, saida: "girar" }]);
  });
  it("animates only near the edges", () => {
    const clip = { duracao: 10, transicaoEntrada: "dissolver" as const };
    expect(transitionAmount(clip, 0)?.amount).toBe(1);
    expect(transitionAmount(clip, 5)).toBeNull();
  });
  it("export refuses unknown effects", () => {
    expect(() => transitionFilter("explodir", undefined, 5, 640, 360)).toThrow();
  });
});
