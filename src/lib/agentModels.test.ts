import { describe, expect, it } from 'vitest';
import { AI_MODELS, modelForAgent, reasoningForAgent, type Agent } from './agentModels';

describe('OpenAI model policy', () => {
  it.each<Agent>(['diretor', 'roteirista', 'desenvolvedor'])('uses Luna for the complete Motion creation: %s', agent => {
    expect(modelForAgent(agent)).toBe('gpt-6-luna');
  });
  it.each<Agent>(['overlay_plano', 'overlay_dev'])('keeps Terra for Overlay planning and composition: %s', agent => {
    expect(modelForAgent(agent)).toBe('gpt-6.1-terra');
  });
  it.each<Agent>(['narrador', 'narrador_editor', 'cortes'])('uses Luna for the remaining text stages: %s', agent => {
    expect(modelForAgent(agent)).toBe('gpt-6-luna');
  });
  it('keeps Motion and Overlay creation at medium effort', () => {
    expect(reasoningForAgent('diretor')).toBe('medium');
    expect(reasoningForAgent('roteirista')).toBe('medium');
    expect(reasoningForAgent('desenvolvedor')).toBe('medium');
    expect(reasoningForAgent('overlay_plano')).toBe('medium');
    expect(reasoningForAgent('overlay_dev')).toBe('medium');
  });
  it('keeps simple text at low effort', () => { expect(reasoningForAgent('narrador')).toBe('low'); });
  it('uses Flare for generation', () => { expect(AI_MODELS.imageGeneration).toBe('gpt-image-2.6-flare'); });
  it('uses Sunburst for precise reference edits', () => { expect(AI_MODELS.imageReference).toBe('gpt-image-2.6-sunburst'); });
});