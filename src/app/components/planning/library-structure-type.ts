import type { WorkoutStep, WorkoutTemplateUpsertRequest } from '../../api/planning-contracts.ts';
import { generateWorkoutCode, normalizeWorkoutType, type WorkoutTypeValue } from './workout-code.ts';

// The quality type a workout belongs to, read from its main block and never from its name (owner 2026-12-13: the
// Library kept mixing fartleks and intervals because a workout's type was whatever its name or catalog form said).
// Warm-up, cool-down and strides are not the main block. The rules, in order:
//   1. progression  one chain of running segments with no rest between, each faster than the one before, that is
//                   most of the work (PROG·12K[2]:8K@M›4K@HM)
//   2. tempo        the work is mostly segments of 3 km / 10 min or more, with or without rest (TMPO·3×(3K@T+2m))
//   3. fartlek      a float: a recovery run at a medium pace or faster (M, HM, medium), or pace changes with no
//                   rest at all (FRTK·8×(1K@T/1K@M), FRTK·5×(2m@T+1m@M+1m@T+1m@M))
//   4. repetitions  short reps at repetition pace (R / 3K / 1500) with rest
//   5. intervals    short reps with rest: a jog, an easy run, a walk or standing (INTV·8×(3m@T+1m))
// Only the five quality types move between themselves. Named sessions (MICHIGAN, MONA) and every other type keep
// their type, except a strides workout whose reps run 200 m or more: those are repetitions (owner 2026-12-13).
// Pure, no React.

export const STRUCTURE_TYPES: ReadonlySet<WorkoutTypeValue> = new Set<WorkoutTypeValue>(['intervals', 'repetitions', 'fartlek', 'tempo', 'progression']);

const LONG_METERS = 3000;
const LONG_SECONDS = 600;
const PROGRESSION_MIN_SECONDS = 600;

type Leaf = { step: WorkoutStep; times: number };
type Edge = { edge: true; count: number };

const noteOf = (step: WorkoutStep) => (step.plannedNotes ?? '').trim().toLowerCase();

function meters(step: WorkoutStep): number {
  if (step.durationKind !== 'distance') return 0;
  const value = Number(step.durationValue) || 0;
  return step.durationUnit === 'km' ? value * 1000 : step.durationUnit === 'meters' ? value : 0;
}

function seconds(step: WorkoutStep): number {
  if (step.durationKind !== 'time') return 0;
  const value = Number(step.durationValue) || 0;
  return step.durationUnit === 'minutes' ? value * 60 : step.durationUnit === 'seconds' ? value : 0;
}

/** Rough seconds, only to compare parts of one workout. */
const volume = (step: WorkoutStep) => seconds(step) || meters(step) * 0.24;
const isLong = (step: WorkoutStep) => meters(step) >= LONG_METERS || seconds(step) >= LONG_SECONDS;

function isEasyNote(note: string): boolean {
  return note === '' || note === 'easy' || note === 'walk' || note === 'rest' || note.startsWith('vdot_easy') || note.startsWith('hr ');
}

const isRepetitionNote = (note: string) => note.startsWith('vdot_repetition');

// Pace order, slow to fast. An offset in seconds per km makes the pace slower (+) or faster (−).
const SPEED: Readonly<Record<string, number>> = {
  easy: 0, vdot_easy: 0, medium: 1, med: 1, vdot_marathon: 1, vdot_half: 2, vdot_half_marathon: 2, vdot_threshold: 3,
  vdot_10k: 4, fast: 4, vdot_interval: 5, vdot_5k: 5, vdot_repetition: 6, vdot_rep: 6,
};

function speedOf(note: string): number | null {
  const offset = /^(vdot_[a-z0-9]+)([+-]\d+)s$/.exec(note);
  if (offset) return (SPEED[offset[1]] ?? 3) - Number(offset[2]) / 100;
  if (note in SPEED) return SPEED[note];
  const clock = /^(\d{1,2}):(\d\d)$/.exec(note);
  if (clock) return 10 - (Number(clock[1]) * 60 + Number(clock[2])) / 60;
  return null;
}

/** A set of strides: runs up to 100 m (or 20 s) with a short rest. Never the main block. */
function isStrides(step: WorkoutStep): boolean {
  if (step.stepType !== 'repeat') return false;
  const children = step.children ?? [];
  const runs = children.filter((child) => child.stepType === 'run');
  const rests = children.filter((child) => child.stepType !== 'run');
  return runs.length > 0
    && runs.every((run) => (meters(run) > 0 && meters(run) <= 100) || (seconds(run) > 0 && seconds(run) <= 20))
    && rests.every((rest) => meters(rest) <= 400 && seconds(rest) <= 120);
}

function flatten(steps: ReadonlyArray<WorkoutStep>, times: number, out: Array<Leaf | Edge>): Array<Leaf | Edge> {
  for (const step of steps) {
    if (step.stepType === 'repeat') {
      const count = Math.max(1, Number(step.repeatCount) || 1);
      out.push({ edge: true, count });
      flatten(step.children ?? [], times * count, out);
      out.push({ edge: true, count });
    } else {
      out.push({ step, times });
    }
  }
  return out;
}

