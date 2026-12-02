export const AUTO_CONTINUE_KEY = 'motionmro:auto-continue';
export const AUTO_CONTINUE_EVENT = 'motionmro:auto-continue-changed';

export function retryDelay(attempt: number) {
  return Math.min(60_000, 10_000 * 2 ** Math.min(Math.max(0, attempt - 1), 3));
}

export function canAutoContinue(local: boolean, enabled: boolean, busy: boolean, status?: string, awaitingReview = false) {
  return local && enabled && !busy && status === 'erro' && !awaitingReview;
}

// One timer per mounted project; a manual start or leaving the page cancels it.
export class AutoContinueTimer {
  private timer: ReturnType<typeof setTimeout> | undefined;
  attempts = 0;
  schedule(run: (attempt: number) => void) {
    this.cancel();
    const attempt = this.attempts + 1;
    const delay = retryDelay(attempt);
    this.timer = setTimeout(() => {
      this.timer = undefined;
      this.attempts = attempt;
      run(attempt);
    }, delay);
    return { attempt, delay };
  }
  cancel() { clearTimeout(this.timer); this.timer = undefined; }
  reset() { this.cancel(); this.attempts = 0; }
}