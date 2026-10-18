// Summary row for the km splits of a planned workout: the average pace over the planned work
// segments against their target. Pure, no React. Each km split is placed by cumulative distance and
// weighted by how much of it falls inside a work segment.
import type { WorkoutKmSplitDto } from '../api/contracts.ts';
import type { PlanStepSpan } from './planOverlay.ts';

export type ProgressionSummary = {
  /** Number of work segments that count. */
  segments: number;
  /** Average actual pace over the work segments, s/km. */
  actualSeconds: number;
  /** Distance-weighted target pace (midpoint of each range), null when no segment has a target. */
  targetSeconds: number | null;
  /** actual - target in seconds per km: negative = faster than the target. */
  deltaSeconds: number | null;
};

function finite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

export function buildProgressionSummary(
  splits: ReadonlyArray<Pick<WorkoutKmSplitDto, 'distanceMeters' | 'timeSeconds'>>,
  spans: ReadonlyArray<PlanStepSpan> | undefined,
): ProgressionSummary | null {
  const work = (spans ?? []).filter((span) => span.kind === 'work' && span.endMeters > span.startMeters);
  if (work.length === 0 || splits.length === 0) return null;

  let start = 0;
  let meters = 0;
  let seconds = 0;
  for (const split of splits) {
    const end = start + split.distanceMeters;
    if (split.distanceMeters > 0 && finite(split.timeSeconds) && split.timeSeconds > 0) {
      for (const span of work) {
        const overlap = Math.min(end, span.endMeters) - Math.max(start, span.startMeters);
        if (overlap > 0) {
          meters += overlap;
          seconds += (split.timeSeconds / split.distanceMeters) * overlap;
        }
      }
    }
    start = end;
  }
  if (meters <= 0) return null;

  let targetMeters = 0;
  let targetWeighted = 0;
  for (const span of work) {
    const fast = finite(span.fastest) ? span.fastest : span.slowest;
    const slow = finite(span.slowest) ? span.slowest : span.fastest;
    if (!finite(fast) || !finite(slow)) continue;
    const length = span.endMeters - span.startMeters;
    targetMeters += length;
    targetWeighted += ((fast + slow) / 2) * length;
  }
  const actualSeconds = (seconds / meters) * 1000;
  const targetSeconds = targetMeters > 0 ? targetWeighted / targetMeters : null;
  return {
    segments: work.length,
    actualSeconds,
    targetSeconds,
    deltaSeconds: targetSeconds == null ? null : actualSeconds - targetSeconds,
  };
}

/** The row is shown only when the plan gives the work segments a target pace to compare against. */
export function showableSummary(summary: ProgressionSummary | null): ProgressionSummary | null {
  return summary && summary.targetSeconds != null ? summary : null;
}
