// Workout types and the short "code" shown as a chip wherever a coach picks or reads a workout.
// Pure, no React: the builder suggests a code live from the steps and the coach may override it.
//
//   Format: TYPE·main block@anchor·total, no spaces around the dots.
//   INTV·5×(1.5K+90s)@10K          intervals: 5 reps of 1.5 km at 10K pace, 90 s recovery (timed step: no total)
//   TMPO·3×(10m+2m)@T              tempo (threshold included): 3 reps of 10 min at threshold, 2 min recovery
//   FRTK·10×(1m/1m)                fartlek: / is a running float, not a rest
//   HILL·8×(60s+↓)                 hills: ↓ is the jog back down
//   LONG·18K›6K@M·24.0KM           › chains segments: 18 km easy, then 6 km at marathon pace
//   PROG·12K[5]@T+15s→T-5s         a progression of 4+ paces: its whole distance, how many paces, first pace to last
//   PROG·14K[2]:9K@E›5K@M          a progression of 2–3 paces: its whole distance, how many paces, then each one
//   EASY·8K+6 strides              easy, long and recovery runs finish with their strides
//   LONG·18K                       long run (the total is left out when it repeats the block)
//
// Notation: K = km, a bare number = meters, m = minutes, s = seconds, N×(...) repeats, + recovery,
// a W suffix marks a walk and S a standing rest. Only an all-distance workout carries a total, and it is exact.
// The anchor is the pace the work steps share (VDOT target or its words): 1500, 3K, 5K, 10K, 15K, HM, M, T, E.
// A timed step runs a different distance for each athlete, so a workout with one has no total in its code
// (decided 2026-11-11): the Library shows the club's km range under the name, and the server ends each athlete's
// assigned name with their own estimate (·~14.0KM). An old saved code with ·~X.XKM loses it on the next edit.
//
// The prefix always follows the workout type. A workout with no specific type takes its type from its name
// (English or Hebrew), then from its structure (a repeat block means intervals).
//
// The type prefixes are fixed identifiers (never translated), like the type values themselves.

import type { WorkoutStep } from '../../api/planning-contracts.ts';
import { floatFeelOf, STRIDE_MAX_REST_METERS, STRIDE_MAX_REST_SECONDS } from './structure-motif.ts';

