import { describe, it, expect } from "vitest";
import {
  compactVideo,
  deleteVideo,
  speedVideo,
  splitVideo,
  trimVideo,
  videoAssembly,
  videoClips,
  videoPoint,
  retimeVideoSpeech,
} from "./videoEdits";
import type { EditorProject } from "./editor";
const project = (): EditorProject => ({
  id: "e",
  modulo: "overlay",
  alvoId: "p",
  nome: "Test",
  largura: 320,
  altura: 180,
  duracao: 6,
  criadoEm: 1,
  atualizadoEm: 1,
  tracks: [
    {
      id: "original",
      tipo: "video",
      nome: "Original",
      volume: 1,
      grave: 0,
      agudo: 0,
      mudo: true,
      oculto: true,
      originalVideo: true,
      clips: [],
    },
    {
      id: "v",
      tipo: "video",
      nome: "Editado",
      volume: 1,
      grave: 0,
      agudo: 0,
      mudo: false,
      clips: [0, 1, 2].map((i) => ({
        id: String(i),
        assetId: "p",
        nome: `Trecho ${i}`,
        inicio: i * 2,
        offset: i * 2,
        duracao: 2,
        sourceDuration: 6,
        volume: 1,
        grave: 0,
        agudo: 0,
        videoParts: [{ offset: i * 2, duration: 2, speed: 1 }],
      })),
    },
  ],
});
describe("Revisão local de vídeo", () => {
  it("2× shortens only the selected clip and ripples following clips", () => {
    const p = speedVideo(project(), ["1"], 2);
    expect(p.duracao).toBe(5);
    expect(videoClips(p).map((c) => [c.inicio, c.duracao])).toEqual([
      [0, 2],
      [2, 1],
      [3, 2],
    ]);
    expect(p.tracks[0]?.oculto).toBe(true);
  });
  it("maps edited time to accelerated source time", () => {
    expect(videoPoint(speedVideo(project(), ["1"], 2), 2.5).source).toBe(3);
  });
  it("splits accelerated source without losing any frames", () => {
    const p = splitVideo(speedVideo(project(), ["1"], 2), "1", 2.5);
    expect(videoAssembly(p).slice(1, 3)).toEqual([
      { offset: 2, duration: 1, speed: 2 },
      { offset: 3, duration: 1, speed: 2 },
    ]);
    expect(p.duracao).toBe(5);
  });
  it("trims accelerated video in source seconds", () => {
    const p = trimVideo(speedVideo(project(), ["1"], 2), "1", "inicio", 2.5);
    expect(videoAssembly(p)[1]).toEqual({ offset: 3, duration: 1, speed: 2 });
    expect(p.duracao).toBe(4.5);
  });
  it("compacts selected consecutive clips into one while keeping mixed speeds", () => {
    const p = compactVideo(speedVideo(project(), ["1"], 2), ["0", "1"]);
    expect(videoClips(p)).toHaveLength(2);
    expect(videoAssembly(p)).toEqual(videoAssembly(speedVideo(project(), ["1"], 2)));
    expect(videoClips(p)[0]?.duracao).toBe(3);
  });
  it("rejects nonconsecutive compacting to avoid changing speech order", () => {
    expect(() => compactVideo(project(), ["0", "2"])).toThrow("consecutivos");
  });
  it("removes selected video clips and closes empty time", () => {
    const p = deleteVideo(project(), ["1"]);
    expect(p.duracao).toBe(4);
    expect(videoClips(p)[1]?.inicio).toBe(2);
    expect(videoAssembly(p)[1]?.offset).toBe(4);
  });
  it("refuses deleting the entire video", () => {
    expect(() => deleteVideo(project(), ["0", "1", "2"])).toThrow("pelo menos um");
  });
  it("retimes speech to speed and excludes deleted source ranges", () => {
    const p = speedVideo(deleteVideo(project(), ["1"]), ["2"], 2);
    expect(
      retimeVideoSpeech(
        [
          { inicio: 0, fim: 1, texto: "A" },
          { inicio: 2, fim: 3, texto: "Descartada" },
          { inicio: 4, fim: 6, texto: "B" },
        ],
        videoAssembly(p),
      ),
    ).toEqual([
      { inicio: 0, fim: 1, texto: "A" },
      { inicio: 2, fim: 3, texto: "B" },
    ]);
  });
  it("rejects invalid speeds instead of corrupting timing", () => {
    expect(() => speedVideo(project(), ["1"], 0)).toThrow();
    expect(() => speedVideo(project(), ["1"], NaN)).toThrow();
  });
});

describe("overlays survive later cuts", async () => {
  const { retimeOverlays } = await import("./videoEdits");
  it("moves kept overlays to the new timeline and drops ones whose stretch was cut", () => {
    const overlays = [{ id: "a", inicio: 2, fim: 4 }, { id: "b", inicio: 11, fim: 13 }, { id: "c", inicio: 21, fim: 23 }];
    // Keep 0-10s and 20-30s; 10-20s is removed.
    const kept = retimeOverlays(overlays, [{ offset: 0, duration: 10, speed: 1 }, { offset: 20, duration: 10, speed: 1 }]);
    expect(kept.map((o) => [o.id, o.inicio, o.fim])).toEqual([["a", 2, 4], ["c", 11, 13]]);
  });
});
