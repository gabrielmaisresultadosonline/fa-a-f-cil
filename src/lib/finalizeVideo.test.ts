import { beforeEach, expect, it, vi } from "vitest";
import { finalizeVideo } from "./finalizeVideo";
import type { EditorProject } from "./editor";
import type { OverlayProject } from "./overlays";
const mocks = vi.hoisted(() => ({ fetch: vi.fn(), saveOverlay: vi.fn(), saveEditor: vi.fn() }));
vi.mock("./renderAuth", () => ({ renderFetch: mocks.fetch }));
vi.mock("./serverRender", () => ({ servidorUrl: () => "/render" }));
vi.mock("./overlays", () => ({ saveOverlay: mocks.saveOverlay, adoptSavedOverlays: async () => {}, restoreStoredOverlays: async () => false, overlayCount: (l: { html?: string }[]) => `${l.filter(o => o.html).length}/${l.length}` }));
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
async function sentPlan(call = 0) {
  const body = mocks.fetch.mock.calls[call]?.[1].body as Blob;
  const text = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(body);
  });
  return JSON.parse(text.slice(0, text.indexOf("\n"))) as { cuts: unknown[]; effects?: unknown };
}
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
  expect((await sentPlan()).cuts).toEqual([{ inicio: 0, fim: 2, speed: 2 }]);
  expect(result.overlay.originalVideo).toBe(original);
  expect(p.video).toBe(original);
  expect(result.overlay.transcricao).toEqual([{ inicio: 0, fim: 1, texto: "Fala." }]);
  expect(result.editor.videoDirty).toBe(false);
  expect(result.editor.duracao).toBe(1.02);
  expect(result.editor.videoRevision).toBe(result.overlay.videoRevision);
  expect(result.overlay.videoRevision).toBeTruthy();
  expect(result.overlay.videoRevision).not.toBe(p.videoRevision);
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
it("applies a new look without changing the timeline revision or saved overlays", async () => {
  const unfiltered = new Blob(["sem-efeito"]);
  const p = { ...overlay(), videoSemEfeitos: unfiltered, videoRevision: "revisao-dos-cortes", overlays: [{ id: "o", html: "<html>pronto</html>" }] as unknown as OverlayProject["overlays"], status: "pronto" as const };
  const e = { ...editor(), videoDirty: false, efeitosVideo: { brilho: 0.2, contraste: 1.3, saturacao: 1, exposicao: 0.5, filtro: "pb" as const }, efeitosAplicados: { brilho: 0.1, contraste: 1, saturacao: 1, exposicao: 0, filtro: "nenhum" as const } };
  mocks.fetch
    .mockResolvedValueOnce(Response.json({ tarefa: "job" }))
    .mockResolvedValueOnce(Response.json({ fase: "concluido", progresso: 100, duracao: 2, durations: [2] }))
    .mockResolvedValueOnce(new Response("styled"));
  const result = await finalizeVideo(e, p, new AbortController().signal, vi.fn(), { bakeEffects: true });
  const plan = await sentPlan();
  expect(plan.effects).toEqual({ brilho: 0.2, contraste: 1.3, saturacao: 1, exposicao: 0.5, filtro: "pb" });
  expect(result.overlay.overlays).toBe(p.overlays);
  expect(result.overlay.overlays).toHaveLength(1);
  expect(result.overlay.status).toBe("pronto");
  expect(result.overlay.videoRevision).toBe("revisao-dos-cortes");
  expect(result.editor.videoRevision).toBe("revisao-dos-cortes");
  expect(result.editor.tracks).toBe(e.tracks);
  expect(result.overlay.videoSemEfeitos).toBe(unfiltered);
  expect(result.editor.efeitosAplicados).toEqual(e.efeitosVideo);
  expect(mocks.saveOverlay).toHaveBeenCalledWith(expect.objectContaining({ overlays: p.overlays, videoRevision: "revisao-dos-cortes" }), undefined, expect.anything());
  expect(mocks.saveEditor).toHaveBeenCalledWith(expect.objectContaining({ tracks: e.tracks, videoRevision: "revisao-dos-cortes" }));
});
it("removing the look restores the unfiltered video without a new render", async () => {
  const unfiltered = new Blob(["sem-efeito"]);
  const p = { ...overlay(), videoSemEfeitos: unfiltered, videoRevision: "revisao-dos-cortes", overlays: [{ id: "o", html: "<html>pronto</html>" }] as unknown as OverlayProject["overlays"] };
  const e = { ...editor(), videoDirty: false, videoRevision: "revisao-dos-cortes", efeitosVideo: { brilho: 0, contraste: 1, saturacao: 1, exposicao: 0, filtro: "nenhum" as const }, efeitosAplicados: { brilho: 0.2, contraste: 1, saturacao: 1, exposicao: 0, filtro: "nenhum" as const } };
  const result = await finalizeVideo(e, p, new AbortController().signal, vi.fn(), { bakeEffects: true });
  expect(mocks.fetch).not.toHaveBeenCalled();
  expect(result.overlay.video).toBe(unfiltered);
  expect(result.overlay.videoSemEfeitos).toBeUndefined();
  expect(result.overlay.overlays).toBe(p.overlays);
  expect(result.overlay.videoRevision).toBe("revisao-dos-cortes");
  expect(result.editor.videoRevision).toBe("revisao-dos-cortes");
});
it("a cut made while overlays are still being created keeps the finished ones", async () => {
  const base = { tipo: "titulo", texto: "A", posicao: "centro", descricao: "", camera: "punch" };
  const p = { ...overlay(), status: "erro" as const, overlays: [{ ...base, id: "pronto", inicio: 0, fim: 1, html: "<html>ok</html>" }, { ...base, id: "pendente", inicio: 1, fim: 2 }] };
  mocks.fetch
    .mockResolvedValueOnce(Response.json({ tarefa: "job" }))
    .mockResolvedValueOnce(Response.json({ fase: "concluido", progresso: 100, duracao: 1, durations: [1] }))
    .mockResolvedValueOnce(new Response("cut"));
  const result = await finalizeVideo(editor(), p, new AbortController().signal, vi.fn());
  expect(result.overlay.overlays.map((o) => [o.id, o.html])).toEqual([["pronto", "<html>ok</html>"], ["pendente", undefined]]);
  expect(result.overlay.awaitingReview).toBe(false);
});
it('cancelling an active edit deletes its server task and never saves a partial video', async () => {
  const controller = new AbortController();
  mocks.fetch.mockResolvedValueOnce(Response.json({ tarefa: 'cancel-job' })).mockImplementationOnce(() => {
    controller.abort();
    return Promise.reject(new DOMException('Cancelado', 'AbortError'));
  }).mockResolvedValue(new Response());
  await expect(finalizeVideo(editor(), overlay(), controller.signal, vi.fn())).rejects.toThrow();
  expect(mocks.fetch).toHaveBeenCalledWith('/render/media/autocut/cancel-job', { method: 'DELETE' });
  expect(mocks.saveOverlay).not.toHaveBeenCalled();
  expect(mocks.saveEditor).not.toHaveBeenCalled();
});
it('reports editing and saving stages and reaches 100 only after persistence', async () => {
  const stages = vi.fn(), progress = vi.fn();
  mocks.fetch.mockResolvedValueOnce(Response.json({ tarefa: 'job' }))
    .mockResolvedValueOnce(Response.json({ fase: 'concluido', progresso: 100, duracao: 1, durations: [1] }))
    .mockResolvedValueOnce(new Response('video'));
  mocks.saveEditor.mockImplementation(async () => { expect(progress).not.toHaveBeenCalledWith(100); });
  await finalizeVideo(editor(), overlay(), new AbortController().signal, progress, { onStage: stages });
  expect(stages).toHaveBeenCalledWith('Enviando vídeo para edição');
  expect(stages).toHaveBeenLastCalledWith('Salvando vídeo e camadas');
  expect(progress).toHaveBeenLastCalledWith(100);
});
