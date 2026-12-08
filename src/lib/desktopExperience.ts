export const DESKTOP_SUPPORT_MESSAGE = "Olá, vim pelo Motion MRO, estou precisando de suporte!";
export const DESKTOP_SUPPORT_URL = `https://wa.me/555192835863?text=${encodeURIComponent(DESKTOP_SUPPORT_MESSAGE)}`;
export function remainingDays(expiresAt: string | null, now = Date.now()) {
  if (!expiresAt) return null;
  const end = Date.parse(expiresAt);
  return Number.isFinite(end) ? Math.max(0, Math.ceil((end - now) / 86400000)) : 0;
}
export function desktopSettingsLocked(desktop: boolean, data: { model?: string; engine?: string }) {
  return desktop && (data.model !== undefined || data.engine !== undefined);
}