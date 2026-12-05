import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

// gpt-image-1 was retired on 2026-10-23. This model still supports high input fidelity.
const FACE_IMAGE_MODEL = "gpt-image-1.5";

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
    if (!face.size || face.size > 10 * 1024 * 1024) throw new Error("Salve uma foto JPG, PNG ou WEBP de até 10 MB no Perfil.");
    // Older local objects may have lost their MIME metadata; inspect the bytes,
    // not the extensionless storage key or the supplied content-type.
    const header = new Uint8Array(await face.slice(0, 12).arrayBuffer());
    const starts = (...bytes: number[]) => bytes.every((byte, i) => header[i] === byte);
    const format = starts(0xff, 0xd8, 0xff) ? { type: "image/jpeg", ext: "jpg" }
      : starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a) ? { type: "image/png", ext: "png" }
      : starts(0x52, 0x49, 0x46, 0x46) && header[8] === 0x57 && header[9] === 0x45 && header[10] === 0x42 && header[11] === 0x50 ? { type: "image/webp", ext: "webp" } : null;
    if (!format) throw new Error("A foto salva não é um JPG, PNG ou WEBP válido. Envie novamente no Perfil.");
    const { openaiToken } = await import("./saas.server");
    const token = await openaiToken();
    if (!token) throw new Error("Configure o token da OpenAI em Administração.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: generationId, error: denied } = await supabaseAdmin.rpc("generation_call", { p_user: context.userId, p_project: data.projectId });
    if (denied) throw new Error(denied.message);
    const ratio = data.largura / data.altura;
    const size = ratio > 1.15 ? "1536x1024" : ratio < 0.87 ? "1024x1536" : "1024x1024";
    const form = new FormData();
    form.append("model", FACE_IMAGE_MODEL);
    form.append("image", new File([face], `rosto.${format.ext}`, { type: format.type }));
    form.append("prompt", `Fotografia realista para fundo de vídeo: ${data.prompt}. A única pessoa da imagem é exatamente a pessoa da foto de referência: preserve fielmente rosto, traços, tom de pele, cabelo e idade. Sem texto, letras, logotipos ou marcas d'água.`);
    form.append("size", size);
    form.append("quality", "medium");
    form.append("output_format", "jpeg");
    form.append("input_fidelity", "high");
    const response = await fetch("https://api.openai.com/v1/images/edits", { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: form, signal: AbortSignal.timeout(240000) });
    if (!response.ok) {
      // This image is optional: faceSceneImage falls back to no image and the
      // same reservation must remain active for the scene's text/code calls.
      const raw = await response.text();
      let detail = "", code = "";
      try { const body = JSON.parse(raw) as { error?: { message?: string; code?: string } }; detail = String(body.error?.message ?? ""); code = String(body.error?.code ?? ""); } catch { /* Never expose proxy HTML or raw bodies. */ }
      const safeDetail = detail.replace(/(?:sk-|Bearer\s+)[\w.-]+/gi, "[oculto]").slice(0, 300);
      console.error("OpenAI imagem recusou", { status: response.status, model: FACE_IMAGE_MODEL, detail: safeDetail });
      if (response.status === 401) throw new Error("Token da OpenAI inválido. Confira em Administração.");
      if (response.status === 429) throw new Error("A OpenAI recusou por limite ou falta de saldo.");
      if (response.status === 403 || code === "model_not_found") throw new Error(`Sua conta OpenAI não tem acesso ao modelo de imagem ${FACE_IMAGE_MODEL}. Confira as permissões de imagens e a verificação da organização na OpenAI.${safeDetail ? ` OpenAI: ${safeDetail}` : ""}`);
      throw new Error(`Não foi possível gerar a imagem com o seu rosto (OpenAI HTTP ${response.status}).${safeDetail ? ` OpenAI: ${safeDetail}` : ""}`);
    }
    const body = await response.json() as { data?: { b64_json?: string }[]; usage?: { input_tokens?: number; output_tokens?: number } };
    const b64 = body.data?.[0]?.b64_json;
    if (!b64) throw new Error("A OpenAI não devolveu a imagem.");
    await supabaseAdmin.from("usage_costs").insert({ user_id: context.userId, project_id: data.projectId, generation_id: generationId, kind: "ia", stage: "Imagem com o rosto do cliente", model: FACE_IMAGE_MODEL, input_tokens: body.usage?.input_tokens ?? 0, output_tokens: body.usage?.output_tokens ?? 0 });
    const [w, h] = size.split("x").map(Number) as [number, number];
    return { src: `data:image/jpeg;base64,${b64}`, width: w, height: h };
  });
