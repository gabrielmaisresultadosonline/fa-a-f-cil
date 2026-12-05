import { describe, expect, it } from 'vitest';
import { AI_MODELS, modelForAgent, reasoningForAgent, type Agent } from './agentModels';

describe('OpenAI model policy', () => {
  it.each<Agent>(['diretor', 'roteirista', 'desenvolvedor'])('uses Terra only for Motion creation: %s', agent => {
    expect(modelForAgent(agent)).toBe('gpt-6.1-terra');
  });
  it.each<Agent>(['narrador', 'narrador_editor', 'overlay_plano', 'overlay_dev', 'cortes'])('uses Luna for editorial and other text stages: %s', agent => {
    expect(modelForAgent(agent)).toBe('gpt-6-luna');
  });
  it('keeps editorial highlights at medium effort', () => { expect(reasoningForAgent('overlay_plano')).toBe('medium'); });
  it('keeps simple text at low effort', () => { expect(reasoningForAgent('narrador')).toBe('low'); });
  it('uses Flare for generation', () => { expect(AI_MODELS.imageGeneration).toBe('gpt-image-2.6-flare'); });
  it('uses Sunburst for precise reference edits', () => { expect(AI_MODELS.imageReference).toBe('gpt-image-2.6-sunburst'); });
});