/** The types offered for new workouts, in the order of the pickers and chips. */
export const WORKOUT_TYPE_VALUES = [
  'runwalk',
  'easy',
  'recovery',
  'long',
  'tempo',
  'intervals',
  'repetitions',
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

/**
 * Types merged into another one: still stored on old workouts, read as their new type. Threshold is tempo@T;
 * marathon and half-marathon pace are tempo@M / tempo@HM (the race pace lives in the anchor, not the type).
 */
export const MERGED_WORKOUT_TYPES: Readonly<Record<string, OfferedWorkoutType>> = {
  threshold: 'tempo',
  marathon_pace: 'tempo',
  half_marathon: 'tempo',
};

/** A stored type as the app reads it: a merged type becomes its new one; '' for anything unknown. */
export function normalizeWorkoutType(value: string | null | undefined): WorkoutTypeValue | '' {
  const merged = MERGED_WORKOUT_TYPES[value ?? ''];
  if (merged) return merged;
  return isWorkoutType(value) ? value : '';
}

export const DEFAULT_WORKOUT_TYPE_PREFIX: Readonly<Record<WorkoutTypeValue, string>> = {
  runwalk: 'RNWK',
  easy: 'EASY',
  recovery: 'RCVR',
  long: 'LONG',
  tempo: 'TMPO',
  intervals: 'INTV',
  repetitions: 'REPS',
  fartlek: 'FRTK',
  progression: 'PROG',
  hills: 'HILL',
  strides: 'STRD',
  test: 'TEST',
  race: 'RACE',
  other: '',
};

/** The prefixes older codes were saved with (3 letters, THRS/MPCE/HALF before they joined tempo), so a workout keeps its type. */
export const LEGACY_TYPE_PREFIXES: Readonly<Record<string, OfferedWorkoutType>> = {
  EAS: 'easy',
  REC: 'recovery',
  THR: 'tempo',
  THRS: 'tempo',
  MPCE: 'tempo',
  HALF: 'tempo',
  INT: 'intervals',
  REP: 'repetitions',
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
  // Marathon and half-marathon pace work is tempo at that anchor.
  ['tempo', /\bhalf[\s-]*marathon pace\b|\bhmp\b|קצב חצי|\bmarathon pace\b|\bmp\b|קצב מרתון/i],
  ['strides', /\bstrides?\b|\bdrills?\b|סטרייד|שיפורים|תרגילי ריצה/i],
  ['fartlek', /\bfartlek\b|פרטלק|פארטלק/i],
  ['hills', /\bhills?\b|\buphill\b|עליות|עלייה|גבעות/i],
  ['progression', /\bprogress|\bnegative split|פרוגרסי|פרוגרשי|מתגברת/i],
  // Threshold runs are tempo runs (the two types were merged).
  ['tempo', /\bthreshold\b|\bcruise\b|קצב סף|(^|\s)סף(\s|$)|\btempo\b|טמפו/i],
  ['recovery', /\brecovery\b|\bshakeout\b|התאוששות|שחרור/i],
  ['long', /\blong\b|\blsd\b|ריצה ארוכה|(^|\s)ארוכה(\s|$)/i],
  ['race', /\brace\b|\bmarathon\b|תחרות|מירוץ|מרתון/i],
  ['test', /\btest\b|\btime trial\b|\bvo2\b|מבחן|בוחן/i],
  ['repetitions', /\brepetitions?\b|\breps\b|\br[\s-]pace\b|רפטישן|חזרות קצרות/i],
  ['intervals', /\binterval|\brepeats?\b|אינטרוול|מקטעים|חזרות|\d\s*[x×*]\s*\d/i],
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
  const normalized = normalizeWorkoutType(type);
  if (normalized && normalized !== LEGACY_WORKOUT_TYPE) return normalized;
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
  const key: WorkoutTypeValue = normalizeWorkoutType(type) || LEGACY_WORKOUT_TYPE;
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

/**
 * A session total in kilometers with one decimal: `12.5KM`, `~12.5KM` when estimated, and `20.0KM+` when a step ends
 * with the lap button, since the athlete runs more than the total says (owner, 2026-12-13).
 */
export function formatCodeTotal(totalMeters: number, estimated: boolean, open = false): string {
  return `${estimated ? '~' : ''}${(Math.round(totalMeters / 100) / 10).toFixed(1)}KM${open ? '+' : ''}`;
}

/** Whether any step has no time or distance of its own: it ends with the lap button (open warm-up, cool-down, jog-down). */
export function hasOpenStep(steps: ReadonlyArray<WorkoutStep> | null | undefined): boolean {
  return (steps ?? []).some((step) => (isRepeat(step) ? hasOpenStep(step.children ?? []) : stepSeconds(step) <= 0 && stepMeters(step) <= 0));
}

/** `W` marks a walking step and `S` a standing rest, appended to the step's size. */
function stepSuffix(step: WorkoutStep): string {
  if ((step.stepType || '').toLowerCase() === 'rest') return 'S';
  return isWalk(step) ? 'W' : '';
}

function isWalk(step: WorkoutStep): boolean {
  return (step.plannedNotes || '').trim().toLowerCase() === 'walk';
}

/** The race paces a code names after `@`, from the slowest to the fastest. */
export const PACE_ANCHORS = ['E', 'M', 'HM', '15K', 'T', '10K', '5K', 'I', '3K', 'R', '1500'] as const;
export type PaceAnchor = (typeof PACE_ANCHORS)[number];

/** Daniels' table: interval and repetition pace are written I and R, like the book. */
const VDOT_ANCHORS: Readonly<Record<string, PaceAnchor>> = {
  vdot_easy: 'E',
  vdot_marathon: 'M',
  vdot_half: 'HM',
  vdot_15k: '15K',
  vdot_threshold: 'T',
  vdot_10k: '10K',
  vdot_5k: '5K',
  vdot_interval: 'I',
  vdot_repetition: 'R',
};

/** The anchors at interval pace or faster (I and R and the race paces around them). */
export const FAST_PACE_ANCHORS: ReadonlySet<PaceAnchor> = new Set<PaceAnchor>(['5K', 'I', '3K', 'R', '1500']);
/** Repetition pace: R, or the race paces it stands for (1500 / 3K). */
export const REPETITION_PACE_ANCHORS: ReadonlySet<PaceAnchor> = new Set<PaceAnchor>(['R', '3K', '1500']);

// Pace words in a step's target text, most specific first ("half marathon" before "marathon").
const ANCHOR_WORDS: ReadonlyArray<readonly [PaceAnchor, RegExp]> = [
  ['1500', /\b1500\b|\bmile pace\b/i],
  ['3K', /\b3k\b|\b3000\b/i],
  ['15K', /\b15k\b/i],
  ['10K', /\b10k\b/i],
  ['5K', /\b5k\b/i],
  ['HM', /\bhm\b|\bhmp\b|\bhalf\b|חצי/i],
  ['M', /\bmp\b|\bmarathon\b|מרתון/i],
  ['T', /\bthreshold\b|\blt\b|(^|\s)t(\s|$)|סף/i],
  ['E', /\beasy\b|(^|\s)e(\s|$)|(^|\s)קלה?(\s|$)/i],
];

/** The race pace a step's target names: its VDOT anchor (any offset set aside) or its pace words; null otherwise. */
export function paceAnchorOf(target: string | null | undefined): PaceAnchor | null {
  const text = (target ?? '').trim().toLowerCase();
  if (!text) return null;
  const vdot = text.match(/^vdot_[a-z0-9]+/);
  if (vdot) return VDOT_ANCHORS[vdot[0]] ?? null;
  for (const [anchor, pattern] of ANCHOR_WORDS) if (pattern.test(text)) return anchor;
  return null;
}

/** A VDOT target's adjustment as a code writes it after the anchor: -5s, +10s, 95%; empty for the anchor itself. */
export function paceOffsetOf(target: string | null | undefined): string {
  const match = (target ?? '').trim().toLowerCase().match(/^vdot_[a-z0-9]+(?:\s*([+-])\s*(\d{1,3})\s*s|\s*@\s*(\d{2,3})\s*%)$/);
  if (!match) return '';
  if (match[3]) return Number(match[3]) === 100 ? '' : `${Number(match[3])}%`;
  return Number(match[2]) ? `${match[1]}${Number(match[2])}s` : '';
}

// Efforts without a race pace still get an `@` in a code: by feel and all-out (a test).
const FEEL_WORDS = /תחושה|\bfeel\b/i;
const MAX_WORDS = /\bmax\b|all[- ]?out|מקסימלי|מרבי/i;
const MAX_EFFORT = 'max';
// An effort word the builder stores is written as is: 3m@fast. Easy is the E pace (older jogs store it too), a walk is W.
const EFFORT_WORDS = /^(medium|fast)$/i;

/** The pace a code writes after `@`: the anchor and its adjustment (T-5s, M95%), a typed pace, FEEL, MAX or an effort word; else null. */
export function paceLabelOf(target: string | null | undefined): string | null {
  const effort = (target ?? '').trim();
  if (EFFORT_WORDS.test(effort)) return effort.toLowerCase();
  const anchor = paceAnchorOf(target);
  if (anchor) return `${anchor}${paceOffsetOf(target)}`;
  // A pace the coach typed (3:50) is written as is.
  const typed = (target ?? '').trim().match(/^\d{1,2}:\d{2}$/);
  if (typed) return typed[0];
  if (FEEL_WORDS.test(target ?? '')) return 'FEEL';
  if (MAX_WORDS.test(target ?? '')) return 'MAX';
  return null;
}

/** A test's running without a pace is run all-out: `TEST·5K@MAX`. */
function withMaxEffort(step: WorkoutStep): WorkoutStep {
  if (isRepeat(step)) return { ...step, children: (step.children ?? []).map(withMaxEffort) };
  if (isWarmupOrCooldown(step) || isRecovery(step) || (step.plannedNotes ?? '').trim()) return step;
  return { ...step, plannedNotes: MAX_EFFORT };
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

/** How a repetition's running recovery is written: fartlek floats with `/`, hills jog down with `↓`, the rest `+`. */
type RecoveryStyle = 'plus' | 'float' | 'downhill';

function recoveryStyleOf(type: WorkoutTypeValue): RecoveryStyle {
  if (type === 'fartlek') return 'float';
  if (type === 'hills') return 'downhill';
  return 'plus';
}

/**
 * A hill's jog back down with no time or distance (open, ended with the lap button). It stays in the code as a bare ↓,
 * so the repetition keeps its brackets: 9×(45s@fast+↓)+5m, not 9×45s@fast+5m (2026-12-05).
 */
function isOpenJogDown(step: WorkoutStep, style: RecoveryStyle): boolean {
  return style === 'downhill' && isRecovery(step) && !isWalk(step) && (step.stepType || '').toLowerCase() !== 'rest'
    && stepSeconds(step) <= 0 && stepMeters(step) <= 0;
}

/** The steps a repetition's code lists: every step with a time or distance, plus a hill's open jog-down. */
function codedSteps(children: ReadonlyArray<WorkoutStep>, style: RecoveryStyle): WorkoutStep[] {
  return children.filter((child) => !isRepeat(child) && (stepSeconds(child) > 0 || stepMeters(child) > 0 || isOpenJogDown(child, style)));
}

/** `paced`: write each step's pace; 'anchor' writes the anchor alone (T, not T-5s), as a chain of blocks does. */
function formatRepetition(measured: ReadonlyArray<WorkoutStep>, style: RecoveryStyle, paced: boolean | 'anchor' = false): string {
  const label = (notes: string | null | undefined) => (paced === 'anchor' ? paceAnchorOf(notes) ?? paceLabelOf(notes) : paceLabelOf(notes));
  let text = '';
  measured.forEach((step, index) => {
    // A walk or a standing rest is a real rest, written as usual in every style.
    const running = isRecovery(step) && !isWalk(step) && (step.stepType || '').toLowerCase() !== 'rest';
    const joiner = index === 0 ? '' : '+';
    if (isOpenJogDown(step, style)) text += `${joiner}↓`;
    else if (running && style === 'downhill') text += `${joiner}${formatWork(step)}↓`;
    else if (running && style === 'float' && index > 0) text += `/${formatWork(step)}${floatTag(step)}`;
    else if (running && floatTag(step)) text += `${joiner}${formatWork(step)}${floatTag(step)}`;
    else text += `${joiner}${formatWork(step)}${paced && label(step.plannedNotes) ? `@${label(step.plannedNotes)}` : ''}`;
  });
  return measured.length === 1 ? text : `(${text})`;
}

/** A recovery as it follows its work: `+90s`, `+2mW`, a fartlek float `/1m`, a hill jog-down `+90s↓` (2026-10-31: the time stays, the arrow says it is the way down). */
function recoveryText(step: WorkoutStep, style: RecoveryStyle): string {
  const running = !isWalk(step) && (step.stepType || '').toLowerCase() !== 'rest';
  if (running && style === 'downhill') return `+${formatWork(step)}↓`;
  if (running && style === 'float') return `/${formatWork(step)}${floatTag(step)}`;
  return `+${formatWork(step)}${running ? floatTag(step) : ''}`;
}

/** A recovery run at a feel above easy is a float, not a rest, so its code names the feel: 20×(1m@fast/1m@medium) (2026-11-02). */
function floatTag(step: WorkoutStep): string {
  const feel = floatFeelOf(step);
  return feel ? `@${feel.toLowerCase()}` : '';
}

// Types whose main part is never a sequence of sets (their main block reads as one run).
const NO_SEQUENCE_TYPES: ReadonlySet<WorkoutTypeValue> = new Set<WorkoutTypeValue>(['easy', 'long', 'recovery', 'runwalk', 'strides']);

/**
 * A main part made of several sets with recoveries between them, written in full so the name shows the structure:
 * a ladder at one pace and one recovery `(1-2-3-4-3-2-1m@10K/1m)` / `(400-800-1.2K-800-400@5K+90s)`, otherwise each
 * set with its own pace and recovery, chained with ›: `1K@T+45s›2K@T+105s›1K@T`, `3×(2K@T+90s)+3m›4×(400@5K+1m)`.
 * Null when the main part is one set or one run (the usual main block applies).
 */
function sequenceBlock(steps: ReadonlyArray<WorkoutStep>, style: RecoveryStyle): string | null {
  const core = steps.filter((step) => !isWarmupOrCooldown(step) && (isRepeat(step) || stepSeconds(step) > 0 || stepMeters(step) > 0));
  const units: SequenceUnit[] = [];
  for (const step of core) {
    if (isRecovery(step)) {
      const last = units[units.length - 1];
      // A hill's ↓ is the jog back down after each climb; the jog between two blocks of hills is on the flat: +5m (2026-11-21).
      if (last && !last.rest) last.rest = recoveryText(step, style === 'downhill' && !last.leaf ? 'plus' : style);
      continue;
    }
    if (isRepeat(step)) {
      const children = step.children ?? [];
      if (children.some(isRepeat)) return null;
      const measured = codedSteps(children, style);
      if (!measured.some((child) => !isRecovery(child))) continue;
      units.push({
        work: `${repeatCountOf(step)}×${formatRepetition(measured, style, true)}`, leaf: null, anchor: null, rest: '',
        reps: { count: repeatCountOf(step), body: formatRepetition(measured, style, 'anchor') },
      });
      continue;
    }
    const anchor = paceLabelOf(step.plannedNotes);
    units.push({ work: `${formatWork(step)}${anchor ? `@${anchor}` : ''}`, leaf: step, anchor, rest: '' });
  }
  if (units.length < 2) return null;
  const between = units.slice(0, -1).some((unit) => unit.rest);
  if (!between && units.filter((unit) => !unit.leaf).length < 2) return null;
  // The jog into the cool-down is not part of the block.
  units[units.length - 1].rest = '';

  const leaves = units.map((unit) => unit.leaf);
  const rests = units.slice(0, -1).map((unit) => unit.rest);
  // A hill ladder whose jog-downs differ (30-60-90s up, each followed by its own way down) keeps the bare ↓.
  const ladderRest = rests.every((rest) => rest === rests[0]) ? rests[0] : style === 'downhill' && rests.every((rest) => rest.endsWith('↓')) ? '+↓' : null;
  if (leaves.every(Boolean) && units.length >= 3 && units.every((unit) => unit.anchor && unit.anchor === units[0].anchor) && ladderRest !== null) {
    const list = leaves as WorkoutStep[];
    const lengths = (() => {
      if (list.every((step) => stepMeters(step) > 0)) return list.map((step) => formatCodeDistance(stepMeters(step))).join('-');
      const seconds = list.map(stepSeconds);
      if (seconds.some((value) => !(value > 0))) return null;
      if (seconds.every((value) => value % 60 === 0)) return `${seconds.map((value) => value / 60).join('-')}m`;
      if (seconds.every((value) => value < 300)) return `${seconds.join('-')}s`;
      return null;
    })();
    const same = new Set(list.map((step) => `${stepMeters(step)}|${stepSeconds(step)}`)).size === 1;
    if (lengths && !same && list.every((step) => !stepSuffix(step))) return `(${lengths}@${units[0].anchor}${ladderRest})`;
  }

  // Consecutive identical sets are counted: 1K@M+1m›1K@M+1m reads 2×(1K@M+1m). The last set joins its group like the
  // last repetition of a repeat, whose recovery a repeat also writes: 4×(15s@10K/15s), not 3×(15s@10K/15s)›15s@10K.
  const merged: Array<{ work: string; text: string; count: number; leaf: boolean }> = [];
  mergeAnchorBlocks(collapseDriftingRounds(units)).forEach((unit, index, list) => {
    const text = `${unit.work}${unit.rest}`;
    const last = merged[merged.length - 1];
    const closing = index === list.length - 1 && last?.work === unit.work;
    if (last && last.leaf && unit.leaf && (last.text === text || closing)) last.count += 1;
    else merged.push({ work: unit.work, text, count: 1, leaf: Boolean(unit.leaf) });
  });
  return chainSets(merged.map((part) => (part.count > 1 ? `${part.count}×(${part.text})` : part.text)));
}

type SequenceUnit = {
  work: string; leaf: WorkoutStep | null; anchor: string | null; rest: string;
  /** A repeat block: its count and one repetition with each pace as its anchor alone. */
  reps?: { count: number; body: string };
};

/**
 * A chain of two or more repeat blocks names each block by its anchor alone, and blocks in a row with the same
 * repetition and anchor are one: 2×(1.6K@T+400)›4×(1.6K@T-5s+400)›4×(1.6K@10K+5s+400) reads
 * 6×(1.6K@T+400)›4×(1.6K@10K+400) (owner, 2026-12-13: the full chain was too long for a card). The offsets stay in the
 * steps and in the description the watch gets. A rest written between two blocks keeps them apart.
 */
function mergeAnchorBlocks(units: ReadonlyArray<SequenceUnit>): SequenceUnit[] {
  if (units.filter((unit) => unit.reps).length < 2) return [...units];
  const out: SequenceUnit[] = [];
  for (const unit of units) {
    if (!unit.reps) {
      out.push(unit);
      continue;
    }
    const last = out[out.length - 1];
    if (last?.reps && !last.rest && last.reps.body === unit.reps.body) {
      const count = last.reps.count + unit.reps.count;
      out[out.length - 1] = { ...unit, work: `${count}×${unit.reps.body}`, reps: { count, body: unit.reps.body } };
    } else {
      out.push({ ...unit, work: `${unit.reps.count}×${unit.reps.body}` });
    }
  }
  return out;
}

/**
 * Rounds of the same sets whose pace offset drifts a little between rounds are one counted group, the offset kept
 * only where every round has it: 1K@T›1K@T+5s/5m, 1K@T›1K@T+5s/5m, 1K@T-2s›1K@T+4s/5m… reads 5×(1K@T›1K@T/5m)
 * (Hananel's FRTK, 2026-11-25: written in full, the name ran past 200 characters and the watch cut it).
 * The last round may end in a different recovery, written after the group: 5×(1K@T›600@T)/5m›4×(30s@10K/1m).
 */
function collapseDriftingRounds(units: ReadonlyArray<SequenceUnit>): SequenceUnit[] {
  const out: SequenceUnit[] = [];
  let index = 0;
  while (index < units.length) {
    if (!units[index].leaf) {
      out.push(units[index]);
      index += 1;
      continue;
    }
    let end = index;
    while (end < units.length && units[end].leaf) end += 1;
    const run = units.slice(index, end);
    out.push(...(driftGroup(run) ?? run));
    index = end;
  }
  return out;
}

function driftGroup(run: ReadonlyArray<SequenceUnit>): SequenceUnit[] | null {
  const base = (unit: SequenceUnit) => {
    const step = unit.leaf as WorkoutStep;
    const anchor = paceAnchorOf(step.plannedNotes);
    return `${formatWork(step)}@${anchor ?? unit.anchor ?? ''}`;
  };
  const n = run.length;
  for (let period = 1; period <= n / 2; period += 1) {
    if (n % period !== 0) continue;
    const rounds = n / period;
    const fits = run.every((unit, i) => {
      const head = run[i % period];
      if (base(unit) !== base(head)) return false;
      // The last round may end in another recovery. One set drifting with no recovery between is a progression, not rounds.
      if (i === n - 1) return true;
      if (unit.rest !== head.rest) return false;
      return period > 1 || Boolean(unit.rest);
    });
    if (!fits) continue;
    const positions = Array.from({ length: period }, (_, p) => run.filter((_, i) => i % period === p));
    // Only a real drift: identical rounds are already counted by the usual merge.
    if (positions.every((same) => same.every((unit) => unit.work === same[0].work))) return null;
    // Only an anchored pace drifts; a typed pace or a feel must match in every round.
    if (positions.some((same) => same.some((unit) => unit.work !== same[0].work) && !paceAnchorOf(same[0].leaf?.plannedNotes))) return null;
    const parts = positions.map((same, p) => {
      const step = same[0].leaf as WorkoutStep;
      const steady = same.every((unit) => unit.work === same[0].work);
      const work = steady ? same[0].work : `${formatWork(step)}@${paceAnchorOf(step.plannedNotes)}`;
      return `${work}${run[p].rest}`;
    });
    const trailing = run[n - 1].rest !== run[period - 1].rest ? run[n - 1].rest : '';
    return [{ work: `${rounds}×(${parts.join('›')})`, leaf: null, anchor: null, rest: trailing }];
  }
  return null;
}

/** Sets in a row; a repeating run of different sets is counted: 1K@fast›1K@medium eight times reads 8×(1K@fast›1K@medium). */
function chainSets(texts: ReadonlyArray<string>): string {
  for (let period = 2; period <= texts.length / 2; period += 1) {
    if (texts.length % period !== 0) continue;
    const head = texts.slice(0, period);
    if (texts.every((text, index) => text === head[index % period])) return `${texts.length / period}×(${head.join('›')})`;
  }
  return texts.join('›');
}

/**
 * One repetition that is itself a ladder or a chain of sets, with the rest between repetitions written after the
 * brackets, the way a rest between sets is: 2×(30-60-90-60-30s@5K+↓)+3m. Null when the repetition is one set.
 */
function repetitionOfSets(measured: ReadonlyArray<WorkoutStep>, style: RecoveryStyle): string | null {
  const inner = sequenceBlock(measured, style);
  if (!inner) return null;
  const last = measured[measured.length - 1];
  const setRest = measured.length >= 2 && isRecovery(last) && isRecovery(measured[measured.length - 2]) && !isOpenJogDown(last, style) ? `+${formatWork(last)}` : '';
  return `${inner.startsWith('(') && inner.endsWith(')') ? inner : `(${inner})`}${setRest}`;
}

/** The longest code a workout can store. */
const CODE_MAX_LENGTH = 80;

type MainSet = { count: number; work: string };

// The main set is the repeat block with the most work in it; a repeat of a repeat multiplies the counts.
// Its label lists every measured step of one repetition, recovery included: 5×(1.5K+90s).
function findMainSet(steps: ReadonlyArray<WorkoutStep>, style: RecoveryStyle, outerCount = 1): { set: MainSet; weight: number } | null {
  let best: { set: MainSet; weight: number } | null = null;
  for (const step of steps) {
    if (!isRepeat(step)) continue;
    const count = outerCount * repeatCountOf(step);
    const children = step.children ?? [];
    const nested = findMainSet(children, style, count);
    const measured = codedSteps(children, style);
    const workLeaves = measured.filter((child) => !isRecovery(child));
    let candidate: { set: MainSet; weight: number } | null = nested;
    if (!candidate && workLeaves.length > 0) {
      const totals: Totals = { seconds: 0, meters: 0, timeLeaves: 0, distanceLeaves: 0 };
      addTotals(workLeaves, count, totals);
      // Every pace sits inside the brackets, right after its distance or time: 10×(800@M+60sW), never 10×(800+60sW)@M.
      const work = repetitionOfSets(measured, style) ?? formatRepetition(measured, style, true);
      candidate = { set: { count, work }, weight: totals.seconds + totals.meters / 3 };
    }
    if (candidate && (!best || candidate.weight > best.weight)) best = candidate;
  }
  return best;
}

// Strides: short fast repetitions (up to 150 m or 30 s each) that finish an easy, long or recovery run.
const STRIDES_FINISH_TYPES: ReadonlySet<WorkoutTypeValue> = new Set<WorkoutTypeValue>(['easy', 'long', 'recovery']);
const STRIDE_MAX_METERS = 150;
const STRIDE_MAX_SECONDS = 30;

function stridesCount(step: WorkoutStep, legacy = false): number {
  if (!isRepeat(step)) return 0;
  const children = step.children ?? [];
  const work = children.filter((child) => !isRecovery(child));
  if (children.some(isRepeat) || work.length === 0) return 0;
  // Strides come back on a short return: a set with a rest over 2 minutes (hill sprints, 30″ with 3′ down) is a main set.
  const longRest = children.some((child) => isRecovery(child) && (stepSeconds(child) > STRIDE_MAX_REST_SECONDS || stepMeters(child) > STRIDE_MAX_REST_METERS));
  if (longRest && !legacy) return 0;
  const short = work.every((child) => {
    const meters = stepMeters(child);
    const seconds = stepSeconds(child);
    return meters > 0 ? meters <= STRIDE_MAX_METERS : seconds > 0 && seconds <= STRIDE_MAX_SECONDS;
  });
  return short ? repeatCountOf(step) * work.length : 0;
}

type BlockSize = { text: string; meters: number; exactDistance: boolean };

function sizeOf(steps: ReadonlyArray<WorkoutStep>): BlockSize | null {
  const totals: Totals = { seconds: 0, meters: 0, timeLeaves: 0, distanceLeaves: 0 };
  addTotals(steps, 1, totals);
  if (totals.meters <= 0 && totals.seconds <= 0) return null;
  const useDistance = totals.meters > 0 && (totals.seconds === 0 || totals.distanceLeaves >= totals.timeLeaves);
  if (useDistance) return { text: formatCodeDistance(totals.meters), meters: totals.meters, exactDistance: totals.seconds === 0 };
  return { text: formatCodeDuration(totals.seconds), meters: 0, exactDistance: false };
}

// A progression of this many paces or more reads as a range; a shorter one writes its count, then every step
// (12K[3]:4K@E›4K@M›4K@T), so two splits of the same distance never share a name (owner 2026-11-02).
const RANGE_MIN_SEGMENTS = 4;

const TYPED_PACE = /^\d{1,2}:\d{2}$/;

/**
 * Step sizes in a row, with repeats counted: 2K›2K›2K›1.5K›500›1.5K›500 reads 3×2K›2×(1.5K›500). At each point the
 * longest repeated run of one, two or three sizes wins; a size that does not repeat is written as is.
 */
export function countedShape(sizes: ReadonlyArray<string>): string {
  const out: string[] = [];
  let index = 0;
  while (index < sizes.length) {
    let best = { period: 1, rounds: 1 };
    for (let period = 1; period <= 3; period += 1) {
      const head = sizes.slice(index, index + period);
      if (head.length < period) break;
      let rounds = 1;
      while (head.every((size, i) => sizes[index + rounds * period + i] === size)) rounds += 1;
      if (rounds > 1 && period * rounds > best.period * best.rounds) best = { period, rounds };
    }
    const head = sizes.slice(index, index + best.period);
    if (best.rounds === 1) out.push(head[0]);
    else out.push(`${best.rounds}×${best.period === 1 ? head[0] : `(${head.join('›')})`}`);
    index += best.period * best.rounds;
  }
  return out.join('›');
}

/**
 * A main part of typed paces (3:50, 3:48…) that change along the way reads as its shape and its pace range, not
 * every pace: FRTK·5×2K›8×(1.5K›500)@3:50→3:18 (owner 2026-12-11, option ב: written in full the owner's 35 km
 * fartlek was 196 characters, four lines on the Today card). Every pace stays in the step list and on the watch.
 * Null when a pace is not typed, the chain is short, repeats itself already (4×(1K@3:30›1K@4:30)) or ends where it began.
 */
function typedPaceRange(
  used: ReadonlyArray<WorkoutStep>,
  segments: ReadonlyArray<{ anchor: string | null; steps: WorkoutStep[] }>,
  chained: string,
): string | null {
  if (segments.length < RANGE_MIN_SEGMENTS || !segments.every((segment) => segment.anchor && TYPED_PACE.test(segment.anchor))) return null;
  if (chained.includes('×(')) return null;
  const first = segments[0].anchor as string;
  const last = segments[segments.length - 1].anchor as string;
  if (first === last) return null;
  const sizes = used.map((step) => sizeOf([step])?.text ?? '');
  if (sizes.some((size) => !size)) return null;
  return `${countedShape(sizes)}@${first}→${last}`;
}

// Without a repeat block the main block is the running between the warm-up and the cool-down (all of it when
// there is nothing else), shown as its total distance, or its total time when most of it is timed. Segments at
// different paces are chained with ›: easy stays bare (18K›6K@M); a progression reads first pace→last (11K@E→10K).
function mainBlockOfPlainRun(steps: ReadonlyArray<WorkoutStep>, type: WorkoutTypeValue): (BlockSize & { chained: boolean }) | null {
  const leaves = steps.filter((step) => !isRepeat(step) && (stepSeconds(step) > 0 || stepMeters(step) > 0));
  const core = leaves.filter((step) => !isWarmupOrCooldown(step) && !isRecovery(step));
  const used = core.length > 0 ? core : leaves;
  const whole = sizeOf(used);
  if (!whole) return null;

  const segments: { anchor: string | null; steps: WorkoutStep[] }[] = [];
  for (const step of used) {
    const anchor = paceLabelOf(step.plannedNotes);
    const last = segments[segments.length - 1];
    if (last && last.anchor === anchor) last.steps.push(step);
    else segments.push({ anchor, steps: [step] });
  }
  const paced = segments.filter((segment) => segment.anchor && segment.anchor !== 'E');
  // A progression and a test name every pace, E too (a MAF test is 8K@E); an easy run leaves E bare.
  const named = type === 'progression' || type === 'test';
  if (segments.length === 1 || paced.length === 0) {
    const anchor = segments.length === 1 ? segments[0].anchor : null;
    return { ...whole, text: anchor && (anchor !== 'E' || named) ? `${whole.text}@${anchor}` : whole.text, chained: false };
  }
  // A progression reads as its whole distance, how many paces and the pace it climbs through: 12K[5]@T+15s→T-5s.
  const sameUnit = used.every((step) => stepMeters(step) > 0) || used.every((step) => !(stepMeters(step) > 0) && stepSeconds(step) > 0);
  if (type === 'progression' && sameUnit && segments.length >= RANGE_MIN_SEGMENTS) {
    const first = segments[0].anchor ?? 'E';
    const last = segments[segments.length - 1].anchor ?? 'E';
    if (first !== last) return { ...whole, text: `${whole.text}[${segments.length}]@${first}→${last}`, chained: true };
  }
  const text = chainSets(segments
    .map((segment, index) => {
      const size = sizeOf(segment.steps)?.text ?? '';
      const anchor = segment.anchor ?? (named ? 'E' : null);
      if (!anchor || (anchor === 'E' && !named)) return size;
      return `${size}@${anchor}`;
    }));
  const typedRange = typedPaceRange(used, segments, text);
  if (typedRange) return { ...whole, text: typedRange, chained: true };
  // Every progression shows how many paces it has (owner 2026-11-02).
  if (type === 'progression') return { ...whole, text: `${whole.text}[${segments.length}]:${text}`, chained: true };
  return { ...whole, text, chained: true };
}

/**
 * Nominal seconds per km of each race pace, for a club-wide km figure that does not depend on one athlete:
 * the same table the Library names use. A timed step at an anchor counts its time at that pace.
 */
export const NOMINAL_PACE_SECONDS: Readonly<Record<PaceAnchor, number>> = {
  E: 330,
  M: 290,
  HM: 275,
  '15K': 265,
  T: 260,
  '10K': 250,
  '5K': 240,
  I: 240,
  '3K': 225,
  R: 225,
  '1500': 215,
};
const NOMINAL_WALK_SECONDS = 600;

function nominalPaceOf(step: WorkoutStep): number {
  const notes = (step.plannedNotes || '').trim();
  const fixed = notes.match(/^(\d{1,2}):([0-5]\d)(?:\s*\/km)?$/i);
  if (fixed) return Number(fixed[1]) * 60 + Number(fixed[2]);
  if (isWalk(step)) return NOMINAL_WALK_SECONDS;
  const anchor = paceAnchorOf(notes);
  if (anchor) return NOMINAL_PACE_SECONDS[anchor];
  // A vdot target with no race anchor of its own (interval, repetition) is mapped above; anything else runs easy.
  return NOMINAL_PACE_SECONDS.E;
}

/** The session's meters: distances as written, timed running at its nominal pace, a standing rest as nothing. */
export function nominalWorkoutMeters(steps: ReadonlyArray<WorkoutStep> | null | undefined, multiplier = 1): number {
  let meters = 0;
  for (const step of steps ?? []) {
    if (isRepeat(step)) {
      meters += nominalWorkoutMeters(step.children ?? [], multiplier * repeatCountOf(step));
      continue;
    }
    const distance = stepMeters(step);
    if (distance > 0) meters += distance * multiplier;
    else if ((step.stepType || '').toLowerCase() !== 'rest') {
      const seconds = stepSeconds(step);
      if (seconds > 0) meters += (seconds / nominalPaceOf(step)) * 1000 * multiplier;
    }
  }
  return meters;
}

/** The session's seconds: timed steps as written, distances at their nominal pace (the time beside the code's km). */
export function nominalWorkoutSeconds(steps: ReadonlyArray<WorkoutStep> | null | undefined, multiplier = 1): number {
  let seconds = 0;
  for (const step of steps ?? []) {
    if (isRepeat(step)) {
      seconds += nominalWorkoutSeconds(step.children ?? [], multiplier * repeatCountOf(step));
      continue;
    }
    const timed = stepSeconds(step);
    seconds += (timed > 0 ? timed : (stepMeters(step) / 1000) * nominalPaceOf(step)) * multiplier;
  }
  return seconds;
}

/** The km run at one race pace (T, M...): the steps whose target names that anchor, repeats counted. */
export function anchorWorkoutKm(steps: ReadonlyArray<WorkoutStep> | null | undefined, anchor: PaceAnchor, multiplier = 1): number {
  let meters = 0;
  for (const step of steps ?? []) {
    if (isRepeat(step)) {
      meters += anchorWorkoutKm(step.children ?? [], anchor, multiplier * repeatCountOf(step)) * 1000;
      continue;
    }
    if (paceAnchorOf(step.plannedNotes) !== anchor) continue;
    const distance = stepMeters(step);
    meters += (distance > 0 ? distance : (stepSeconds(step) / NOMINAL_PACE_SECONDS[anchor]) * 1000) * multiplier;
  }
  return meters / 1000;
}

/** The session in km (one decimal), the figure its code ends with. */
export function nominalWorkoutKm(steps: ReadonlyArray<WorkoutStep> | null | undefined): number {
  return Math.round(nominalWorkoutMeters(steps) / 100) / 10;
}

/**
 * Suggested code for a workout: `TYPE·main block@anchor·total`. The main block is the main repeat set (5×(1.5K+90s)),
 * else the running between warm-up and cool-down (chained with › when its pace changes). The anchor is the race pace
 * the work shares. The total is the session in KM, only when every step is distance based (a timed step makes it
 * differ per athlete). A total that only repeats a plain distance block is left out.
 * Easy, long and recovery runs end with `+N strides`. An empty or unmeasurable workout gives the bare prefix.
 */
export function generateWorkoutCode(
  type: string | null | undefined,
  steps: ReadonlyArray<WorkoutStep> | null | undefined,
  name?: string | null,
): string {
  return buildWorkoutCode(type, steps, name, false);
}

/** A workout's main work: a set, or a run that is not the warm-up, the cool-down or a rest. */
function isMainWork(step: WorkoutStep): boolean {
  return isRepeat(step) || (!isWarmupOrCooldown(step) && !isRecovery(step) && (stepSeconds(step) > 0 || stepMeters(step) > 0));
}

/** `legacy` writes the code as it was before 2026-11-28 (any short set after the warm-up left out), to spot codes saved that way. */
function buildWorkoutCode(
  type: string | null | undefined,
  steps: ReadonlyArray<WorkoutStep> | null | undefined,
  name: string | null | undefined,
  legacy: boolean,
): string {
  const list = steps ?? [];
  const codeType = resolveCodeType(type, name, list);
  const prefix = workoutTypePrefix(codeType);
  const totals: Totals = { seconds: 0, meters: 0, timeLeaves: 0, distanceLeaves: 0 };
  addTotals(list, 1, totals);
  const estimated = totals.seconds > 0;
  // One km figure everywhere (name, code, library card): distances, plus timed steps at their nominal pace.
  const totalMeters = nominalWorkoutMeters(list);

  // The strides that finish an easy run are not its main block.
  const strides = STRIDES_FINISH_TYPES.has(codeType) ? list.reduce((sum, step) => sum + stridesCount(step), 0) : 0;
  // Strides right after the warm-up belong to the warm-up, never the main block (a 20′ tempo stays "20m@T").
  // A short set with a rest over 2′ (hill sprints, 30″ with 3′ down) is the main set, not Strides: stridesCount says so.
  const warmupStrides = (step: WorkoutStep, index: number) => stridesCount(step, legacy) > 0 && list[index - 1]?.stepType === 'warmup';
  const withoutWarmupStrides = list.filter((step, index) => !(strides > 0 && stridesCount(step) > 0) && !warmupStrides(step, index));
  // A short set after the warm-up with no other work behind it is the workout itself (6×30s hills), not warm-up strides.
  const kept = legacy || strides > 0 || withoutWarmupStrides.some(isMainWork)
    ? withoutWarmupStrides
    : list.filter((step) => !(strides > 0 && stridesCount(step) > 0));
  const body = codeType === 'test' ? kept.map(withMaxEffort) : kept;

  const sequence = NO_SEQUENCE_TYPES.has(codeType) ? null : sequenceBlock(body, recoveryStyleOf(codeType));
  const main = sequence ? null : findMainSet(body, recoveryStyleOf(codeType));
  let block: string | null = null;
  let repeatsTotal = false;
  if (sequence) {
    block = sequence;
  } else if (main) {
    block = `${main.set.count}×${main.set.work}`;
  } else {
    const plain = mainBlockOfPlainRun(body, codeType);
    if (plain) {
      block = plain.text;
      // A plain distance block that is the whole session already says the total.
      repeatsTotal = !plain.chained && strides === 0 && plain.exactDistance && !estimated && Math.round(plain.meters) === Math.round(totals.meters);
    }
  }
  if (block && strides > 0) block += `+${strides} strides`;
  const parts = [prefix, block].filter((part): part is string => Boolean(part));
  // A timed step makes the total depend on each athlete's paces, so the name leaves it out (the km is shown per athlete).
  if (block && !repeatsTotal && !estimated && totalMeters >= 100) parts.push(formatCodeTotal(totalMeters, false, hasOpenStep(list)));
  // A long structure keeps its sets and recoveries; the total gives way first.
  if (parts.length > 2 && parts.join(SEPARATOR).length > CODE_MAX_LENGTH) parts.pop();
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
/**
 * A stored code in today's form, for codes saved before the progression range (2026-11-01):
 * PROG·8K@T+15s›1K@T+10s›1K@T+5s›1K@T›1K@T-5s·~18.6KM reads PROG·12K[5]@T+15s→T-5s·~18.6KM, like generateWorkoutCode.
 * A shorter chain gets its count: PROG·4K@M›4K@T reads PROG·8K[2]:4K@M›4K@T. Any other code comes back as it is.
 */
export function currentCodeForm(code: string | null | undefined): string {
  const value = (code ?? '').trim();
  const parts = value.split('·');
  if (parts.length < 2 || parts[0].trim().toUpperCase() !== 'PROG') return value;
  const segments = parts[1].trim().split('›').map((part) => /^(\d+(?:\.\d+)?)(K|m)@([A-Za-z0-9]+(?:[+-]\d+s|\d+%)?)$/.exec(part));
  if (segments.length < 2 || segments.some((match) => !match)) return value;
  const units = segments as RegExpExecArray[];
  if (units.some((match) => match[2] !== units[0][2])) return value;
  const total = Math.round(units.reduce((sum, match) => sum + Number(match[1]), 0) * 10) / 10;
  if (units.length < RANGE_MIN_SEGMENTS) {
    parts[1] = `${total}${units[0][2]}[${units.length}]:${parts[1].trim()}`;
    return parts.join('·');
  }
  // A chain whose sets all carry the same +Ns but the last is a sequence with its rests (1K@M+60s›1K@HM+60s›…), not a range.
  const offsets = units.map((match) => /[+-]\d+s$/.exec(match[3])?.[0] ?? '');
  if (offsets[0] && offsets.slice(0, -1).every((offset) => offset === offsets[0]) && !offsets[offsets.length - 1]) return value;
  const first = units[0][3];
  const last = units[units.length - 1][3];
  if (first === last) return value;
  parts[1] = `${total}${units[0][2]}[${units.length}]@${first}→${last}`;
  return parts.join('·');
}

export function liveWorkoutCode(workout: {
  code?: string | null;
  workoutType?: string | null;
  steps?: ReadonlyArray<WorkoutStep> | null;
  name?: string | null;
}): string {
  const stored = currentCodeForm(workout.code);
  if (!workout.steps || workout.steps.length === 0) return stored;
  const generated = generateWorkoutCode(workout.workoutType, workout.steps, workout.name);
  if (!stored) return generated;
  // Codes from before the anchor and the threshold/MP/HM → tempo merge still count as generated, so they move to the new form.
  const head = (code: string) =>
    normalizeCodeText(code)
      .replace(/^(thrs|mpce|half)\b/, 'tmpo')
      .replace(/@[a-z0-9:]+(?:[+-]\d+s|\d+%)?/g, '')
      // Hill codes from before 2026-11-21 wrote the jog between two blocks with ↓ too: +5m↓›6×(…) counts as +5m›6×(…).
      .replace(/↓(?=›)/g, '')
      // Hill codes from before the jog-down time (2026-10-31): 8×(60s+↓) counts as 8×(60s+90s↓).
      .replace(/\+[\d.]+[a-z]*↓/g, '+↓')
      // Progressions from before "@ before every pace": 6K E›3K T›2K@10K.
      .replace(/(\d[km]?) [a-z0-9]+(?=›)/g, '$1')
      .split(' ')
      .filter((part) => part && !/^~?\d+(\.\d)?km\+?$/.test(part))
      .join(' ');
  if (head(stored) === head(generated)) return generated;
  // A code saved before 2026-11-28 left out a short set right after the warm-up ("HILL·25m" for 6×30s hills).
  return head(stored) === head(buildWorkoutCode(workout.workoutType, workout.steps, workout.name, true)) ? generated : stored;
}
