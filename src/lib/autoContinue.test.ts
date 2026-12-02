import { afterEach, describe, expect, it, vi } from 'vitest';
import { AutoContinueTimer, canAutoContinue, retryDelay } from './autoContinue';

afterEach(() => vi.useRealTimers());
describe('retomada automática opcional no localhost', () => {
  it('só continua quando habilitada no localhost e o botão Continuar está disponível', () => {
    expect(canAutoContinue(true, true, false, 'erro')).toBe(true);
    expect(canAutoContinue(false, true, false, 'erro')).toBe(false);
    expect(canAutoContinue(true, false, false, 'erro')).toBe(false);
    expect(canAutoContinue(true, true, true, 'erro')).toBe(false);
    expect(canAutoContinue(true, true, false, 'rascunho', true)).toBe(false);
    expect(canAutoContinue(true, true, false, 'erro', true)).toBe(false);
    expect(canAutoContinue(true, true, false, 'pronto')).toBe(false);
  });
  it('repete falhas até acertar, sem limite de tentativas nem loop apertado', () => {
    vi.useFakeTimers();
    const timer = new AutoContinueTimer();
    const run = vi.fn();
    for (let i = 1; i <= 25; i++) {
      const scheduled = timer.schedule(run);
      expect(scheduled.attempt).toBe(i);
      expect(scheduled.delay).toBe(retryDelay(i));
      vi.advanceTimersByTime(scheduled.delay - 1);
      expect(run).toHaveBeenCalledTimes(i - 1);
      vi.advanceTimersByTime(1);
      expect(run).toHaveBeenLastCalledWith(i);
    }
    expect(retryDelay(1)).toBe(10_000);
    expect(retryDelay(2)).toBe(20_000);
    expect(retryDelay(25)).toBe(60_000);
    timer.reset();
    expect(timer.attempts).toBe(0);
  });
  it('cancela ao desligar, sair ou iniciar manualmente e nunca duplica uma tentativa', () => {
    vi.useFakeTimers();
    const timer = new AutoContinueTimer(); const run = vi.fn();
    timer.schedule(run); timer.schedule(run);
    vi.advanceTimersByTime(10_000);
    expect(run).toHaveBeenCalledTimes(1);
    timer.schedule(run); timer.cancel();
    vi.advanceTimersByTime(120_000);
    expect(run).toHaveBeenCalledTimes(1);
  });
});