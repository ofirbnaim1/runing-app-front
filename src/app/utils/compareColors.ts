// One colour per compared run, keyed by its activityId, shared by the selection chips, the picker, the chart
// and the metric table, so a run keeps its colour everywhere and when other runs are added, removed or
// reordered.

/**
 * Series colours in fixed order (validated for CVD separation on the Glass graphite surface:
 * orchid, amber, indigo, coral, teal). Slots 6–8 reuse the order with a dashed line so they stay
 * distinguishable without inventing new hues.
 */
export const COMPARE_SERIES_COLORS = ['#E58BFF', '#F5C76B', '#7C83FF', '#FF7A5C', '#5FD4C4'] as const;

export type CompareColorStyle = { color: string; dashed: boolean };

/** activityId → colour slot (0-based). */
export type CompareColorSlots = Readonly<Record<string, number>>;

export function getCompareSeriesStyle(slot: number): CompareColorStyle {
  const safeSlot = Math.max(0, Math.floor(Number.isFinite(slot) ? slot : 0));
  return {
    color: COMPARE_SERIES_COLORS[safeSlot % COMPARE_SERIES_COLORS.length],
    dashed: safeSlot >= COMPARE_SERIES_COLORS.length,
  };
}

/**
 * Colour slots for the given runs. A run that already had a slot keeps it; a new run takes the lowest
 * free slot, in list order. Runs no longer listed release their slot. With no previous assignment the
 * slots follow the list order (0, 1, 2…), matching the order the runs were picked.
 */
export function assignCompareColorSlots(activityIds: ReadonlyArray<string>, previous: CompareColorSlots = {}) {
  const ids = [...new Set(activityIds.filter(Boolean))];
  const next: Record<string, number> = {};
  const taken = new Set<number>();

  ids.forEach((id) => {
    const slot = previous[id];
    if (Number.isInteger(slot) && slot >= 0 && !taken.has(slot)) {
      next[id] = slot;
      taken.add(slot);
    }
  });

  let cursor = 0;
  ids.forEach((id) => {
    if (id in next) return;
    while (taken.has(cursor)) cursor += 1;
    next[id] = cursor;
    taken.add(cursor);
  });

  return next;
}

/** The colour of a run; a run without a slot gets the first colour so callers never crash. */
export function getCompareColor(slots: CompareColorSlots, activityId: string): CompareColorStyle {
  return getCompareSeriesStyle(slots[activityId] ?? 0);
}
