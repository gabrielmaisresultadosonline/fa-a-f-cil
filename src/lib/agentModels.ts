export const MOTION_PLANNING_MODEL = 'gpt-6.1-terra';
export const ECONOMY_AGENT_MODEL = 'gpt-6-luna';

export type Agent = 'diretor' | 'roteirista' | 'desenvolvedor' | 'narrador' | 'narrador_editor' | 'overlay_plano' | 'overlay_dev' | 'cortes';

/** Server-owned routing: repairs and client model hints never promote an execution task to Terra. */
export function modelForAgent(agent: Agent): string {
  return agent === 'diretor' || agent === 'roteirista' ? MOTION_PLANNING_MODEL : ECONOMY_AGENT_MODEL;
}