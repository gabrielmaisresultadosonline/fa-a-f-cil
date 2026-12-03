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
