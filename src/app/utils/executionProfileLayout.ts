// Geometry for the "plan vs execution" profile bar (ExecutionProfile): column positions, how many deviation
// labels fit at the current density, which rep numbers to print and which column a pointer is on.
// Pure functions so the 5-rep and 45-rep cases can be tested without a browser.

export type ColumnBox = { x: number; w: number; c: number };
export type ProfileDensity = 'wide' | 'mid' | 'dense';

/** Mirrors laid-out columns so the first block sits at the right edge (Hebrew reading order: warm-up right, cool-down left). */
export function mirrorColumns(boxes: ReadonlyArray<ColumnBox>): ColumnBox[] {
  const total = boxes.length > 0 ? boxes[boxes.length - 1].x + boxes[boxes.length - 1].w : 0;
  return boxes.map((box) => ({ x: total - box.x - box.w, w: box.w, c: total - box.c }));
}

/** One column per block; widths follow the block weights, `gap` px between columns. */
export function layoutColumns(weights: ReadonlyArray<number>, width: number, gap: number): ColumnBox[] {
  const count = weights.length;
  if (count === 0) return [];
  const positive = weights.map((weight) => (Number.isFinite(weight) && weight > 0 ? weight : 0));
  const sum = positive.reduce((total, weight) => total + weight, 0);
  const available = Math.max(width - gap * (count - 1), count);
  let x = 0;
  return positive.map((weight) => {
    const w = sum > 0 ? (available * weight) / sum : available / count;
    const box = { x, w, c: x + w / 2 };
    x += w + gap;
    return box;
  });
}

export function columnGap(count: number): number {
  return count > 24 ? 2 : 3;
}

/** Wide (28px+): a label on every rep, ✓ included. Below that only the reps that deviated get one, as far as they fit. */
export function profileDensity(narrowestRepWidth: number): ProfileDensity {
  if (narrowestRepWidth >= 28) return 'wide';
  if (narrowestRepWidth >= 14) return 'mid';
  return 'dense';
}

/** Corner radius shrinks with the column so thin columns stay bars and do not turn into dots. */
export function columnRadius(width: number): number {
  return Math.max(2, Math.min(7, width / 3.5));
}

/** Estimated width of a 12px bold label. */
export function labelWidth(text: string): number {
  return text.length * 7 + 12;
}

export type LabelCandidate = {
  /** Index of the column. */
  index: number;
  text: string;
  /** In range (✓): shown only in the wide density. */
  good: boolean;
  /** Size of the deviation; bigger ones get the room first. */
  magnitude: number;
};

/**
 * The labels to draw above the columns, never overlapping. The chosen column always gets its label;
 * the rest are placed from the biggest deviation down while there is room.
 */
export function placeLabels(
  candidates: ReadonlyArray<LabelCandidate>,
  boxes: ReadonlyArray<ColumnBox>,
  selectedIndex: number | null,
  density: ProfileDensity,
  measure: (text: string) => number = labelWidth,
): Array<LabelCandidate & { selected: boolean }> {
  const placed: Array<[number, number]> = [];
  const out: Array<LabelCandidate & { selected: boolean }> = [];
  const fits = (center: number, width: number) => placed.every(([left, right]) => center + width / 2 + 3 < left || center - width / 2 - 3 > right);
  const take = (candidate: LabelCandidate, selected: boolean) => {
    const box = boxes[candidate.index];
    if (!box) return;
    const width = measure(candidate.text);
    placed.push([box.c - width / 2, box.c + width / 2]);
    out.push({ ...candidate, selected });
  };
  const chosen = candidates.find((candidate) => candidate.index === selectedIndex);
  if (chosen) take(chosen, true);
  const rest = candidates
    .filter((candidate) => candidate.index !== selectedIndex && (density === 'wide' || !candidate.good))
    .sort((a, b) => b.magnitude - a.magnitude || a.index - b.index);
  for (const candidate of rest) {
    const box = boxes[candidate.index];
    if (box && fits(box.c, measure(candidate.text))) take(candidate, false);
  }
  return out;
}

/** Keeps a label of `width` px centred on `center` inside the chart. */
export function clampLabelCenter(center: number, width: number, chartWidth: number): number {
  return Math.max(width / 2, Math.min(chartWidth - width / 2, center));
}

export type RepTick = { index: number; repNumber: number };

/** Rep numbers under the ribbon: all when wide, odd ones when mid, 1/5/10… when dense; the chosen rep always. */
export function repNumberTicks(
  reps: ReadonlyArray<RepTick>,
  boxes: ReadonlyArray<ColumnBox>,
  selectedIndex: number | null,
  density: ProfileDensity,
  minSpacing = 16,
): RepTick[] {
  const last = reps.reduce((max, rep) => Math.max(max, rep.repNumber), 0);
  const wanted = (n: number) => density === 'wide' || n === last || (density === 'mid' ? n % 2 === 1 : n === 1 || n % 5 === 0);
  const shown = reps.filter((rep) => rep.index === selectedIndex || wanted(rep.repNumber));
  const selected = shown.find((rep) => rep.index === selectedIndex);
  const out: RepTick[] = [];
  for (const rep of shown) {
    const box = boxes[rep.index];
    if (!box) continue;
    if (rep !== selected) {
      const tooClose = [...out, ...(selected ? [selected] : [])].some((other) => Math.abs((boxes[other.index]?.c ?? -1e9) - box.c) < minSpacing);
      if (tooClose) continue;
    }
    out.push(rep);
  }
  return out.sort((a, b) => a.index - b.index);
}

/** The column whose centre is nearest to `x` (px from the chart's left edge). */
export function nearestColumn(boxes: ReadonlyArray<ColumnBox>, x: number): number {
  let best = 0;
  let distance = Infinity;
  boxes.forEach((box, index) => {
    const d = Math.abs(box.c - x);
    if (d < distance) { distance = d; best = index; }
  });
  return best;
}
