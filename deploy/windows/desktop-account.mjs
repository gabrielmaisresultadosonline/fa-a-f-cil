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

/** Login failure with the HTTP status the studio should show; the stage says which side failed. */
export class LoginStageError extends Error {
  constructor(message, status, stage) { super(message); this.status = status; this.stage = stage; }
}

/**
 * Account, password and plan are decided only by https://motionmro.com.br; this maps its answer
 * (or its absence) to a clear message instead of a generic local refusal.
 */
export function centralLoginError(e) {
  if (e?.codigo === 'central_unreachable') return new LoginStageError('Não foi possível conectar a https://motionmro.com.br para validar sua conta. Confira a internet e tente novamente.', 502, 'central');
  return new LoginStageError(`motionmro.com.br recusou o acesso: ${e?.message || 'acesso não confirmado.'}`, 401, 'central');
}

/** Polls a readiness probe (local data service) so a login right after Windows starts does not fail. */
export async function waitUntilReady(probe, { timeoutMs = 45000, intervalMs = 1500, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), now = Date.now } = {}) {
  const end = now() + timeoutMs;
  for (;;) {
    if (await Promise.resolve().then(probe).catch(() => false)) return true;
    if (now() >= end) return false;
    await sleep(intervalMs);
  }
}
