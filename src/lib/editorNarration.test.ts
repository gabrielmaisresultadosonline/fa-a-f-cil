import { describe, it, expect, vi } from "vitest";
vi.mock("./ai", () => ({ callAgent: vi.fn() }));
vi.mock("./voice.functions", () => ({ synthesizeEditorNarration: vi.fn() }));
import { narrationPrompt, narrationSource } from "./editorNarration";
import type { EditorProject } from "./editor";

const editor = { modulo: "overlay", duracao: 30 } as EditorProject;
describe("narração do editor", () => {
  it("ouve a transcrição do vídeo principal com os tempos", () => {
    const src = narrationSource(editor, { transcricao: [{ inicio: 0, fim: 2.5, texto: "Olá" }] } as never, null);
    expect(src).toBe("[0.0s–2.5s] Olá");
  });
  it("recusa quando o vídeo ainda não foi ouvido", () => {
    expect(() => narrationSource(editor, { transcricao: [] } as never, null)).toThrow(/transcrição/);
  });
  it("pede fala que preencha o vídeo inteiro", () => {
    expect(narrationPrompt("x", 30)).toContain("entre 72 e 96 palavras");
  });
});
