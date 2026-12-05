import { beforeEach, describe, expect, it, vi } from "vitest";

const projectId = "00000000-0000-4000-8000-000000000001";
const mocks = vi.hoisted(() => ({ rpc: vi.fn(), insert: vi.fn(), fetch: vi.fn(), token: vi.fn(), access: vi.fn(), download: vi.fn() }));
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
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { rpc: mocks.rpc, from: () => ({ insert: mocks.insert }) } }));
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
  mocks.download.mockResolvedValue({ data: new Blob(["face"], { type: "image/png" }), error: null });
});

describe("optional face image generation", () => {
  it("keeps the production reservation active when OpenAI rejects the image", async () => {
    mocks.fetch.mockResolvedValue(new Response(JSON.stringify({ error: { message: "photo could not be processed" } }), { status: 400 }));

    await expect(faceImage(input)).rejects.toThrow("photo could not be processed");

    expect(mocks.rpc).toHaveBeenCalledWith("generation_call", { p_user: "owner", p_project: projectId });
    expect(mocks.rpc).not.toHaveBeenCalledWith("finish_generation", expect.anything());
  });

  it("returns the generated image and records its real usage", async () => {
    mocks.fetch.mockResolvedValue(new Response(JSON.stringify({ data: [{ b64_json: "aW1hZ2Vt" }], usage: { input_tokens: 20, output_tokens: 30 } }), { status: 200 }));

    await expect(faceImage(input)).resolves.toMatchObject({ src: "data:image/jpeg;base64,aW1hZ2Vt", width: 1024, height: 1536 });
    expect(mocks.insert).toHaveBeenCalledWith(expect.objectContaining({ generation_id: "reservation", model: "gpt-image-1", input_tokens: 20, output_tokens: 30 }));
    expect(mocks.rpc).not.toHaveBeenCalledWith("finish_generation", expect.anything());
  });
});
