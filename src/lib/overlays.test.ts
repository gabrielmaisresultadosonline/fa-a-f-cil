import { beforeEach, describe, expect, it, vi } from "vitest";
import type { OverlayProject } from "./overlays";

const mocks = vi.hoisted(() => ({ saveCloud: vi.fn(), getCloud: vi.fn(), getCloudJson: vi.fn(), deleteCloud: vi.fn(), active: vi.fn(), remember: vi.fn(), forget: vi.fn() }));
vi.mock("./cloudRepository", () => ({ saveCloud: mocks.saveCloud, getCloud: mocks.getCloud, getCloudJson: mocks.getCloudJson, deleteCloud: mocks.deleteCloud, listCloudMetadata: vi.fn() }));
vi.mock("./overlayProduction", () => ({ activeOverlay: mocks.active, rememberOverlay: mocks.remember, forgetOverlay: mocks.forget }));
import { deleteOverlay, getOverlay, saveOverlay } from "./overlays";

const project = (): OverlayProject => ({ id: "10000000-0000-4000-8000-000000000001", nome: "Teste", criadoEm: 1, atualizadoEm: 1, video: new Blob(), largura: 1080, altura: 1920, duracao: 5, sons: true, overlays: [], status: "rascunho", log: [] });

beforeEach(() => { vi.clearAllMocks(); mocks.saveCloud.mockResolvedValue(undefined); mocks.remember.mockResolvedValue(undefined); mocks.deleteCloud.mockResolvedValue(undefined); mocks.forget.mockResolvedValue(undefined); });

describe("persistência compartilhada do Overlay", () => {
  it("publica nas duas telas somente depois que o salvamento foi confirmado", async () => {
    const p = project();
    await saveOverlay(p);
    expect(mocks.saveCloud).toHaveBeenCalledOnce();
    expect(mocks.remember).toHaveBeenCalledWith(p);
    expect(mocks.saveCloud.mock.invocationCallOrder[0]).toBeLessThan(mocks.remember.mock.invocationCallOrder[0] ?? 0);
  });
  it("lê o resultado vivo mesmo depois que a produção deixou de estar ocupada", async () => {
    const p = project(); p.status = "pronto";
    mocks.active.mockResolvedValue({ value: p, busy: false });
    expect((await getOverlay(p.id))?.status).toBe("pronto");
    expect(mocks.getCloud).not.toHaveBeenCalled();
  });
  it("uma cópia antiga nunca salva por cima de overlays já animados", async () => {
    const p = project();
    const pending = { id: "a", inicio: 0, fim: 2, tipo: "titulo", texto: "A", posicao: "centro", descricao: "", camera: "punch" };
    p.overlays = [pending, { ...pending, id: "b" }];
    mocks.active.mockResolvedValue(undefined);
    mocks.getCloudJson.mockResolvedValue({ overlays: [{ ...pending, html: "pronto-a" }, { ...pending, id: "excluido", html: "x" }] });
    await saveOverlay(p, undefined, { remover: ["excluido"] });
    expect(p.overlays.map(o => [o.id, o.html])).toEqual([["a", "pronto-a"], ["b", undefined]]);
    expect(mocks.saveCloud).toHaveBeenCalledWith("overlay", p.id, p.nome, expect.objectContaining({ overlays: p.overlays }), undefined);
  });
  it("uma lista vazia ou replanejada nunca apaga os overlays prontos já salvos", async () => {
    const p = project();
    const item = { id: "a", inicio: 0, fim: 2, tipo: "titulo", texto: "A", posicao: "centro", descricao: "", camera: "punch" };
    const saved = Array.from({ length: 19 }, (_, i) => ({ ...item, id: `s${i}`, html: `h${i}` }));
    mocks.active.mockResolvedValue(undefined);
    mocks.getCloudJson.mockResolvedValue({ overlays: saved });
    p.overlays = [];
    await saveOverlay(p);
    expect(p.overlays.filter(o => o.html)).toHaveLength(19);
    p.overlays = Array.from({ length: 20 }, (_, i) => ({ ...item, id: `n${i}`, ...(i === 0 ? { html: "novo" } : {}) }));
    await saveOverlay(p);
    expect(p.overlays.map(o => o.id)).toEqual(saved.map(o => o.id));
    expect(p.overlays.every(o => o.html)).toBe(true);
  });
  it("exclusão explícita e corte real podem remover overlays prontos", async () => {
    const p = project();
    const item = { id: "a", inicio: 0, fim: 2, tipo: "titulo", texto: "A", posicao: "centro", descricao: "", camera: "punch", html: "x" };
    mocks.active.mockResolvedValue(undefined);
    mocks.getCloudJson.mockResolvedValue({ overlays: [item, { ...item, id: "b" }] });
    p.overlays = [item];
    await saveOverlay(p, undefined, { remover: ["b"] });
    expect(p.overlays.map(o => o.id)).toEqual(["a"]);
    p.overlays = [];
    await saveOverlay(p, undefined, { remover: "corte" });
    expect(p.overlays).toEqual([]);
  });
  it("excluir o projeto também remove sua cópia viva depois da exclusão confirmada", async () => {
    await deleteOverlay("10000000-0000-4000-8000-000000000001");
    expect(mocks.deleteCloud).toHaveBeenCalledOnce();
    expect(mocks.forget).toHaveBeenCalledOnce();
  });
});
