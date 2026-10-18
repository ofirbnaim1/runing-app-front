// Workout types and the short "code" shown as a chip wherever a coach picks or reads a workout.
// Pure, no React: the builder suggests a code live from the steps and the coach may override it.
//
//   INT · 6×800 · 5K    intervals: 6 reps of 800 m, ~5 km in the session
//   INT · 5×(1.5K+90″)  intervals with a timed recovery: the whole repetition is shown, no session total
//   THR · 3×10′         threshold: 3 reps of 10 min
//   HIL · 8×60″         hills: 8 reps of 60 s
//   PRG · 12K           progression, no repeat block: total distance
//   LNG · 18K           long run
//   EAS · 45′           easy, time based
//
// The prefix always follows the workout type. A workout with no specific type (unset or "other") takes
// its type from its name (English or Hebrew), then from its structure (a repeat block means intervals).
//
// The type prefixes are fixed identifiers (never translated), like the type values themselves.

import type { WorkoutStep } from '../../api/planning-contracts.ts';

export const WORKOUT_TYPE_VALUES = [
  'easy',
  'recovery',
  'threshold',
  'intervals',
  'fartlek',
  'progression',
  'long',
  'tempo',
  'hills',
  'strides',
  'test',
  'race',
  'other',
] as const;

export type WorkoutTypeValue = (typeof WORKOUT_TYPE_VALUES)[number];

export const DEFAULT_WORKOUT_TYPE_PREFIX: Readonly<Record<WorkoutTypeValue, string>> = {
  easy: 'EAS',
  recovery: 'REC',
  threshold: 'THR',
  intervals: 'INT',
  fartlek: 'FRT',
  progression: 'PRG',
  long: 'LNG',
  tempo: 'TMP',
  hills: 'HIL',
  strides: 'STR',
  test: 'TST',
  race: 'RAC',
  other: 'WRK',
};

// Name keywords per type, most specific first.
const NAME_KEYWORDS: ReadonlyArray<readonly [WorkoutTypeValue, RegExp]> = [
  ['strides', /\bstrides?\b|\bdrills?\b|סטרייד|שיפורים|תרגילי ריצה/i],
  ['fartlek', /\bfartlek\b|פרטלק|פארטלק/i],
  ['hills', /\bhills?\b|\buphill\b|עליות|עלייה|גבעות/i],
  ['progression', /\bprogress|\bnegative split|פרוגרסי|מתגברת/i],
  ['threshold', /\bthreshold\b|\bcruise\b|קצב סף|(^|\s)סף(\s|$)/i],
  ['tempo', /\btempo\b|טמפו/i],
  ['recovery', /\brecovery\b|\bshakeout\b|התאוששות|שחרור/i],
  ['long', /\blong\b|\blsd\b|ריצה ארוכה|(^|\s)ארוכה(\s|$)/i],
  ['race', /\brace\b|\bmarathon\b|תחרות|מירוץ|מרתון/i],
  ['test', /\btest\b|\btime trial\b|\bvo2\b|מבחן|בוחן/i],
  ['intervals', /\binterval|\brepeats?\b|\breps\b|אינטרוול|מקטעים|חזרות|\d\s*[x×*]\s*\d/i],
  ['easy', /\beasy\b|\baerobic\b|ריצה קלה|אירובי|(^|\s)קלה?(\s|$)/i],
];

/** Workout type guessed from a workout's name (English or Hebrew); null when nothing matches. */
export function inferWorkoutTypeFromName(name: string | null | undefined): WorkoutTypeValue | null {
  const text = (name ?? '').trim();
  if (!text) return null;
  for (const [type, pattern] of NAME_KEYWORDS) if (pattern.test(text)) return type;
  return null;
}

/** The type the code prefix follows: the chosen type when it is specific, else the name's, else the structure's. */
export function resolveCodeType(
  type: string | null | undefined,
  name?: string | null,
  steps?: ReadonlyArray<WorkoutStep> | null,
): WorkoutTypeValue {
  if (isWorkoutType(type) && type !== 'other') return type;
  const fromName = inferWorkoutTypeFromName(name);
  if (fromName) return fromName;
  if ((steps ?? []).some((step) => step.stepType === 'repeat')) return 'intervals';
  return 'other';
}

