// Workout types and the short "code" shown as a chip wherever a coach picks or reads a workout.
// Pure, no React: the builder suggests a code live from the steps and the coach may override it.
//
//   INT · 6×800 · 5K    intervals: 6 reps of 800 m, ~5 km in the session
//   TH  · 3×10′         threshold: 3 reps of 10 min
//   HL  · 8×60″         hills: 8 reps of 60 s
//   PRG · 12K           progression, no repeat block: total distance
//   LR  · 18K           long run
//   EZ  · 45′           easy, time based
//
// The type prefixes are fixed identifiers (never translated), like the type values themselves.

import type { WorkoutStep } from '../../api/planning-contracts.ts';

export const WORKOUT_TYPE_VALUES = [
  'easy',
  'threshold',
  'intervals',
  'progression',
  'long',
  'tempo',
  'hills',
  'race',
  'other',
] as const;

export type WorkoutTypeValue = (typeof WORKOUT_TYPE_VALUES)[number];

export const WORKOUT_TYPE_PREFIX: Record<WorkoutTypeValue, string> = {
  easy: 'EZ',
  threshold: 'TH',
  intervals: 'INT',
  progression: 'PRG',
  long: 'LR',
  tempo: 'TMP',
  hills: 'HL',
  race: 'RC',
  other: 'OT',
};

export function isWorkoutType(value: string | null | undefined): value is WorkoutTypeValue {
  return typeof value === 'string' && (WORKOUT_TYPE_VALUES as readonly string[]).includes(value);
}

export function workoutTypePrefix(type: string | null | undefined): string {
  return isWorkoutType(type) ? WORKOUT_TYPE_PREFIX[type] : WORKOUT_TYPE_PREFIX.other;
}

const SEPARATOR = ' · ';

