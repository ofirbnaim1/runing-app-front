/** Metres of drift allowed between a recorded lap and the km split in the same position. */
export const LAP_SPLIT_DISTANCE_TOLERANCE_M = 30;
/** Seconds of drift allowed between their durations. */
export const LAP_SPLIT_TIME_TOLERANCE_S = 10;
/** ...or this share of the split time, whichever is larger (the device and the stream cut the km at slightly different points). */
export const LAP_SPLIT_TIME_TOLERANCE_RATIO = 0.04;

type LapLike = { distanceKm: number; timeSeconds: number };
type SplitLike = { distanceMeters: number; timeSeconds: number };

/**
 * True when the recorded laps are just Garmin's automatic 1 km laps, i.e. they repeat the km-splits table:
 * the same count, and every lap matches the split in its position (distance and time). The last, partial
 * lap matches the last, partial split. Manual laps and structured-workout intervals differ, so they return false.
 */
export function lapsDuplicateKmSplits(laps: ReadonlyArray<LapLike>, splits: ReadonlyArray<SplitLike>): boolean {
  if (laps.length === 0 || laps.length !== splits.length) return false;
  return laps.every((lap, index) => {
    const split = splits[index];
    if (!(lap.distanceKm > 0) || !(split.distanceMeters > 0)) return false;
    const distanceOk = Math.abs(lap.distanceKm * 1000 - split.distanceMeters) <= LAP_SPLIT_DISTANCE_TOLERANCE_M;
    const timeOk = !(lap.timeSeconds > 0) || !(split.timeSeconds > 0) || Math.abs(lap.timeSeconds - split.timeSeconds) <= Math.max(LAP_SPLIT_TIME_TOLERANCE_S, split.timeSeconds * LAP_SPLIT_TIME_TOLERANCE_RATIO);
    return distanceOk && timeOk;
  });
}