/** Runs of running steps with nothing between them; a block that repeats breaks the chain, one that runs once does not. */
function chains(sequence: ReadonlyArray<Leaf | Edge>): Leaf[][] {
  const out: Leaf[][] = [];
  let current: Leaf[] = [];
  for (const item of sequence) {
    if ('edge' in item) {
      if (item.count === 1) continue;
    } else if (item.step.stepType === 'run') {
      current.push(item);
      continue;
    }
    if (current.length) out.push(current);
    current = [];
  }
  if (current.length) out.push(current);
  return out;
}

/** A code whose main block is a word (INTV·MICHIGAN, FRTK·MONA) names a known session. */
function isNamedCode(code: string | null | undefined): boolean {
  const main = (code ?? '').split('·')[1] ?? '';
  return /[A-Z]{4,}/.test(main.replace(/strides/gi, '').replace(/@[A-Z0-9]+/g, ''));
}

const REPETITION_METERS = 200;

/** A repeated run of 200 m or more outside the warm-up and cool-down: no longer strides. */
function hasRepetitionReps(steps: ReadonlyArray<WorkoutStep> | null | undefined): boolean {
  const main = (steps ?? []).filter((step) => step.stepType !== 'warmup' && step.stepType !== 'cooldown');
  return flatten(main, 1, []).some((item) => !('edge' in item) && item.times > 1 && item.step.stepType === 'run'
    && meters(item.step) >= REPETITION_METERS);
}

/**
 * The type a workout's main block says it is. `type` is kept for every type outside the five quality types, for a
 * named session and when the steps have no work at all.
 */
export function structuralWorkoutType(
  type: WorkoutTypeValue,
  steps: ReadonlyArray<WorkoutStep> | null | undefined,
  code?: string | null,
): WorkoutTypeValue {
  if (type === 'strides') return hasRepetitionReps(steps) ? 'repetitions' : type;
  if (!STRUCTURE_TYPES.has(type) || isNamedCode(code)) return type;
  const main = (steps ?? []).filter((step) => step.stepType !== 'warmup' && step.stepType !== 'cooldown' && !isStrides(step));
  const sequence = flatten(main, 1, []);
  const leaves = sequence.filter((item): item is Leaf => !('edge' in item));
  const work = leaves.filter(({ step }) => step.stepType === 'run' && !isEasyNote(noteOf(step)));
  const workVolume = work.reduce((sum, { step, times }) => sum + volume(step) * times, 0);
  if (!work.length || workVolume <= 0) return type;
  // Work run only by feel (a free fartlek) says nothing about its pace.
  if (work.every(({ step }) => speedOf(noteOf(step)) === null)) return type;

  for (const chain of chains(sequence)) {
    const speeds = chain.map(({ step }) => speedOf(noteOf(step)));
    if (chain.length < 2 || speeds.some((speed) => speed === null) || new Set(speeds).size < 2) continue;
    if (chain.reduce((sum, { step }) => sum + volume(step), 0) < PROGRESSION_MIN_SECONDS) continue;
    const pairs = speeds.slice(1).map((speed, index) => [speeds[index] as number, speed as number]);
    const faster = pairs.every(([a, b]) => b >= a);
    // A stored progression whose offsets read the other way (T-20s›T-10s›T) stays one.
    const slower = type === 'progression' && pairs.every(([a, b]) => b <= a);
    const share = chain.filter(({ step }) => !isEasyNote(noteOf(step))).reduce((sum, { step, times }) => sum + volume(step) * times, 0) / workVolume;
    if (share >= 0.5 && (faster || slower)) return 'progression';
  }

  const longVolume = work.filter(({ step }) => isLong(step)).reduce((sum, { step, times }) => sum + volume(step) * times, 0);
  if (longVolume >= workVolume - longVolume) return 'tempo';

  const recoveries = leaves.filter(({ step }) => step.stepType === 'recover' || step.stepType === 'rest');
  if (recoveries.some(({ step }) => !isEasyNote(noteOf(step)))) return 'fartlek';
  // Short surges inside easy running, never a stop (an easy run with surges).
  const surges = work.every(({ step }) => (seconds(step) > 0 && seconds(step) <= 60) || (meters(step) > 0 && meters(step) <= 300));
  if (!recoveries.length && surges && leaves.some(({ step }) => step.stepType === 'run' && isEasyNote(noteOf(step)))) return 'fartlek';
  for (const chain of chains(sequence)) {
    const fast = chain.filter(({ step }) => !isEasyNote(noteOf(step)));
    if (fast.length >= 2 && new Set(fast.map(({ step }) => speedOf(noteOf(step)))).size >= 2) return 'fartlek';
  }
  if (work.every(({ step }) => isRepetitionNote(noteOf(step)))) return 'repetitions';
  return 'intervals';
}

/**
 * A Library save with the type its main block says, and the code (and a name that was the code) under that type's
 * prefix. Every create and update of a Library workout goes through here, so no entry point can file a jog-rest
 * fartlek again. A payload already in its type is returned as it is.
 */
export function withStructuralType<T extends Pick<WorkoutTemplateUpsertRequest, 'workoutType' | 'code' | 'name' | 'steps'>>(payload: T): T {
  const type = normalizeWorkoutType(payload.workoutType);
  if (!type) return payload;
  const filed = structuralWorkoutType(type, payload.steps, payload.code);
  if (filed === type) return payload;
  const code = (payload.code ?? '').trim() ? generateWorkoutCode(filed, payload.steps, payload.name) : payload.code;
  const name = payload.name && payload.name.trim() === (payload.code ?? '').trim() ? code ?? payload.name : payload.name;
  return { ...payload, workoutType: filed as T['workoutType'], code, name };
}
