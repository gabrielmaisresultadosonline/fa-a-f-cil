import { describe, expect, it, vi } from "vitest";
import type { OverlayProject } from "./overlays";

vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: { getSession: vi.fn() } } }));
vi.mock("./repositoryOwner", () => ({ repositoryOwner: vi.fn() }));
import { preferredOverlay } from "./overlayProduction";

const project = (atualizadoEm: number, overlays: string[]): OverlayProject => ({
  id: "10000000-0000-4000-8000-000000000001", nome: "Teste", criadoEm: 1, atualizadoEm,
  video: new Blob(), largura: 1080, altura: 1920, duracao: 10, sons: true,
  overlays: overlays.map(id => ({ id, inicio: 0, fim: 2, tipo: "titulo", texto: id, posicao: "centro", descricao: "", camera: "punch", html: "pronto" })),
  status: "pronto", log: [],
});

describe("sincronização entre prévia e editor", () => {
  it("uma leitura antiga não apaga overlays que já apareceram na outra tela", () => {
    const stale = project(100, []);
    const live = project(200, ["primeiro", "segundo"]);
    expect(preferredOverlay(stale, live)?.overlays.map(item => item.id)).toEqual(["primeiro", "segundo"]);
  });
  it("uma exclusão salva depois continua valendo e não ressuscita o overlay", () => {
    const beforeDelete = project(100, ["primeiro", "segundo"]);
    const deleted = project(200, ["primeiro"]);
    expect(preferredOverlay(deleted, beforeDelete)?.overlays.map(item => item.id)).toEqual(["primeiro"]);
  });
  it("em igualdade de horário, mantém o estado vivo compartilhado", () => {
    const live = project(200, ["novo"]);
    expect(preferredOverlay(project(200, []), live)?.overlays[0]?.id).toBe("novo");
  });
  it("o estado mais novo mantém as animações já prontas na outra cópia", () => {
    const older = project(100, ["a", "b"]);
    const newer = project(200, ["a", "b"]);
    newer.overlays = newer.overlays.map(o => o.id === "b" ? { ...o, html: "" } : o);
    expect(preferredOverlay(newer, older)?.overlays.map(o => o.html)).toEqual(["pronto", "pronto"]);
  });
});
