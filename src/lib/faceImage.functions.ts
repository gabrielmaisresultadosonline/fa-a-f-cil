import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Creates one scene image from the customer's saved face with the studio's OpenAI account. */
export const faceImage = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator(z.object({ projectId: z.uuid(), prompt: z.string().trim().min(3).max(600), largura: z.number().int().min(100).max(8000), altura: z.number().int().min(100).max(8000) }))
  .handler(async ({ data, context }) => {
    const { assertDesktopAccess } = await import("./desktopAccess");
    await assertDesktopAccess(context.userId);
    const { data: project } = await context.supabase.from("customer_projects").select("id").eq("id", data.projectId).eq("user_id", context.userId).maybeSingle();
    if (!project) throw new Error("Projeto não encontrado.");
    const { data: face, error: faceError } = await context.supabase.storage.from("customer-assets").download(`${context.userId}/rosto/referencia`);
    if (faceError || !face) throw new Error("Salve a foto do seu rosto no Perfil antes de usar esta opção.");
    const { openaiToken } = await import("./saas.server");
    const token = await openaiToken();
    if (!token) throw new Error("Configure o token da OpenAI em Administração.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: generationId, error: denied } = await supabaseAdmin.rpc("generation_call", { p_user: context.userId, p_project: data.projectId });
    if (denied) throw new Error(denied.message);
    const ratio = data.largura / data.altura;
    const size = ratio > 1.15 ? "1536x1024" : ratio < 0.87 ? "1024x1536" : "1024x1024";
    const form = new FormData();
    form.append("model", "gpt-image-1");
    form.append("image", new File([face], "rosto.png", { type: face.type || "image/png" }));
    form.append("prompt", `Fotografia realista para fundo de vídeo: ${data.prompt}. A única pessoa da imagem é exatamente a pessoa da foto de referência: preserve fielmente rosto, traços, tom de pele, cabelo e idade. Sem texto, letras, logotipos ou marcas d'água.`);
    form.append("size", size);
    form.append("quality", "medium");
    form.append("output_format", "jpeg");
    form.append("input_fidelity", "high");
    const response = await fetch("https://api.openai.com/v1/images/edits", { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: form, signal: AbortSignal.timeout(240000) });
    if (!response.ok) {
      // This image is optional: faceSceneImage falls back to no image and the
      // same reservation must remain active for the scene's text/code calls.
      const detail = await response.json().then((body: { error?: { message?: string } }) => String(body.error?.message ?? "")).catch(() => "");
      console.error("OpenAI imagem recusou", response.status, detail.slice(0, 500));
      if (response.status === 401) throw new Error("Token da OpenAI inválido. Confira em Administração.");
      if (response.status === 429) throw new Error("A OpenAI recusou por limite ou falta de saldo.");
      const safeDetail = detail.replace(/sk-[\w-]+/g, "").slice(0, 180);
      throw new Error(`Não foi possível gerar a imagem com o seu rosto.${safeDetail ? ` OpenAI: ${safeDetail}` : ""}`);
    }
    const body = await response.json() as { data?: { b64_json?: string }[]; usage?: { input_tokens?: number; output_tokens?: number } };
    const b64 = body.data?.[0]?.b64_json;
    if (!b64) throw new Error("A OpenAI não devolveu a imagem.");
    await supabaseAdmin.from("usage_costs").insert({ user_id: context.userId, project_id: data.projectId, generation_id: generationId, kind: "ia", stage: "Imagem com o rosto do cliente", model: "gpt-image-1", input_tokens: body.usage?.input_tokens ?? 0, output_tokens: body.usage?.output_tokens ?? 0 });
    const [w, h] = size.split("x").map(Number) as [number, number];
    return { src: `data:image/jpeg;base64,${b64}`, width: w, height: h };
  });
