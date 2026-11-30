import { describe, expect, it } from 'vitest';
import { narrationBudget, validateNarration } from './narrationPolicy';
describe('narration budget', () => {
  it('allows about 2.1 words per second for a 30s video', () => { expect(narrationBudget(30).words).toBe(63); });
  it('rejects a script too long for the duration before paid synthesis', () => { expect(() => validateNarration(Array(20).fill('palavra').join(' '), 5)).toThrow('longa'); });
  it('accepts a script that fits', () => { expect(validateNarration(' Oferta especial hoje. ', 5)).toBe('Oferta especial hoje.'); });
});