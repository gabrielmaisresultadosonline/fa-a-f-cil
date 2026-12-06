export const AI_MODELS = {
  editorial: 'gpt-6-luna',
  imageGeneration: 'gpt-image-2.6-flare',
  imageReference: 'gpt-image-2.6-sunburst',
} as const;
export const OPENAI_ENDPOINTS = {
  text: 'https://api.openai.com/v1/responses',
  imageGeneration: 'https://api.openai.com/v1/images/generations',
  imageReference: 'https://api.openai.com/v1/images/edits',
} as const;
export const MOTION_PLANNING_MODEL = AI_MODELS.editorial;
export const ECONOMY_AGENT_MODEL = AI_MODELS.editorial;

export type Agent = 'diretor' | 'roteirista' | 'desenvolvedor' | 'narrador' | 'narrador_editor' | 'overlay_plano' | 'overlay_dev' | 'cortes';

const CREATION_AGENTS: readonly Agent[] = ['diretor', 'roteirista', 'desenvolvedor', 'overlay_plano', 'overlay_dev'];
/** Server-owned routing: all text stages share the configured editorial model. */
export function modelForAgent(_agent: Agent): string {
  return AI_MODELS.editorial;
}
export function reasoningForAgent(agent: Agent): 'medium' | 'low' {
  return CREATION_AGENTS.includes(agent) || agent === 'cortes' ? 'medium' : 'low';
}
export function structuredAgent(agent: Agent): boolean {
  return ['roteirista', 'overlay_plano', 'cortes'].includes(agent);
}
export function imageSize(largura: number, altura: number) {
  const ratio = largura / altura;
  return ratio > 1.15 ? '1536x1024' : ratio < 0.87 ? '1024x1536' : '1024x1024';
}