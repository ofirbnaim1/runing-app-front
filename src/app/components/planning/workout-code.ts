// Workout types and the short "code" shown as a chip wherever a coach picks or reads a workout.
// Pure, no React: the builder suggests a code live from the steps and the coach may override it.
//
//   Format: TYPE·main block·total, no spaces around the dots.
//   INTV·5×(1.5K+90s)·~8.9KM   intervals: 5 reps of 1.5 km with a 90 s recovery; ~ marks an estimated total
//   THRS·3×(10m+2m)·~11.5KM    threshold: 3 reps of 10 min, 2 min recovery
//   HILL·8×(60s+90s)·~3.3KM    hills
//   LONG·18K                   long run (the total is left out when it repeats the block)
//   EASY·45m                   easy, time based without a pace (no distance to total)
//
// Notation: K = km, a bare number = meters, m = minutes, s = seconds, N×(...) repeats, + recovery,
// a W suffix marks a walk and S a standing rest. A total is exact (no ~) only when every step is distance based.
// The total matches the builder's Summary card: distance steps plus timed steps that have a fixed pace; a timed
// step without a pace (VDOT, effort, none) adds no distance, so a fully timed workout without paces has no total.
//
// The prefix always follows the workout type. A workout with no specific type takes its type from its name
// (English or Hebrew), then from its structure (a repeat block means intervals).
//
// The type prefixes are fixed identifiers (never translated), like the type values themselves.

import type { WorkoutStep } from '../../api/planning-contracts.ts';
import { calculateSmartWorkoutTotals } from './workout-step-utils.ts';

/** The types offered for new workouts, in the order of the pickers and chips. */
export const WORKOUT_TYPE_VALUES = [
  'runwalk',
  'easy',
  'recovery',
  'long',
  'marathon_pace',
  'half_marathon',
  'tempo',
  'threshold',
  'intervals',
  'fartlek',
  'progression',
  'hills',
  'strides',
  'test',
  'race',
] as const;

/** Kept only to read old data: never offered for a new workout. */
export const LEGACY_WORKOUT_TYPE = 'other' as const;

export type OfferedWorkoutType = (typeof WORKOUT_TYPE_VALUES)[number];
export type WorkoutTypeValue = OfferedWorkoutType | typeof LEGACY_WORKOUT_TYPE;

export const DEFAULT_WORKOUT_TYPE_PREFIX: Readonly<Record<WorkoutTypeValue, string>> = {
  runwalk: 'RNWK',
  easy: 'EASY',
  recovery: 'RCVR',
  long: 'LONG',
  marathon_pace: 'MPCE',
  half_marathon: 'HALF',
  tempo: 'TMPO',
  threshold: 'THRS',
  intervals: 'INTV',
  fartlek: 'FRTK',
  progression: 'PROG',
  hills: 'HILL',
  strides: 'STRD',
  test: 'TEST',
  race: 'RACE',
  other: '',
};

/** The 3-letter prefixes older codes were saved with, so a workout keeps its type. */
export const LEGACY_TYPE_PREFIXES: Readonly<Record<string, OfferedWorkoutType>> = {
  EAS: 'easy',
  REC: 'recovery',
  THR: 'threshold',
  INT: 'intervals',
  FRT: 'fartlek',
  PRG: 'progression',
  LNG: 'long',
  TMP: 'tempo',
  HIL: 'hills',
  STR: 'strides',
  TST: 'test',
  RAC: 'race',
};

