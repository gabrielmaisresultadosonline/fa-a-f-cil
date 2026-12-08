// Promotional code typed at signup. Kept in localStorage (not sessionStorage) because the
// e-mail confirmation link usually opens in another tab, where the session copy is gone.
const KEY = "motionmro:pending-trial";
export function savePendingTrial(code: string, storage: Pick<Storage, "setItem"> = localStorage) {
  const clean = code.trim().toUpperCase();
  if (clean.length >= 4) storage.setItem(KEY, clean);
}
/** Returns the stored code once and removes it, so a rejected code is never retried in a loop. */
export function takePendingTrial(storage: Pick<Storage, "getItem" | "removeItem"> = localStorage): string | null {
  const code = storage.getItem(KEY);
  if (code) storage.removeItem(KEY);
  return code && code.trim().length >= 4 ? code.trim() : null;
}

/** Welcome trial fallback when the signup tab's stored code is gone (e-mail confirmed on another device):
 *  each account tries the public welcome code once per browser; the server decides whether it is a new signup. */
export function welcomeTrialToTry(code: string, userId: string, storage: Pick<Storage, "getItem" | "setItem"> = localStorage): string | null {
  const clean = code.trim().toUpperCase();
  if (clean.length < 4) return null;
  const key = `motionmro:welcome-trial:${userId}`;
  if (storage.getItem(key)) return null;
  storage.setItem(key, "1");
  return clean;
}
