import { AI_MODELS, OPENAI_ENDPOINTS, imageSize } from './agentModels';
import type { MotionImage } from './imageSearch';

/** Called only after the image handler verifies project ownership and desktop access. */
export async function generateSupportImage(userId: string, projectId: string, prompt: string, largura: number, altura: number): Promise<MotionImage> {
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const size = imageSize(largura, altura);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify([AI_MODELS.imageGeneration, prompt, size])));
  const hash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  const path = `${userId}/generated/${projectId}/${hash}.webp`;
  const bucket = supabaseAdmin.storage.from('customer-assets');
  const [width, height] = size.split('x').map(Number);
  if (!width || !height) throw new Error('Formato de imagem inválido.');
  const image = (src: string): MotionImage => ({ src, width, height, titulo: prompt, credito: 'Gerada por IA', licenca: 'Uso próprio', pagina: '' });
  const { data: saved } = await bucket.download(path);
  if (saved?.size) return image(`data:image/webp;base64,${Buffer.from(await saved.arrayBuffer()).toString('base64')}`);
  const { openaiToken } = await import('./saas.server');
  const token = await openaiToken();
  if (!token) throw new Error('Configure o token da OpenAI em Administração.');
  const { data: generationId, error: denied } = await supabaseAdmin.rpc('generation_call', { p_user: userId, p_project: projectId });
  if (denied) throw new Error(denied.message);
  // No automatic retry: an ambiguous failure may already have been billed.
  const response = await fetch(OPENAI_ENDPOINTS.imageGeneration, {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: AI_MODELS.imageGeneration, prompt: `Imagem de apoio para vídeo: ${prompt}. Sem texto, marcas ou logotipos.`, size, quality: 'medium', n: 1, output_format: 'webp' }),
  });
  if (!response.ok) throw new Error(`Imagem de apoio indisponível (OpenAI HTTP ${response.status}).`);
  const body = await response.json() as { data?: { b64_json?: string }[]; usage?: { input_tokens?: number; output_tokens?: number; input_tokens_details?: { cached_tokens?: number } } };
  const b64 = body.data?.[0]?.b64_json;
  if (!b64) throw new Error('A OpenAI não devolveu a imagem.');
  const { error: costError } = await supabaseAdmin.from('usage_costs').insert({ user_id: userId, project_id: projectId, generation_id: generationId, kind: 'ia', stage: 'Imagem de apoio', model: AI_MODELS.imageGeneration, input_tokens: body.usage?.input_tokens ?? 0, output_tokens: body.usage?.output_tokens ?? 0, cached_input_tokens: body.usage?.input_tokens_details?.cached_tokens ?? 0 });
  if (costError) throw new Error('Não foi possível registrar o consumo da imagem.');
  const { error: saveError } = await bucket.upload(path, Buffer.from(b64, 'base64'), { contentType: 'image/webp', upsert: true });
  if (saveError) throw new Error('Não foi possível salvar a imagem gerada.');
  return image(`data:image/webp;base64,${b64}`);
}