// Name keywords per type, most specific first.
const NAME_KEYWORDS: ReadonlyArray<readonly [OfferedWorkoutType, RegExp]> = [
  ['runwalk', /\brun[\s/-]*walk\b|ריצה[\s-]*הליכה/i],
  ['half_marathon', /\bhalf[\s-]*marathon pace\b|\bhmp\b|קצב חצי/i],
  ['marathon_pace', /\bmarathon pace\b|\bmp\b|קצב מרתון/i],
  ['strides', /\bstrides?\b|\bdrills?\b|סטרייד|שיפורים|תרגילי ריצה/i],
  ['fartlek', /\bfartlek\b|פרטלק|פארטלק/i],
  ['hills', /\bhills?\b|\buphill\b|עליות|עלייה|גבעות/i],
  ['progression', /\bprogress|\bnegative split|פרוגרסי|פרוגרשי|מתגברת/i],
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
export function inferWorkoutTypeFromName(name: string | null | undefined): OfferedWorkoutType | null {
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
  if (isWorkoutType(type) && type !== LEGACY_WORKOUT_TYPE) return type;
  const fromName = inferWorkoutTypeFromName(name);
  if (fromName) return fromName;
  if ((steps ?? []).some((step) => step.stepType === 'repeat')) return 'intervals';
  return LEGACY_WORKOUT_TYPE;
}

export function isWorkoutType(value: string | null | undefined): value is WorkoutTypeValue {
  return typeof value === 'string' && (value === LEGACY_WORKOUT_TYPE || (WORKOUT_TYPE_VALUES as readonly string[]).includes(value));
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
  const key: WorkoutTypeValue = isWorkoutType(type) ? type : LEGACY_WORKOUT_TYPE;
  return prefixOverrides[key]?.trim() || DEFAULT_WORKOUT_TYPE_PREFIX[key];
}

const SEPARATOR = '·';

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

function isWarmupOrCooldown(step: WorkoutStep): boolean {
  return ['warmup', 'cooldown'].includes((step.stepType || '').toLowerCase());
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

/** Seconds as `10m`, `60s` or `1m30s`. */
export function formatCodeDuration(totalSeconds: number): string {
  const seconds = Math.round(totalSeconds);
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  if (rest === 0) return `${minutes}m`;
  if (minutes < 10) return `${minutes}m${rest}s`;
  return `${Math.round(seconds / 60)}m`;
}

/** Meters as `800` (under 1 km) or `1K`, `1.6K`, `12K`. */
export function formatCodeDistance(totalMeters: number): string {
  if (totalMeters < 1000) return String(Math.round(totalMeters));
  const km = Math.round((totalMeters / 1000) * 10) / 10;
  return `${Number.isInteger(km) ? km : km.toFixed(1)}K`;
}

/** A session total in kilometers with one decimal: `12.5KM`, `~12.5KM` when estimated. */
export function formatCodeTotal(totalMeters: number, estimated: boolean): string {
  return `${estimated ? '~' : ''}${(Math.round(totalMeters / 100) / 10).toFixed(1)}KM`;
}

/** `W` marks a walking step and `S` a standing rest, appended to the step's size. */
function stepSuffix(step: WorkoutStep): string {
  if ((step.stepType || '').toLowerCase() === 'rest') return 'S';
  return (step.plannedNotes || '').trim().toLowerCase() === 'walk' ? 'W' : '';
}

function formatWork(step: WorkoutStep): string {
  const meters = stepMeters(step);
  if (meters > 0) return `${formatCodeDistance(meters)}${stepSuffix(step)}`;
  // Reps keep the unit the coach typed: 60 seconds stays 60s, 10 minutes stays 10m.
  const value = Number(step.durationValue);
  let text: string;
  if (step.durationUnit === 'seconds' && Number.isInteger(value)) text = `${value}s`;
  else if (step.durationUnit === 'minutes' && Number.isInteger(value)) text = `${value}m`;
  else {
    const seconds = stepSeconds(step);
    // 1.5 minutes reads 90s, the way a coach says it.
    text = seconds > 0 && seconds < 120 && Number.isInteger(Math.round(seconds)) ? `${Math.round(seconds)}s` : formatCodeDuration(seconds);
  }
  return `${text}${stepSuffix(step)}`;
}

type MainSet = { count: number; work: string };

// The main set is the repeat block with the most work in it; a repeat of a repeat multiplies the counts.
// Its label lists every measured step of one repetition, recovery included: 5×(1.5K+90s).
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
      const parts = measured.map(formatWork);
      const work = parts.length === 1 ? parts[0] : `(${parts.join('+')})`;
      const totals: Totals = { seconds: 0, meters: 0, timeLeaves: 0, distanceLeaves: 0 };
      addTotals(workLeaves, count, totals);
      candidate = { set: { count, work }, weight: totals.seconds + totals.meters / 3 };
    }
    if (candidate && (!best || candidate.weight > best.weight)) best = candidate;
  }
  return best;
}