export function isWorkoutType(value: string | null | undefined): value is WorkoutTypeValue {
  return typeof value === 'string' && (WORKOUT_TYPE_VALUES as readonly string[]).includes(value);
}

/** Kept for callers that read the built-in table; the live prefix (with the coach's edits) is workoutTypePrefix(). */
export const WORKOUT_TYPE_PREFIX = DEFAULT_WORKOUT_TYPE_PREFIX;

// The coach's own prefixes (library "Type prefixes" dialog). Set once per page from workout-type-settings.ts;
// an empty map means every type uses its built-in prefix.
let prefixOverrides: Readonly<Partial<Record<WorkoutTypeValue, string>>> = {};

export function setWorkoutTypePrefixOverrides(overrides: Readonly<Partial<Record<WorkoutTypeValue, string>>>) {
  prefixOverrides = overrides;
}

export function workoutTypePrefix(type: string | null | undefined): string {
  const key: WorkoutTypeValue = isWorkoutType(type) ? type : 'other';
  return prefixOverrides[key]?.trim() || DEFAULT_WORKOUT_TYPE_PREFIX[key];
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
  const seconds = stepSeconds(step);
  // 1.5 minutes reads 90″, the way a coach says it.
  if (seconds > 0 && seconds < 120 && Number.isInteger(Math.round(seconds))) return `${Math.round(seconds)}″`;
  return formatCodeDuration(seconds);
}

type MainSet = { count: number; work: string; distanceBased: boolean; withRecovery: boolean };

// The main set is the repeat block with the most work in it; a repeat of a repeat multiplies the counts.
// Its label lists every measured step of one repetition, recovery included: 5×(1.5K+90″).
function findMainSet(steps: ReadonlyArray<WorkoutStep>, outerCount = 1): { set: MainSet; weight: number } | null {
  let best: { set: MainSet; weight: number } | null = null;
  for (const step of steps) {
    if (!isRepeat(step)) continue;
    const count = outerCount * repeatCountOf(step);
    const children = step.children ?? [];
    const nested = findMainSet(children, count);
    const measured = children.filter((child) => !isRepeat(child) && (stepSeconds(child) > 0 || stepMeters(child) > 0));
    const workLeaves = measured.filter((child) => !isRecovery(child));
    let candidate: { set: MainSet; weight: number } | null = nested;
    if (!candidate && workLeaves.length > 0) {
      const distanceBased = workLeaves.every((leaf) => stepMeters(leaf) > 0);
      // Distance reps show the whole repetition, recovery included (5×(1.5K+90″)); time reps stay 3×10′.
      const showRecovery = distanceBased && measured.length > workLeaves.length;
      const parts = showRecovery ? measured.map(formatWork) : [...new Set(workLeaves.map(formatWork))];
      const work = parts.length === 1 ? parts[0] : `(${parts.join('+')})`;
      const totals: Totals = { seconds: 0, meters: 0, timeLeaves: 0, distanceLeaves: 0 };
      addTotals(workLeaves, count, totals);
      candidate = {
        set: { count, work, distanceBased, withRecovery: showRecovery },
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
export function generateWorkoutCode(
  type: string | null | undefined,
  steps: ReadonlyArray<WorkoutStep> | null | undefined,
  name?: string | null,
): string {
  const list = steps ?? [];
  const prefix = workoutTypePrefix(resolveCodeType(type, name, list));
  const totals: Totals = { seconds: 0, meters: 0, timeLeaves: 0, distanceLeaves: 0 };
  addTotals(list, 1, totals);

  const main = findMainSet(list);
  if (main) {
    const parts = [prefix, `${main.set.count}×${main.set.work}`];
    if (main.set.distanceBased && !main.set.withRecovery && totals.meters >= 1000) parts.push(formatCodeDistance(totals.meters));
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
