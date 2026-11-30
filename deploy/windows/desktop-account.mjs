// Node-only helpers for the desktop bridge login; never import from src/.
import { randomUUID } from 'node:crypto';

/** Accepted central accounts always get the full local plan; the central license is the real gate. */
export const LOCAL_PLAN = 'agency';
export const normalizeEmail = (email) => String(email || '').trim().toLowerCase();

/** The central domain refuses an installation id already linked to a different customer. */
export const isOwnerConflict = (e) => e?.codigo === 'installation_owner' || /pertence a outro cliente/i.test(String(e?.message || ''));

/**
 * Each customer account on this PC gets its own central installation id, so a second
 * account (or the admin testing first) never locks the next customer out.
 */
export async function loginWithInstallation(session, email, attempt, newId = randomUUID) {
  const key = normalizeEmail(email);
  const known = session.installations?.[key];
  let id = known || session.installationId || newId();
  let accepted;
  try { accepted = await attempt(id); }
  catch (e) {
    if (!isOwnerConflict(e)) throw e;
    id = newId();
    accepted = await attempt(id);
  }
  const switched = Boolean(session.userId && session.userId !== accepted.userId);
  session.installations = { ...(session.installations || {}), [key]: id };
  session.installationId = id;
  // Public-sample consent belongs to one account; a different account starts with it off.
  if (switched) session.allowPublic = false;
  return { accepted, switched };
}