// Without a repeat block the main block is the running between the warm-up and the cool-down (all of it when
// there is nothing else), shown as its total distance, or its total time when most of it is timed.
function mainBlockOfPlainRun(steps: ReadonlyArray<WorkoutStep>): { text: string; meters: number; exactDistance: boolean } | null {
  const leaves = steps.filter((step) => !isRepeat(step) && (stepSeconds(step) > 0 || stepMeters(step) > 0));
  const core = leaves.filter((step) => !isWarmupOrCooldown(step) && !isRecovery(step));
  const used = core.length > 0 ? core : leaves;
  if (used.length === 0) return null;
  const totals: Totals = { seconds: 0, meters: 0, timeLeaves: 0, distanceLeaves: 0 };
  addTotals(used, 1, totals);
  const useDistance = totals.meters > 0 && (totals.seconds === 0 || totals.distanceLeaves >= totals.timeLeaves);
  if (useDistance) return { text: formatCodeDistance(totals.meters), meters: totals.meters, exactDistance: totals.seconds === 0 };
  return { text: formatCodeDuration(totals.seconds), meters: 0, exactDistance: false };
}

/**
 * Suggested code for a workout: `TYPE·main block·total`. The main block is the main repeat set (5×(1.5K+90s)),
 * else the running between warm-up and cool-down. The total is the session in KM as the Summary card counts it,
 * with a leading `~` when any step is timed (its distance is estimated or left out). A total that only repeats a plain distance block is left out.
 * An empty or unmeasurable workout gives the bare prefix.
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
  const estimated = totals.seconds > 0;
  // The same total as the builder's Summary card: distances, plus timed steps that carry a pace.
  const totalMeters = calculateSmartWorkoutTotals([...list]).totalMeters;

  const main = findMainSet(list);
  let block: string | null = null;
  let repeatsTotal = false;
  if (main) {
    block = `${main.set.count}×${main.set.work}`;
  } else {
    const plain = mainBlockOfPlainRun(list);
    if (plain) {
      block = plain.text;
      // A plain distance block that is the whole session already says the total.
      repeatsTotal = plain.exactDistance && !estimated && Math.round(plain.meters) === Math.round(totals.meters);
    }
  }
  const parts = [prefix, block].filter((part): part is string => Boolean(part));
  if (block && !repeatsTotal && totalMeters >= 100) parts.push(formatCodeTotal(totalMeters, estimated));
  return parts.join(SEPARATOR);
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

/**
 * The code to show for a saved workout: when the stored code is the generated one (same type and main block),
 * it is regenerated so its total always matches the steps; a code the coach wrote by hand is kept as is.
 */
export function liveWorkoutCode(workout: {
  code?: string | null;
  workoutType?: string | null;
  steps?: ReadonlyArray<WorkoutStep> | null;
  name?: string | null;
}): string {
  const stored = (workout.code ?? '').trim();
  if (!workout.steps || workout.steps.length === 0) return stored;
  const generated = generateWorkoutCode(workout.workoutType, workout.steps, workout.name);
  if (!stored) return generated;
  const head = (code: string) => normalizeCodeText(code).split(' ').filter((part) => part && !/^~?\d+(\.\d)?km$/.test(part)).join(' ');
  return head(stored) === head(generated) ? generated : stored;
}
