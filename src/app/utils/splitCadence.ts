// Average cadence (steps per minute) of each km split, read from the stream samples. Pure, no React.
import type { WorkoutKmSplitDto, WorkoutStreamPointDto } from '../api/contracts.ts';

function finite(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** One entry per split: the mean cadence of the samples inside that split's distance window, null without any. */
export function splitCadences(
  splits: ReadonlyArray<Pick<WorkoutKmSplitDto, 'distanceMeters'>>,
  points: ReadonlyArray<WorkoutStreamPointDto>,
): Array<number | null> {
  const result: Array<number | null> = [];
  let start = 0;
  for (const split of splits) {
    const end = start + (finite(split.distanceMeters) ? split.distanceMeters : 0);
    let sum = 0;
    let count = 0;
    for (const point of points) {
      if (!finite(point.d) || !finite(point.cad) || point.cad <= 0) continue;
      if (point.d >= start && point.d < end) {
        sum += point.cad;
        count += 1;
      }
    }
    result.push(count > 0 ? Math.round(sum / count) : null);
    start = end;
  }
  return result;
}
