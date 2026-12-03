import type { Overlay } from './overlays';

/**
 * Finished animations are never lost: an overlay still pending in `base` adopts the html
 * that another snapshot (live production, saved copy, other screen) already produced for
 * the same overlay id. Only ids present in `base` are filled, so explicit deletions stay deleted.
 */
export function adoptFinished(base: Overlay[], ...others: (Overlay[] | undefined)[]): Overlay[] {
  const done = new Map<string, Overlay>();
  for (const list of others) for (const item of list ?? []) if (item.html && !done.has(item.id)) done.set(item.id, item);
  if (!done.size) return base;
  let changed = false;
  const next = base.map(item => {
    if (item.html) return item;
    const finished = done.get(item.id);
    if (!finished?.html) return item;
    changed = true;
    return { ...item, html: finished.html, ...(finished.imagens ? { imagens: finished.imagens } : {}) };
  });
  return changed ? next : base;
}

export const pendingOverlays = (items: Overlay[]) => items.filter(item => !item.html).length;

/** Every planned overlay already has its animation (and no cut review is pending): nothing is left to create. */
export const allOverlaysFinished = (p: { overlays: Overlay[]; awaitingReview?: boolean | undefined; cortesAutomaticos?: boolean | undefined }) =>
  p.overlays.length > 0 && !p.awaitingReview && !p.cortesAutomaticos && p.overlays.every(item => !!item.html);

const finishedCount = (items: Overlay[]) => items.filter(item => !!item.html).length;

export interface FinishedGuard { overlays: Overlay[]; lost: Overlay[]; restored: boolean }

/**
 * A save may only drop finished overlays the customer deleted (ids in `allowed`) or that a real cut removed ("corte").
 * When a save would keep fewer finished overlays than an already stored list (stale copy, empty list, unexpected
 * re-plan with new ids), the stored list wins and pending slots adopt any html the new list produced.
 */
export function protectFinished(next: Overlay[], stored: (Overlay[] | undefined)[], allowed: "corte" | string[] = []): FinishedGuard {
  if (allowed === "corte") return { overlays: next, lost: [], restored: false };
  const allow = new Set(allowed);
  const ids = new Set(next.map(item => item.id));
  let best: Overlay[] | undefined, lost: Overlay[] = [];
  for (const list of stored) {
    const kept = (list ?? []).filter(item => !allow.has(item.id));
    const missing = kept.filter(item => item.html && !ids.has(item.id));
    if (missing.length && (!best || finishedCount(kept) > finishedCount(best))) { best = kept; lost = missing; }
  }
  if (!best) return { overlays: next, lost: [], restored: false };
  if (finishedCount(next) >= finishedCount(best)) return { overlays: next, lost, restored: false };
  return { overlays: adoptFinished(best, next, ...stored), lost, restored: true };
}
