// One colour per compared run, keyed by its activityId, shared by the selection chips, the picker, the chart
// and the metric table, so a run keeps its colour everywhere and when other runs are added, removed or
// reordered.

/**
 * Series colours in fixed order: milky pastels that read on the dark Glass surface (lilac, apricot, mint,
 * periwinkle, rose, straw). The screen compares at most six runs, so every run gets its own hue; a seventh
 * slot would reuse the order with a dashed line.
 */
export const COMPARE_SERIES_COLORS = ['#D7B8FF', '#F6C9A1', '#A6E3D8', '#B9C7FF', '#F4B6CA', '#E3DFA4'] as const;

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
