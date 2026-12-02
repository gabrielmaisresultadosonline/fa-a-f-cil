import { beforeEach, expect, it, vi } from "vitest";
import { finalizeVideo } from "./finalizeVideo";
import type { EditorProject } from "./editor";
import type { OverlayProject } from "./overlays";
const mocks = vi.hoisted(() => ({ fetch: vi.fn(), saveOverlay: vi.fn(), saveEditor: vi.fn() }));
vi.mock("./renderAuth", () => ({ renderFetch: mocks.fetch }));
vi.mock("./serverRender", () => ({ servidorUrl: () => "/render" }));
vi.mock("./overlays", () => ({ saveOverlay: mocks.saveOverlay }));
vi.mock("./editor", () => ({ saveEditor: mocks.saveEditor }));
const editor = (): EditorProject => ({
  id: "e",
  modulo: "overlay",
  alvoId: "p",
  nome: "Teste",
  largura: 320,
  altura: 180,
  duracao: 1,
  criadoEm: 1,
  atualizadoEm: 1,
  videoDirty: true,
  tracks: [
    {
      id: "v",
      tipo: "video",
      nome: "V",
      volume: 1,
      grave: 0,
      agudo: 0,
      mudo: false,
      clips: [
        {
          id: "c",
          assetId: "p",
          nome: "C",
          inicio: 0,
          offset: 0,
          duracao: 1,
          sourceDuration: 2,
          volume: 1,
          grave: 0,
          agudo: 0,
          videoParts: [{ offset: 0, duration: 2, speed: 2 }],
        },
      ],
    },
  ],
});
const overlay = (): OverlayProject => ({
  id: "p",
  nome: "Teste",
  criadoEm: 1,
  atualizadoEm: 1,
  video: new Blob(["original"]),
  largura: 320,
  altura: 180,
  duracao: 2,
  sons: false,
  transcricao: [{ inicio: 0, fim: 2, texto: "Fala." }],
  overlays: [],
  status: "rascunho",
  log: [],
});
beforeEach(() => {
  vi.resetAllMocks();
});
it("bakes selected speed, saves before publishing and retimes transcript to measured output", async () => {
  const p = overlay(),
    original = p.video,
    progress = vi.fn();
  mocks.fetch
    .mockResolvedValueOnce(Response.json({ tarefa: "job" }))
    .mockResolvedValueOnce(
      Response.json({ fase: "concluido", progresso: 100, duracao: 1.02, durations: [1.02] }),
    )
    .mockResolvedValueOnce(new Response("complete-video"));
  const result = await finalizeVideo(editor(), p, new AbortController().signal, progress);
  const form = mocks.fetch.mock.calls[0]?.[1].body as FormData;
  expect(JSON.parse(String(form.get("cuts")))).toEqual([{ inicio: 0, fim: 2, speed: 2 }]);
  expect(result.overlay.originalVideo).toBe(original);
  expect(p.video).toBe(original);
  expect(result.overlay.transcricao).toEqual([{ inicio: 0, fim: 1, texto: "Fala." }]);
  expect(result.editor.videoDirty).toBe(false);
  expect(result.editor.duracao).toBe(1.02);
  expect(result.editor.videoRevision).toBe(result.overlay.videoRevision);
  expect(result.editor.tracks[0]?.clips[0]?.videoParts).toEqual([
    { offset: 0, duration: 1.02, speed: 1 },
  ]);
  expect(mocks.saveOverlay).toHaveBeenCalledBefore(mocks.saveEditor);
  expect(progress).toHaveBeenLastCalledWith(100);
});
it("never publishes or reports complete when the edited output cannot be read", async () => {
  const p = overlay(),
    progress = vi.fn();
  mocks.fetch
    .mockResolvedValueOnce(Response.json({ tarefa: "job" }))
    .mockResolvedValueOnce(
      Response.json({ fase: "concluido", progresso: 100, duracao: 1, durations: [1] }),
    )
    .mockResolvedValueOnce(new Response("", { status: 503 }));
  await expect(finalizeVideo(editor(), p, new AbortController().signal, progress)).rejects.toThrow(
    "abrir",
  );
  expect(mocks.saveOverlay).not.toHaveBeenCalled();
  expect(mocks.saveEditor).not.toHaveBeenCalled();
  expect(progress).not.toHaveBeenCalledWith(100);
});
it("leaves unchanged video alone when there are no pending edits", async () => {
  const e = { ...editor(), videoDirty: false },
    p = overlay();
  expect(await finalizeVideo(e, p, new AbortController().signal, vi.fn())).toEqual({
    editor: e,
    overlay: p,
  });
  expect(mocks.fetch).not.toHaveBeenCalled();
});
it("applies a new look to the unfiltered video without touching cuts or overlays", async () => {
  const unfiltered = new Blob(["sem-efeito"]);
  const p = { ...overlay(), videoSemEfeitos: unfiltered, overlays: [{ id: "o" }] as unknown as OverlayProject["overlays"], status: "pronto" as const };
  const e = { ...editor(), videoDirty: false, efeitosVideo: { brilho: 0.2, contraste: 1.3, saturacao: 1, exposicao: 0.5, filtro: "pb" as const }, efeitosAplicados: { brilho: 0.1, contraste: 1, saturacao: 1, exposicao: 0, filtro: "nenhum" as const } };
  mocks.fetch
    .mockResolvedValueOnce(Response.json({ tarefa: "job" }))
    .mockResolvedValueOnce(Response.json({ fase: "concluido", progresso: 100, duracao: 2, durations: [2] }))
    .mockResolvedValueOnce(new Response("styled"));
  const result = await finalizeVideo(e, p, new AbortController().signal, vi.fn());
  const form = mocks.fetch.mock.calls[0]?.[1].body as FormData;
  expect(form.get("video")).toBeInstanceOf(Blob);
  expect((form.get("video") as Blob).size).toBe(unfiltered.size);
  expect(JSON.parse(String(form.get("effects")))).toEqual({ brilho: 0.2, contraste: 1.3, saturacao: 1, exposicao: 0.5, filtro: "pb" });
  expect(result.overlay.overlays).toHaveLength(1);
  expect(result.overlay.status).toBe("pronto");
  expect(result.overlay.videoSemEfeitos).toBe(unfiltered);
  expect(result.editor.efeitosAplicados).toEqual(e.efeitosVideo);
});
it("removing the look restores the unfiltered video without a new render", async () => {
  const unfiltered = new Blob(["sem-efeito"]);
  const p = { ...overlay(), videoSemEfeitos: unfiltered };
  const e = { ...editor(), videoDirty: false, efeitosVideo: { brilho: 0, contraste: 1, saturacao: 1, exposicao: 0, filtro: "nenhum" as const }, efeitosAplicados: { brilho: 0.2, contraste: 1, saturacao: 1, exposicao: 0, filtro: "nenhum" as const } };
  const result = await finalizeVideo(e, p, new AbortController().signal, vi.fn());
  expect(mocks.fetch).not.toHaveBeenCalled();
  expect(result.overlay.video).toBe(unfiltered);
  expect(result.overlay.videoSemEfeitos).toBeUndefined();
});
