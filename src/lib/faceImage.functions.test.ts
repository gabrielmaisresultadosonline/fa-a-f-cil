// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const projectId = "00000000-0000-4000-8000-000000000001";
const mocks = vi.hoisted(() => ({ rpc: vi.fn(), insert: vi.fn(), fetch: vi.fn(), token: vi.fn(), access: vi.fn(), download: vi.fn(), cacheDownload: vi.fn(), cacheUpload: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const builder = {
      middleware: () => builder,
      inputValidator: () => builder,
      handler: (handler: (input: { data: unknown; context: unknown }) => unknown) => (input: { data: unknown }) => {
        const projectQuery = {
          select: () => projectQuery,
          eq: () => projectQuery,
          maybeSingle: async () => ({ data: { id: projectId } }),
        };
        return handler({
          data: input.data,
          context: {
            userId: "owner",
            supabase: {
              from: () => projectQuery,
              storage: { from: () => ({ download: mocks.download }) },
            },
          },
        });
      },
    };
    return builder;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { rpc: mocks.rpc, from: () => ({ insert: mocks.insert }), storage: { from: () => ({ download: mocks.cacheDownload, upload: mocks.cacheUpload }) } } }));
vi.mock("./saas.server", () => ({ openaiToken: mocks.token }));
vi.mock("./desktopAccess", () => ({ assertDesktopAccess: mocks.access }));
import { faceImage } from "./faceImage.functions";

const input = { data: { projectId, prompt: "Pessoa apresentando uma oferta", largura: 1080, altura: 1920 } };

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", mocks.fetch);
  mocks.rpc.mockResolvedValue({ data: "reservation", error: null });
  mocks.insert.mockResolvedValue({ error: null });
  mocks.token.mockResolvedValue("synthetic-test-token");
  mocks.cacheDownload.mockResolvedValue({ data: null });
  mocks.cacheUpload.mockResolvedValue({ error: null });
  mocks.download.mockResolvedValue({ data: new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], { type: "image/png" }), error: null });
});

describe("optional face image generation", () => {
  it('reuses an identical saved image without a paid call', async () => {
    mocks.cacheDownload.mockResolvedValue({ data: new Blob(['imagem']) });
    await expect(faceImage(input)).resolves.toMatchObject({ src: 'data:image/webp;base64,aW1hZ2Vt' });
    expect(mocks.fetch).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("keeps the production reservation active when OpenAI rejects the image", async () => {
    mocks.fetch.mockResolvedValue(new Response(JSON.stringify({ error: { message: "photo could not be processed" } }), { status: 400 }));

    await expect(faceImage(input)).rejects.toThrow("photo could not be processed");

    expect(mocks.rpc).toHaveBeenCalledWith("generation_call", { p_user: "owner", p_project: projectId });
    expect(mocks.rpc).not.toHaveBeenCalledWith("finish_generation", expect.anything());
  });

  it("returns the generated image and records its real usage", async () => {
    mocks.fetch.mockResolvedValue(new Response(JSON.stringify({ data: [{ b64_json: "aW1hZ2Vt" }], usage: { input_tokens: 20, output_tokens: 30 } }), { status: 200 }));

    await expect(faceImage(input)).resolves.toMatchObject({ src: "data:image/webp;base64,aW1hZ2Vt", width: 1024, height: 1536 });
    expect(mocks.insert).toHaveBeenCalledWith(expect.objectContaining({ generation_id: "reservation", model: "gpt-image-2.6-sunburst", input_tokens: 20, output_tokens: 30 }));
    expect(mocks.rpc).not.toHaveBeenCalledWith("finish_generation", expect.anything());
  });

  it("uses the available image model with high face fidelity and the saved photo", async () => {
    mocks.fetch.mockResolvedValue(new Response(JSON.stringify({ data: [{ b64_json: "aW1hZ2Vt" }] })));
    await faceImage(input);
    const [url, options] = mocks.fetch.mock.calls[0] ?? [];
    expect(url).toBe("https://api.openai.com/v1/images/edits");
    const form = options?.body as FormData;
    expect(form.get("model")).toBe("gpt-image-2.6-sunburst");
    expect(form.get("n")).toBe("1");
    expect(form.get("quality")).toBe("medium");
    expect(form.get("output_format")).toBe("webp");
    expect(form.get("input_fidelity")).toBe("high");
    expect(form.get("size")).toBe("1024x1536");
    expect(form.get("image")).toBeInstanceOf(File);
    expect((form.get("image") as File).type).toBe("image/png");
  });

  it.each([
    { bytes: [0xff, 0xd8, 0xff, 0xe0], ext: "jpg", type: "image/jpeg" },
    { bytes: [0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50], ext: "webp", type: "image/webp" },
  ])("restores $type metadata from stored bytes", async ({ bytes, ext, type }) => {
    mocks.download.mockResolvedValue({ data: new Blob([new Uint8Array(bytes)], { type: "application/octet-stream" }), error: null });
    mocks.fetch.mockResolvedValue(new Response(JSON.stringify({ data: [{ b64_json: "aW1hZ2Vt" }] })));
    await faceImage(input);
    const form = mocks.fetch.mock.calls[0]?.[1]?.body as FormData;
    const file = form.get("image") as File;
    expect(file.type).toBe(type);
    expect(file.name).toBe(`rosto.${ext}`);
    expect(new Uint8Array(await file.arrayBuffer())).toEqual(new Uint8Array(bytes));
  });

  it("rejects invalid saved bytes before consuming a generation call", async () => {
    mocks.download.mockResolvedValue({ data: new Blob(["not a photo"], { type: "image/png" }), error: null });
    await expect(faceImage(input)).rejects.toThrow("Envie novamente no Perfil");
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it("explains image-specific permission denial without cancelling production", async () => {
    mocks.fetch.mockResolvedValue(new Response(JSON.stringify({ error: { message: "Organization must be verified" } }), { status: 403 }));
    await expect(faceImage(input)).rejects.toThrow("verificação da organização");
    expect(mocks.rpc).not.toHaveBeenCalledWith("finish_generation", expect.anything());
  });

  it("reports the HTTP status even when a proxy returns non-JSON", async () => {
    mocks.fetch.mockResolvedValue(new Response("<html>private proxy diagnostic</html>", { status: 502 }));
    await expect(faceImage(input)).rejects.toThrow("OpenAI HTTP 502");
    expect(mocks.rpc).not.toHaveBeenCalledWith("finish_generation", expect.anything());
  });
});
