import { describe, it, expect, vi } from "vitest";
if (!Blob.prototype.arrayBuffer) Blob.prototype.arrayBuffer = function (this: Blob) { return new Promise<ArrayBuffer>((ok) => { const r = new FileReader(); r.onload = () => ok(r.result as ArrayBuffer); r.readAsArrayBuffer(this); }); };
const store = new Map<string, Blob>();
vi.mock("@/integrations/supabase/client", () => ({ supabase: { storage: { from: () => ({
  upload: async (path: string, blob: Blob) => { store.set(path, blob); return { error: null }; },
  download: async (path: string) => ({ data: store.get(path) ?? null, error: store.has(path) ? null : new Error("x") }),
}) } } }));
vi.mock("./assetUpload", () => ({ uploadSignedBlob: vi.fn() }));
vi.mock("./repositoryOwner", () => ({ repositoryOwner: async () => "u" }));
import { extractInline, restoreInline } from "./cloudRepository";

describe("imagens dentro dos overlays", () => {
  const photo = `data:image/png;base64,${"QUJD".repeat(3000)}`;
  const html = `<div style="background:url(${photo})"></div><img src="${photo}">`;
  it("salva a foto à parte e o texto do overlay fica pequeno", async () => {
    const saved = await extractInline(html, "u/p");
    expect(saved.length).toBeLessThan(300);
    expect(saved).toContain("mro-blob://u/p/img/");
    expect(store.size).toBe(1);
  });
  it("ao abrir, o overlay volta igual ao que foi criado", async () => {
    const saved = await extractInline(html, "u/p");
    expect(await restoreInline(saved)).toBe(html);
  });
});
