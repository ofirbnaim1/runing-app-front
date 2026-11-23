// A lap's time as Garmin Connect has it (owner 2026-11-11, Hananel's 200 m reps): the FIT lap timer keeps the
// fraction of a second, and a 200 m rep of 39.685 s is 3:18/km, not the 3:20 of a whole 40 s. Pace and sums use the
// exact time; laps stored before it fall back to whole seconds. The time itself shows whole seconds only (owner
// 2026-11-23: "0:45.0" — the athlete does not need tenths).

type Timed = { timeSeconds: number; exactTimeSeconds?: number | null };

/** The lap's exact seconds, or its whole seconds when it has none. */
export function lapSeconds(lap: Timed): number {
  return lap.exactTimeSeconds != null && Number.isFinite(lap.exactTimeSeconds) && lap.exactTimeSeconds > 0
    ? lap.exactTimeSeconds
    : lap.timeSeconds;
}
