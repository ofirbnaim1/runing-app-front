import type { WorkoutStep } from '../../api/planning-contracts.ts';
import { estimateWorkoutForAthlete, valueRange, type AthletePaceContext, type WorkoutEstimate, type WorkoutPart } from './athlete-estimate.ts';

// The athletes the board Library is computed for ("in focus"): each workout row shows their distance and
// main-part pace (one athlete: the number, several: the range), and the hover card breaks it down per part.

export type FocusAthlete = {
  athleteId: string;
  name: string;
  pace: AthletePaceContext;
};

export type Range = { low: number; high: number };

export type FocusEstimate = {
  athlete: FocusAthlete;
  estimate: WorkoutEstimate;
};

export type FocusSummary = {
  perAthlete: FocusEstimate[];
  /** Total distance (m) across the athletes in focus. */
  meters: Range | null;
  seconds: Range | null;
  /** Average pace (s/km) of the running in the main part. */
  mainPace: Range | null;
};

/** Up to this many athletes the hover card shows a column each; above it, a range with "show each". */
export const MAX_FOCUS_COLUMNS = 4;

export function summarizeForFocus(steps: ReadonlyArray<WorkoutStep> | null | undefined, athletes: ReadonlyArray<FocusAthlete>): FocusSummary {
  const perAthlete = athletes.map((athlete) => ({ athlete, estimate: estimateWorkoutForAthlete(steps, athlete.pace) }));
  // A distance is only shown when it is complete: half a workout's kilometres would mislead.
  const complete = perAthlete.filter(({ estimate }) => estimate.status === 'complete');
  return {
    perAthlete,
    meters: valueRange(complete.map(({ estimate }) => estimate.meters)),
    seconds: valueRange(complete.map(({ estimate }) => estimate.seconds)),
    mainPace: valueRange(perAthlete.map(({ estimate }) => estimate.parts.main?.avgPace)),
  };
}

export type PartRow = {
  part: WorkoutPart | 'total';
  /** One cell per athlete: distance (m), time (s) and the running pace (s/km). */
  cells: Array<{ meters: number | null; seconds: number | null; pace: number | null }>;
};

/** Warm-up, main part, cool-down and total, each with a cell per athlete; parts the workout lacks are left out. */
export function focusPartRows(summary: FocusSummary): PartRow[] {
  const parts: WorkoutPart[] = ['warmup', 'main', 'cooldown'];
  const rows: PartRow[] = parts
    .filter((part) => summary.perAthlete.some(({ estimate }) => estimate.parts[part] != null))
    .map((part) => ({
      part,
      cells: summary.perAthlete.map(({ estimate }) => {
        const value = estimate.parts[part];
        return { meters: value?.meters || null, seconds: value?.seconds || null, pace: value?.avgPace ?? null };
      }),
    }));
  rows.push({
    part: 'total',
    cells: summary.perAthlete.map(({ estimate }) => ({
      meters: estimate.status === 'complete' ? estimate.meters : null,
      seconds: estimate.status === 'complete' ? estimate.seconds : null,
      pace: estimate.avgPace,
    })),
  });
  return rows;
}

/** The athletes in focus that are still on the board, in board order. */
export function resolveFocus<T extends { athleteId: string }>(ids: readonly string[], athletes: readonly T[]): T[] {
  const wanted = new Set(ids);
  return athletes.filter((athlete) => wanted.has(athlete.athleteId));
}

export const FOCUS_KEY = 'rc.library.focus.v1';

export type WeekEffect = { beforeKm: number; afterKm: number; targetKm: number | null };

/** The athlete's planned week before and after adding a workout of `addMeters` (H2: shown while dragging). */
export function weekEffect(
  week: { targetKm: number | null; plannedQualityKm: number; plannedAutofillKm: number; unplannedKm: number } | null | undefined,
  addMeters: number | null,
): WeekEffect | null {
  if (!week || addMeters == null || addMeters <= 0) return null;
  const beforeKm = Math.round((week.plannedQualityKm + week.plannedAutofillKm + week.unplannedKm) * 10) / 10;
  return { beforeKm, afterKm: Math.round((beforeKm + addMeters / 1000) * 10) / 10, targetKm: week.targetKm };
}
