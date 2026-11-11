// A lap's time as Garmin Connect has it (owner 2026-11-11, Hananel's 200 m reps): the FIT lap timer keeps the
// fraction of a second, and a 200 m rep of 39.685 s is 3:18/km, not the 3:20 of a whole 40 s. Pace and sums use the
// exact time; laps stored before it fall back to whole seconds.

type Timed = { timeSeconds: number; exactTimeSeconds?: number | null };

/** The lap's exact seconds, or its whole seconds when it has none. */
export function lapSeconds(lap: Timed): number {
  return lap.exactTimeSeconds != null && Number.isFinite(lap.exactTimeSeconds) && lap.exactTimeSeconds > 0
    ? lap.exactTimeSeconds
    : lap.timeSeconds;
}

/** Laps shorter than this show tenths ("0:39.7"), like Garmin Connect; longer ones stay m:ss. */
export const TENTHS_UNDER_SECONDS = 120;

/** A short lap's exact time with tenths, or null when it has no exact time or is long enough for m:ss. */
export function formatLapTenths(lap: Timed): string | null {
  const exact = lap.exactTimeSeconds;
  if (exact == null || !Number.isFinite(exact) || exact <= 0 || exact >= TENTHS_UNDER_SECONDS) return null;
  const tenths = Math.round(exact * 10);
  const minutes = Math.floor(tenths / 600);
  const rest = tenths - minutes * 600;
  return `${minutes}:${String(Math.floor(rest / 10)).padStart(2, '0')}.${rest % 10}`;
}
