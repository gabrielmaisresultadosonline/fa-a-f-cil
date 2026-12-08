/** Tells the local program that somebody is using the studio; after one hour without it the PC closes MotionMRO to free memory. */
export const ACTIVITY_INTERVAL_MS = 60_000;
export function createActivityReporter(send: () => void, now: () => number = Date.now) {
  let last = -Infinity;
  return () => { const t = now(); if (t - last < ACTIVITY_INTERVAL_MS) return false; last = t; send(); return true; };
}
export function watchDesktopActivity() {
  if (typeof window === "undefined") return () => {};
  const report = createActivityReporter(() => { void fetch("/desktop/activity", { method: "POST", keepalive: true }).catch(() => {}); });
  const events = ["pointerdown", "keydown", "wheel", "touchstart"] as const;
  report();
  for (const e of events) window.addEventListener(e, report, { passive: true });
  return () => { for (const e of events) window.removeEventListener(e, report); };
}
