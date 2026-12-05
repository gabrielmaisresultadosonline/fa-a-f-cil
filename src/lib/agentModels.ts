export const AI_MODELS = {
  editorial: 'gpt-6-luna',
  motionFinal: 'gpt-6.1-terra',
  imageGeneration: 'gpt-image-2.6-flare',
  imageReference: 'gpt-image-2.6-sunburst',
} as const;
export const OPENAI_ENDPOINTS = {
  text: 'https://api.openai.com/v1/responses',
  imageGeneration: 'https://api.openai.com/v1/images/generations',
  imageReference: 'https://api.openai.com/v1/images/edits',
} as const;
export const MOTION_PLANNING_MODEL = AI_MODELS.motionFinal;
export const ECONOMY_AGENT_MODEL = AI_MODELS.editorial;

export type Agent = 'diretor' | 'roteirista' | 'desenvolvedor' | 'narrador' | 'narrador_editor' | 'overlay_plano' | 'overlay_dev' | 'cortes';

/** Server-owned routing: Terra only for Motion creation (direction, script, composition); Luna for everything else. */
export const MOTION_CREATION_AGENTS: readonly Agent[] = ['diretor', 'roteirista', 'desenvolvedor'];
export function modelForAgent(agent: Agent): string {
  return MOTION_CREATION_AGENTS.includes(agent) ? AI_MODELS.motionFinal : AI_MODELS.editorial;
}
export function reasoningForAgent(agent: Agent): 'medium' | 'low' {
  return ['diretor', 'roteirista', 'overlay_plano', 'cortes', 'desenvolvedor'].includes(agent) ? 'medium' : 'low';
}
export function structuredAgent(agent: Agent): boolean {
  return ['roteirista', 'overlay_plano', 'cortes'].includes(agent);
}
export function imageSize(largura: number, altura: number) {
  const ratio = largura / altura;
  return ratio > 1.15 ? '1536x1024' : ratio < 0.87 ? '1024x1536' : '1024x1024';
}