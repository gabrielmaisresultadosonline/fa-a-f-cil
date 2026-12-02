import { useEffect, useRef, useState } from 'react';
import { isDesktopInstallation } from '@/lib/desktopEntry';
import { AUTO_CONTINUE_EVENT, AUTO_CONTINUE_KEY, AutoContinueTimer, canAutoContinue } from '@/lib/autoContinue';

export function useAutoContinuePreference() {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    const read = () => { try { setEnabled(localStorage.getItem(AUTO_CONTINUE_KEY) === 'true'); } catch { setEnabled(false); } };
    read();
    window.addEventListener('storage', read);
    window.addEventListener(AUTO_CONTINUE_EVENT, read);
    return () => { window.removeEventListener('storage', read); window.removeEventListener(AUTO_CONTINUE_EVENT, read); };
  }, []);
  function change(value: boolean) {
    try { localStorage.setItem(AUTO_CONTINUE_KEY, String(value)); } catch { /* Still usable for this page when storage is unavailable. */ }
    setEnabled(value);
    window.dispatchEvent(new Event(AUTO_CONTINUE_EVENT));
  }
  return { enabled, change };
}

export function useAutoContinue({ id, status, busy, awaitingReview = false, run }: {
  id: string; status?: string | undefined; busy: boolean; awaitingReview?: boolean | undefined; run: (attempt: number) => void;
}) {
  const { enabled, change } = useAutoContinuePreference();
  const timer = useRef(new AutoContinueTimer());
  const latest = useRef(run);
  latest.current = run;
  const [pending, setPending] = useState<{ attempt: number; delay: number } | null>(null);
  const local = isDesktopInstallation();
  useEffect(() => { timer.current.reset(); }, [id]);
  useEffect(() => {
    const scheduler = timer.current;
    if (status === 'pronto' || !enabled) scheduler.reset();
    if (!canAutoContinue(local, enabled, busy, status, awaitingReview)) { scheduler.cancel(); setPending(null); return; }
    setPending(scheduler.schedule(attempt => { setPending(null); latest.current(attempt); }));
    return () => scheduler.cancel();
  }, [id, status, busy, awaitingReview, enabled, local]);
  return { local, enabled, change, pending };
}