function positive(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

function stepSeconds(step: WorkoutStep): number {
  if (step.durationKind !== 'time' || !positive(step.durationValue)) return 0;
  if (step.durationUnit === 'minutes') return step.durationValue * 60;
  if (step.durationUnit === 'seconds') return step.durationValue;
  return 0;
}

function stepMeters(step: WorkoutStep): number {
  if (step.durationKind !== 'distance' || !positive(step.durationValue)) return 0;
  if (step.durationUnit === 'km') return step.durationValue * 1000;
  if (step.durationUnit === 'meters') return step.durationValue;
  return 0;
}

function isRepeat(step: WorkoutStep): boolean {
  return step.stepType === 'repeat';
}

function isRecovery(step: WorkoutStep): boolean {
  return ['recover', 'recovery', 'rest'].includes((step.stepType || '').toLowerCase());
}

function repeatCountOf(step: WorkoutStep): number {
  return Math.max(1, Math.round(Number(step.repeatCount) || 1));
}

type Totals = { seconds: number; meters: number; timeLeaves: number; distanceLeaves: number };

function addTotals(steps: ReadonlyArray<WorkoutStep>, multiplier: number, totals: Totals) {
  for (const step of steps) {
    if (isRepeat(step)) {
      addTotals(step.children ?? [], multiplier * repeatCountOf(step), totals);
      continue;
    }
    const seconds = stepSeconds(step);
    const meters = stepMeters(step);
    if (seconds > 0) {
      totals.seconds += seconds * multiplier;
      totals.timeLeaves += 1;
    }
    if (meters > 0) {
      totals.meters += meters * multiplier;
      totals.distanceLeaves += 1;
    }
  }
}

/** Seconds as `10′`, `60″` or `1′30″`. */
export function formatCodeDuration(totalSeconds: number): string {
  const seconds = Math.round(totalSeconds);
  if (seconds < 60) return `${seconds}″`;
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  if (rest === 0) return `${minutes}′`;
  if (minutes < 10) return `${minutes}′${String(rest).padStart(2, '0')}″`;
  return `${Math.round(seconds / 60)}′`;
}

/** Meters as `800` (under 1 km) or `1K`, `1.6K`, `12K`. */
export function formatCodeDistance(totalMeters: number): string {
  if (totalMeters < 1000) return String(Math.round(totalMeters));
  const km = Math.round((totalMeters / 1000) * 10) / 10;
  return `${Number.isInteger(km) ? km : km.toFixed(1)}K`;
}

function formatWork(step: WorkoutStep): string {
  const meters = stepMeters(step);
  if (meters > 0) return formatCodeDistance(meters);
  // Reps keep the unit the coach typed: 60 seconds stays 60″, 10 minutes stays 10′.
  const value = Number(step.durationValue);
  if (step.durationUnit === 'seconds' && Number.isInteger(value)) return `${value}″`;
  if (step.durationUnit === 'minutes' && Number.isInteger(value)) return `${value}′`;
  return formatCodeDuration(stepSeconds(step));
}

type MainSet = { count: number; work: string; distanceBased: boolean };

// The main set is the repeat block with the most work in it; a repeat of a repeat multiplies the counts.
function findMainSet(steps: ReadonlyArray<WorkoutStep>, outerCount = 1): { set: MainSet; weight: number } | null {
  let best: { set: MainSet; weight: number } | null = null;
  for (const step of steps) {
    if (!isRepeat(step)) continue;
    const count = outerCount * repeatCountOf(step);
    const children = step.children ?? [];
    const nested = findMainSet(children, count);
    const workLeaves = children.filter((child) => !isRepeat(child) && !isRecovery(child) && (stepSeconds(child) > 0 || stepMeters(child) > 0));
    let candidate: { set: MainSet; weight: number } | null = nested;
    if (!candidate && workLeaves.length > 0) {
      const distinct = [...new Set(workLeaves.map(formatWork))];
      const work = distinct.length === 1 ? distinct[0] : `(${distinct.join('+')})`;
      const totals: Totals = { seconds: 0, meters: 0, timeLeaves: 0, distanceLeaves: 0 };
      addTotals(workLeaves, count, totals);
      candidate = {
        set: { count, work, distanceBased: workLeaves.every((leaf) => stepMeters(leaf) > 0) },
        weight: totals.seconds + totals.meters / 3,
      };
    }
    if (candidate && (!best || candidate.weight > best.weight)) best = candidate;
  }
  return best;
}

/**
 * Suggested code for a workout: `PREFIX · N×work [· total]` when there is a main repeat block, otherwise
 * `PREFIX · total distance` or `PREFIX · total time`. Distance-based repeat blocks also show the session's
 * distance when it is known. An empty or unmeasurable workout gives the bare prefix.
 */
export function generateWorkoutCode(type: string | null | undefined, steps: ReadonlyArray<WorkoutStep> | null | undefined): string {
  const prefix = workoutTypePrefix(type);
  const list = steps ?? [];
  const totals: Totals = { seconds: 0, meters: 0, timeLeaves: 0, distanceLeaves: 0 };
  addTotals(list, 1, totals);

  const main = findMainSet(list);
  if (main) {
    const parts = [prefix, `${main.set.count}×${main.set.work}`];
    if (main.set.distanceBased && totals.meters >= 1000) parts.push(formatCodeDistance(totals.meters));
    return parts.join(SEPARATOR);
  }

  const useDistance = totals.meters > 0 && (totals.seconds === 0 || totals.distanceLeaves >= totals.timeLeaves);
  if (useDistance) return `${prefix}${SEPARATOR}${formatCodeDistance(totals.meters)}`;
  if (totals.seconds > 0) return `${prefix}${SEPARATOR}${formatCodeDuration(totals.seconds)}`;
  return prefix;
}

/** Lowercase, with the code's typographic marks flattened so "6x800" finds "6×800". */
export function normalizeCodeText(value: string | null | undefined): string {
  return (value ?? '')
    .toLocaleLowerCase()
    .replace(/×/g, 'x')
    .replace(/[′’]/g, "'")
    .replace(/″/g, '"')
    .replace(/·/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
