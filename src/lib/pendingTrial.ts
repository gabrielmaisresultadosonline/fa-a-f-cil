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
