// How wide a flat chart column is: true to the time it took (owner 2026-11-18, option ג).
import type { ChartColumn } from './execution-columns';

const positive = (value: number | null | undefined): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0;

/** Seconds a column stands for: what was run, else what was planned (a step not run keeps its planned width). */
export function columnSeconds(column: Pick<ChartColumn, 'timeSeconds' | 'distanceKm' | 'paceSeconds' | 'targetPace' | 'weight' | 'block'>): number {
  if (positive(column.timeSeconds)) return column.timeSeconds;
  const block = column.block;
  if (positive(block.plannedTimeSeconds)) return block.plannedTimeSeconds;
  const km = positive(column.distanceKm) ? column.distanceKm : block.plannedDistanceKm;
  const pace = positive(column.paceSeconds) ? column.paceSeconds : positive(column.targetPace) ? column.targetPace : null;
  if (positive(km) && pace != null) return km * pace;
  return Math.max(0.1, column.weight) * 300;
}

/**
 * Widths of the shown columns, true to time: every column at least `min` px, the rest of the room shared by seconds.
 * `room` is the width left after the gaps.
 */
export function timeWidths(seconds: number[], room: number, min: number): number[] {
  const widths = seconds.map(() => 0);
  let fixed = new Set<number>();
  for (let pass = 0; pass < seconds.length + 1; pass += 1) {
    const free = seconds.reduce((sum, value, index) => sum + (fixed.has(index) ? 0 : value), 0);
    const left = room - fixed.size * min;
    const unit = free > 0 ? Math.max(0, left) / free : 0;
    const next = new Set(fixed);
    seconds.forEach((value, index) => {
      widths[index] = fixed.has(index) ? min : value * unit;
      if (!fixed.has(index) && widths[index] < min) next.add(index);
    });
    if (next.size === fixed.size) break;
    fixed = next;
  }
  return widths.map((width, index) => (fixed.has(index) ? min : width));
}
