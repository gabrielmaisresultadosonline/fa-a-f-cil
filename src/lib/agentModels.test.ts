import { describe, expect, it } from 'vitest';
import { modelForAgent, type Agent } from './agentModels';

describe('OpenAI model policy', () => {
  it.each<Agent>(['diretor', 'roteirista'])('uses Terra only for Motion planning: %s', agent => {
    expect(modelForAgent(agent)).toBe('gpt-6.1-terra');
  });
  it.each<Agent>(['desenvolvedor', 'narrador', 'narrador_editor', 'overlay_plano', 'overlay_dev', 'cortes'])('uses economical OpenAI for all other text stages: %s', agent => {
    expect(modelForAgent(agent)).toBe('gpt-6-luna');
  });
});