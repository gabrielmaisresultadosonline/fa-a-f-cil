/** Runs `fn` every `ms` only while the page is visible, and once right after it becomes visible again, so idle tabs cost no CPU. */
export function everyWhileVisible(fn: () => void, ms: number) {
  if (typeof document === "undefined") return () => {};
  let timer: ReturnType<typeof setInterval> | undefined;
  const start = () => { if (!timer) timer = setInterval(fn, ms); };
  const stop = () => { if (timer) clearInterval(timer); timer = undefined; };
  const change = () => { if (document.hidden) stop(); else { fn(); start(); } };
  if (!document.hidden) start();
  document.addEventListener("visibilitychange", change);
  return () => { stop(); document.removeEventListener("visibilitychange", change); };
}
