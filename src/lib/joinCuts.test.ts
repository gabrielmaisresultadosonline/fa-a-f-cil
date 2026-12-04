import { describe, it, expect } from "vitest";
import { joinVideo, splitVideo, videoAssembly, videoClips } from "./videoEdits";
import { joinClip, splitClip, type EditorProject } from "./editor";

const base = (): EditorProject => ({
  id: "e", modulo: "overlay", alvoId: "p", nome: "T", largura: 320, altura: 180, duracao: 10, criadoEm: 1, atualizadoEm: 1,
  tracks: [
    { id: "v", tipo: "video", nome: "Vídeo", volume: 1, grave: 0, agudo: 0, mudo: false, clips: [{ id: "c", assetId: "a", nome: "Trecho 1", inicio: 0, offset: 0, duracao: 10, sourceDuration: 10, volume: 1, grave: 0, agudo: 0 }] },
    { id: "m", tipo: "audio", nome: "Áudios", volume: 1, grave: 0, agudo: 0, mudo: false, clips: [{ id: "s", assetId: "b", nome: "Som", inicio: 1, offset: 2, duracao: 6, sourceDuration: 20, volume: 1, grave: 0, agudo: 0 }] },
  ],
});

describe("desfazer recorte", () => {
  it("junta o vídeo recortado de volta no mesmo conteúdo", () => {
    const cut = splitVideo(base(), "c", 4);
    const second = videoClips(cut)[1]!;
    const joined = joinVideo(cut, second.id, "anterior");
    expect(videoClips(joined)).toHaveLength(1);
    expect(videoClips(joined)[0]!.nome).toBe("Trecho 1");
    expect(videoAssembly(joined).reduce((n, p) => n + p.duration, 0)).toBeCloseTo(10);
  });
  it("junta um áudio recortado com o trecho seguinte", () => {
    const cut = splitClip(base(), "s", 3);
    const joined = joinClip(cut, "s", "proximo");
    expect(joined.tracks[1]!.clips).toEqual([expect.objectContaining({ id: "s", inicio: 1, offset: 2, duracao: 6 })]);
  });
  it("recusa juntar áudios que não vieram do mesmo recorte", () => {
    expect(() => joinClip(base(), "s", "anterior")).toThrow();
    expect(() => joinVideo(base(), "c", "anterior")).toThrow();
  });
});
