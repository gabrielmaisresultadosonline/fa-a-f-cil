import { describe, expect, it } from "vitest";
import type { EditorClip, EditorProject, EditorTrack } from "./editor";
import { deleteSelectedClips, duplicateSelectedClips, moveClipsBy } from "./editorSelection";

function clip(id: string, inicio: number, duracao = 2): EditorClip {
  return {
    id,
    assetId: id,
    nome: id,
    inicio,
    offset: inicio,
    duracao,
    sourceDuration: 20,
    volume: 1,
    grave: 0,
    agudo: 0,
  };
}

function track(id: string, tipo: EditorTrack["tipo"], clips: EditorClip[]): EditorTrack {
  return { id, tipo, nome: id, volume: 1, grave: 0, agudo: 0, mudo: false, clips };
}

function project(): EditorProject {
  return {
    id: "editor",
    modulo: "overlay",
    alvoId: "video",
    nome: "Seleção",
    largura: 1920,
    altura: 1080,
    duracao: 20,
    criadoEm: 1,
    atualizadoEm: 1,
    tracks: [
      track("video", "video", [
        { ...clip("v1", 0), videoParts: [{ offset: 0, duration: 2, speed: 1 }] },
        { ...clip("v2", 2), videoParts: [{ offset: 2, duration: 2, speed: 1 }] },
        { ...clip("v3", 4), videoParts: [{ offset: 4, duration: 2, speed: 1 }] },
      ]),
      track("music", "musica", [clip("a1", 1), clip("a2", 5, 3)]),
      track("recording", "gravacao", [clip("b1", 10)]),
    ],
  };
}

describe("seleção de vários trechos", () => {
  it("move os áudios selecionados juntos sem alterar os demais nem o vídeo", () => {
    const original = project();
    const moved = moveClipsBy(original, ["a1", "a2"], 2);
    expect(moved.tracks[1]?.clips.map((item) => item.inicio)).toEqual([3, 7]);
    expect(moved.tracks[2]?.clips[0]?.inicio).toBe(10);
    expect(moved.tracks[0]).toEqual(original.tracks[0]);
  });

  it("limita o grupo às bordas sem mudar a distância entre os trechos", () => {
    const original = project();
    const atStart = moveClipsBy(original, ["a1", "a2"], -8);
    expect(atStart.tracks[1]?.clips.map((item) => item.inicio)).toEqual([0, 4]);
    const atEnd = moveClipsBy(original, ["a1", "a2"], 30);
    expect(atEnd.tracks[1]?.clips.map((item) => item.inicio)).toEqual([13, 17]);
  });

  it("remove uma seleção mista em uma única edição e recompacta o vídeo", () => {
    const next = deleteSelectedClips(project(), ["v1", "a1", "b1"]);
    expect(next.tracks[0]?.clips.map((item) => [item.id, item.inicio])).toEqual([["v2", 0], ["v3", 2]]);
    expect(next.tracks[1]?.clips.map((item) => item.id)).toEqual(["a2"]);
    expect(next.tracks[2]?.clips).toEqual([]);
  });

  it("duplica vídeo e áudio na mesma camada sem mudar o conteúdo das cópias", () => {
    const original = project();
    const result = duplicateSelectedClips(original, ["v2", "a1"]);
    expect(result.project.tracks[0]?.clips.map((item) => item.nome)).toEqual(["v1", "v2", "v2 (cópia)", "v3"]);
    expect(result.project.tracks[1]?.clips.map((item) => [item.nome, item.inicio])).toEqual([["a1", 1], ["a2", 5], ["a1 (cópia)", 3]]);
    expect(result.ids).toHaveLength(2);
    expect(result.ids.every((id) => !original.tracks.flatMap((track) => track.clips).some((clip) => clip.id === id))).toBe(true);
  });

  it("duplica vários áudios em sequência depois da seleção", () => {
    const result = duplicateSelectedClips(project(), ["a1", "a2"]);
    const copies = result.project.tracks[1]?.clips.filter((clip) => result.ids.includes(clip.id));
    expect(copies?.map((item) => [item.inicio, item.duracao])).toEqual([[8, 2], [10, 3]]);
  });

  it("avisa quando não há espaço para duplicar o áudio depois da seleção", () => {
    const original = project();
    const track = original.tracks[2]!;
    track.clips = [clip("b1", 19, 1)];
    expect(() => duplicateSelectedClips(original, ["b1"])).toThrow("Não há espaço");
  });

  it("não permite remover todos os trechos do vídeo principal", () => {
    expect(() => deleteSelectedClips(project(), ["v1", "v2", "v3", "a1"])).toThrow("pelo menos um trecho de vídeo");
  });
});
