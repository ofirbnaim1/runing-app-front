// The block builder's model: a workout as a warm-up, work blocks, ladders and a cool-down. `blocksToSteps` builds the
// same steps the catalog builds for the same shape (so a workout made here lands in its family cell), `stepsToBlocks`
// reads steps back, or says null when they are not in block form (an old structure). The code is always derived from
// the blocks. Pure, no React.

import type { WorkoutStep } from '../../api/planning-contracts.ts';
import { t } from '../../i18n/i18n.ts';
import {
  ANCHOR_NOTES,
  d,
  measured,
  paceClock,
  repeat,
  restCap,
  s,
  tokenSeconds,
  volumeCaps,
  type CatalogAnchor,
  type ParamToken,
  type Pace,
} from './workout-catalog.ts';
import { formatVdotTargetValue, parseVdotTarget, type VdotTarget } from './vdot-targets.ts';
import { formatCodeTotal, generateWorkoutCode, hasOpenStep, nominalWorkoutMeters } from './workout-code.ts';
import { generateStepKey } from './workout-step-utils.ts';

// ── Types ───────────────────────────────────────────────────────────────────────────────────────────

/** How long a step runs: meters, seconds, or until the lap button ("פתוח · הקפה"). */
export type BlockLength = { kind: 'distance'; meters: number } | { kind: 'time'; seconds: number } | { kind: 'open' };

export type EffortWord = 'easy' | 'medium' | 'fast' | 'walk';
export type BlockTarget =
  /** A Daniels pace (E … R), moved by seconds per km or a share of its speed. */
  | { kind: 'anchor'; anchor: Exclude<CatalogAnchor, 'feel'>; offsetSeconds: number; percent: number }
  | { kind: 'feel' }
  | { kind: 'effort'; effort: EffortWord }
  /** Heart rate as the watch reads it: `hr 85%`, `hr 150 bpm`, `hr 145-155 bpm`. */
  | { kind: 'hr'; text: string }
  /** A fixed pace in seconds per km. */
  | { kind: 'pace'; seconds: number }
  | { kind: 'none' };

/** The rest after a rep: jogging, walking or standing for a length, or none. */
/** `pace`: a running recovery at its own pace (the float of marathon workouts, 1 km @M). */
export type BlockRest =
  | { kind: 'jog' | 'walk' | 'stand'; length: BlockLength }
  | { kind: 'pace'; length: BlockLength; target: BlockTarget }
  | { kind: 'none' };

/** `strideReps`: how many Strides end the warm-up when it is fewer than the usual four (absent = 4). */
export type WarmupBlock = { kind: 'warmup'; length: BlockLength; target: BlockTarget; strides: boolean; strideReps?: 2 | 3 };
export const STRIDE_REPS = [4, 3, 2] as const;
/** The Strides that end a warm-up: 4, 3, 2, or 0 without them. */
export const warmupStrideReps = (block: WarmupBlock): 0 | 2 | 3 | 4 => (block.strides ? block.strideReps ?? 4 : 0);
/** The warm-up with `reps` Strides at its end (0 = without). */
export function withStrideReps(block: WarmupBlock, reps: number): WarmupBlock {
  const { strideReps: _dropped, ...rest } = block;
  return reps === 2 || reps === 3 ? { ...rest, strides: true, strideReps: reps } : { ...rest, strides: reps > 0 };
}
export type CooldownBlock = { kind: 'cooldown'; length: BlockLength; target: BlockTarget };
/** `reps` of one length at one target, in `sets` with `setRest` between them. */
export type WorkBlock = { kind: 'work'; reps: number; length: BlockLength; target: BlockTarget; rest: BlockRest; sets: number; setRest: BlockRest; wrapped?: true };
/** Rungs of their own length (and target) in a row: ladders, pyramids, 1K+400 pairs, fartlek. */
export type LadderRung = { length: BlockLength; target: BlockTarget; rest: BlockRest };
export type LadderBlock = { kind: 'ladder'; rungs: LadderRung[]; sets: number; setRest: BlockRest; wrapped?: true };
// `wrapped`: saved inside a 1× repeat (some catalog cells are); kept so the workout stays in its cell.
/** A rest of its own between blocks (3′ jog between the T reps and the 400s), or a walk before the run. */
export type RestBlock = { kind: 'rest'; rest: Exclude<BlockRest, { kind: 'none' }> };
export type WorkoutBlock = WarmupBlock | CooldownBlock | WorkBlock | LadderBlock | RestBlock;

export const EASY: BlockTarget = { kind: 'anchor', anchor: 'E', offsetSeconds: 0, percent: 100 };
/**
 * A new warm-up and cool-down go by easy heart rate, each athlete's own band (owner 2026-12-19). Workouts saved before
 * keep their easy pace: nothing already saved or scheduled is changed.
 */
export const EASY_HR: BlockTarget = { kind: 'hr', text: 'hr easy' };
export const NO_REST: BlockRest = { kind: 'none' };
export const minutes = (value: number): BlockLength => ({ kind: 'time', seconds: value * 60 });
export const meters = (value: number): BlockLength => ({ kind: 'distance', meters: value });
export const anchorTarget = (anchor: Exclude<CatalogAnchor, 'feel'>, offsetSeconds = 0, percent = 100): BlockTarget => ({ kind: 'anchor', anchor, offsetSeconds, percent });

/** The blocks of a new quality workout: 20′ warm-up with Strides, 10 × 400 m @I with 60″ jog, 10′ cool-down. */
export function defaultBlocks(): WorkoutBlock[] {
  return [
    { kind: 'warmup', length: minutes(20), target: EASY_HR, strides: true },
    { kind: 'work', reps: 10, length: meters(400), target: anchorTarget('I'), rest: { kind: 'jog', length: { kind: 'time', seconds: 60 } }, sets: 1, setRest: NO_REST },
    { kind: 'cooldown', length: minutes(10), target: EASY_HR },
  ];
}

// ── Blocks → steps ──────────────────────────────────────────────────────────────────────────────────

const lengthToken = (length: BlockLength): ParamToken | null => (length.kind === 'distance' ? d(length.meters) : length.kind === 'time' ? s(length.seconds) : null);

/** The plannedNotes a target is stored as. */
export function targetNotes(target: BlockTarget): string {
  switch (target.kind) {
    case 'anchor': {
      const base = ANCHOR_NOTES[target.anchor] as VdotTarget;
      return formatVdotTargetValue(base, target.offsetSeconds, target.percent);
    }
    case 'feel':
      return ANCHOR_NOTES.feel;
    case 'effort':
      return target.effort;
    case 'hr':
      return target.text.trim();
    case 'pace':
      return paceClock(target.seconds);
    default:
      return '';
  }
}

function leaf(stepType: string, length: BlockLength, notes: string): WorkoutStep {
  const token = lengthToken(length);
  if (token) return measured(stepType, token, notes);
  return {
    stepKey: generateStepKey(stepType),
    stepType,
    advancementType: 'lap_button_press',
    durationKind: 'time',
    durationValue: null,
    durationUnit: '',
    plannedNotes: notes,
    repeatCount: null,
    children: [],
  };
}

function restStep(rest: BlockRest): WorkoutStep | null {
  if (rest.kind === 'none') return null;
  if (rest.kind === 'stand') return leaf('rest', rest.length, '');
  if (rest.kind === 'pace') return leaf('recover', rest.length, targetNotes(rest.target));
  return leaf('recover', rest.length, rest.kind === 'walk' ? 'walk' : '');
}

const runStep = (length: BlockLength, target: BlockTarget) => leaf('run', length, targetNotes(target));
const present = (steps: ReadonlyArray<WorkoutStep | null>): WorkoutStep[] => steps.filter((step): step is WorkoutStep => step !== null);

/** 4 × (100 m Strides at R + 60″ jog), as the catalog writes them; the coach may ask for 3 or 2. */
const stridesStep = (reps = 4) => repeat(reps, [runStep(meters(100), anchorTarget('3K')), restStep({ kind: 'jog', length: { kind: 'time', seconds: 60 } })]);

export function blockSteps(block: WorkoutBlock): WorkoutStep[] {
  switch (block.kind) {
    case 'warmup':
      return [leaf('warmup', block.length, targetNotes(block.target)), ...(block.strides ? [stridesStep(warmupStrideReps(block))] : [])];
    case 'cooldown':
      return [leaf('cooldown', block.length, targetNotes(block.target))];
    case 'work': {
      const one = block.reps > 1 || (block.wrapped && block.sets <= 1) ? [repeat(block.reps, [runStep(block.length, block.target), restStep(block.rest)])] : present([runStep(block.length, block.target), restStep(block.rest)]);
      return block.sets > 1 ? [repeat(block.sets, [...one, restStep(block.setRest)])] : one;
    }
    case 'ladder': {
      const one = block.rungs.flatMap((rung) => present([runStep(rung.length, rung.target), restStep(rung.rest)]));
      return block.sets > 1 || block.wrapped ? [repeat(block.sets, [...one, restStep(block.setRest)])] : one;
    }
    case 'rest':
      return present([restStep(block.rest)]);
  }
}

export function blocksToSteps(blocks: ReadonlyArray<WorkoutBlock>): WorkoutStep[] {
  return blocks.flatMap(blockSteps);
}

// ── Steps → blocks ──────────────────────────────────────────────────────────────────────────────────

const NOTE_ANCHORS = new Map(Object.entries(ANCHOR_NOTES).filter(([anchor]) => anchor !== 'feel').map(([anchor, notes]) => [notes, anchor as Exclude<CatalogAnchor, 'feel'>]));

/** The target of stored notes, or null when the builder cannot show it. */
export function parseTarget(notes: string | null | undefined): BlockTarget | null {
  const value = (notes ?? '').trim();
  if (!value) return { kind: 'none' };
  const vdot = parseVdotTarget(value);
  if (vdot) {
    const anchor = NOTE_ANCHORS.get(vdot.target);
    return anchor ? { kind: 'anchor', anchor, offsetSeconds: vdot.offsetSeconds, percent: vdot.percent } : null;
  }
  if (value === ANCHOR_NOTES.feel) return { kind: 'feel' };
  if (/^(easy|medium|fast|walk)$/i.test(value)) return { kind: 'effort', effort: value.toLowerCase() as EffortWord };
  if (/^hr\s*(\d{2,3}\s*(%|bpm|-\s*\d{2,3}\s*bpm)|easy)$/i.test(value)) return { kind: 'hr', text: value };
  const pace = /^(\d{1,2}):([0-5]\d)$/.exec(value);
  if (pace) return { kind: 'pace', seconds: Number(pace[1]) * 60 + Number(pace[2]) };
  return null;
}

function parseLength(step: WorkoutStep): BlockLength | null {
  if (step.advancementType === 'lap_button_press') return { kind: 'open' };
  const value = Number(step.durationValue);
  if (!Number.isFinite(value) || value <= 0) return null;
  switch (step.durationUnit) {
    case 'km':
      return meters(Math.round(value * 1000));
    case 'meters':
      return meters(Math.round(value));
    case 'minutes':
      return { kind: 'time', seconds: Math.round(value * 60) };
    case 'seconds':
      return { kind: 'time', seconds: Math.round(value) };
    default:
      return null;
  }
}

const isRest = (step: WorkoutStep | undefined) => step?.stepType === 'recover' || step?.stepType === 'rest';

function parseRest(step: WorkoutStep | undefined): BlockRest | null {
  if (!step || !isRest(step)) return null;
  const length = parseLength(step);
  if (!length) return null;
  if (step.stepType === 'rest') return { kind: 'stand', length };
  const notes = (step.plannedNotes ?? '').trim();
  if (notes === 'walk') return { kind: 'walk', length };
  // An easy recovery is a jog (older workouts stored it as 'easy').
  if (!notes || notes === 'easy') return { kind: 'jog', length };
  // A float at a pace; older workouts wrote it relative to the threshold pace ("pace +40s").
  const relative = /^pace\s*([+-])\s*(\d{1,2})s$/i.exec(notes);
  const target = relative ? anchorTarget('T', Number(relative[2]) * (relative[1] === '-' ? -1 : 1)) : parseTarget(notes);
  // …or by feel ("30s · בינוני").
  return target?.kind === 'anchor' || target?.kind === 'pace' || target?.kind === 'effort' || target?.kind === 'feel' ? { kind: 'pace', length, target } : null;
}

/** Run + optional rest pairs, in order; null when anything else is in the list. */
function parseRungs(steps: ReadonlyArray<WorkoutStep>): LadderRung[] | null {
  const rungs: LadderRung[] = [];
  for (let index = 0; index < steps.length; index += 1) {
    const step = steps[index];
    if (step.stepType !== 'run') return null;
    const length = parseLength(step);
    const target = parseTarget(step.plannedNotes);
    if (!length || !target) return null;
    let rest: BlockRest = NO_REST;
    if (isRest(steps[index + 1])) {
      const parsed = parseRest(steps[index + 1]);
      if (!parsed) return null;
      rest = parsed;
      index += 1;
    }
    rungs.push({ length, target, rest });
  }
  return rungs;
}

const sameJson = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Rungs as a work block when they are all the same rep, else a ladder. */
function rungsBlock(rungs: LadderRung[], sets: number, setRest: BlockRest, reps = 1): WorkoutBlock {
  if (rungs.length === 1) return { kind: 'work', reps, length: rungs[0].length, target: rungs[0].target, rest: rungs[0].rest, sets, setRest };
  return { kind: 'ladder', rungs, sets, setRest };
}

/** A repeat as a block: reps of one rep, sets of reps, or sets of a ladder. */
function parseRepeat(step: WorkoutStep): WorkoutBlock | null {
  const count = Math.max(1, step.repeatCount ?? 1);
  const children = step.children ?? [];
  const inner = children[0];
  if (inner?.stepType === 'repeat') {
    // Sets of reps: [repeat(reps, [run, rest]), set rest].
    if (children.length > 2 || (children[1] && !isRest(children[1]))) return null;
    const rungs = parseRungs(inner.children ?? []);
    const setRest = children[1] ? parseRest(children[1]) : NO_REST;
    if (!rungs || rungs.length !== 1 || !setRest) return null;
    return rungsBlock(rungs, count, setRest, Math.max(1, inner.repeatCount ?? 1));
  }
  // A trailing extra rest is the rest between sets.
  const last = children.length >= 2 && isRest(children[children.length - 1]) && isRest(children[children.length - 2]);
  const rungs = parseRungs(last ? children.slice(0, -1) : children);
  const setRest = last ? parseRest(children[children.length - 1]) : NO_REST;
  if (!rungs?.length || !setRest) return null;
  const wrapped = count === 1 ? { wrapped: true as const } : {};
  if (rungs.length === 1 && !last) return { kind: 'work', reps: count, length: rungs[0].length, target: rungs[0].target, rest: rungs[0].rest, sets: 1, setRest: NO_REST, ...wrapped };
  return { ...rungsBlock(rungs, count, setRest), ...wrapped };
}

/** How many Strides this step is (4, 3 or 2), or 0 when it is not the warm-up's Strides. */
const stridesOf = (step: WorkoutStep | undefined): number =>
  step ? STRIDE_REPS.find((reps) => sameJson(signatureOf([step]), signatureOf([stridesStep(reps)]))) ?? 0 : 0;

function signatureOf(steps: ReadonlyArray<WorkoutStep>): unknown {
  return steps.map((step) => [step.stepType, step.durationValue, step.durationUnit, step.plannedNotes ?? '', step.repeatCount ?? null, step.advancementType, signatureOf(step.children ?? [])]);
}

/** Whether a workout is in block form. Only these can be copied into a new workout: an old structure stays as it is. */
export function isBlockWorkout(steps: ReadonlyArray<WorkoutStep> | null | undefined): boolean {
  return stepsToBlocks(steps) !== null;
}

/** The blocks of a workout, or null when its steps are not in block form (an old structure: "מבנה ישן"). */
export function stepsToBlocks(steps: ReadonlyArray<WorkoutStep> | null | undefined): WorkoutBlock[] | null {
  const list = steps ?? [];
  const blocks: WorkoutBlock[] = [];
  let index = 0;
  while (index < list.length) {
    const step = list[index];
    if (step.stepType === 'warmup' || step.stepType === 'cooldown') {
      const length = parseLength(step);
      const target = parseTarget(step.plannedNotes);
      if (!length || !target) return null;
      if (step.stepType === 'cooldown') {
        blocks.push({ kind: 'cooldown', length, target });
        index += 1;
        continue;
      }
      const strides = stridesOf(list[index + 1]);
      blocks.push(withStrideReps({ kind: 'warmup', length, target, strides: false }, strides));
      index += strides ? 2 : 1;
      continue;
    }
    if (isRest(step)) {
      const rest = parseRest(step);
      if (!rest || rest.kind === 'none') return null;
      blocks.push({ kind: 'rest', rest });
      index += 1;
      continue;
    }
    if (step.stepType === 'repeat') {
      const block = parseRepeat(step);
      if (!block) return null;
      blocks.push(block);
      index += 1;
      continue;
    }
    // Plain runs: every run with its rest, up to the next warm-up, cool-down or repeat.
    let end = index;
    while (end < list.length && (list[end].stepType === 'run' || isRest(list[end]))) end += 1;
    if (end === index) return null;
    const rungs = parseRungs(list.slice(index, end));
    if (!rungs) return null;
    // A long run in stages (E then M) is stages of their own; reps of the same rep in a row stay one ladder.
    blocks.push(rungsBlock(rungs, 1, NO_REST));
    index = end;
  }
  return blocks;
}

// ── What the builder shows ──────────────────────────────────────────────────────────────────────────

/** Steps the watch receives: an innermost repeat is one step plus its children; a repeat of repeats is unrolled. */
export function garminStepCount(steps: ReadonlyArray<WorkoutStep>): number {
  return steps.reduce((sum, step) => {
    if (step.stepType !== 'repeat') return sum + 1;
    const children = step.children ?? [];
    if (!children.some((child) => child.stepType === 'repeat')) return sum + 1 + children.length;
    return sum + Math.max(1, step.repeatCount ?? 1) * garminStepCount(children);
  }, 0);
}
export const GARMIN_STEP_LIMIT = 50;

const catalogPace = (target: BlockTarget): Pace | null => {
  if (target.kind === 'anchor') return target.anchor;
  if (target.kind === 'feel') return 'feel';
  if (target.kind === 'pace') return `p${target.seconds}`;
  return null;
};
const bare = (target: BlockTarget): BlockTarget => (target.kind === 'anchor' ? { ...target, offsetSeconds: 0, percent: 100 } : target);
const restToken = (rest: BlockRest): ParamToken => {
  if (rest.kind === 'none') return 'x0';
  const token = lengthToken(rest.length) ?? 'x0';
  return rest.kind === 'stand' ? `s${token.slice(1)}` : rest.kind === 'walk' ? `w${token.slice(1)}` : token;
};

/** Why the workout is beyond Daniels (translated): volume at each pace, and rest after I, R and T reps. */
export function blockWarnings(blocks: ReadonlyArray<WorkoutBlock>): string[] {
  // Volume counts each pace's work whatever its adjustment.
  const plain = blocks.map((block): WorkoutBlock => {
    if (block.kind === 'work') return { ...block, target: bare(block.target) };
    if (block.kind === 'ladder') return { ...block, rungs: block.rungs.map((rung) => ({ ...rung, target: bare(rung.target) })) };
    return block;
  });
  const reasons = [volumeCaps(blocksToSteps(plain))];
  blocks.forEach((block) => {
    const rungs = block.kind === 'work' && block.reps > 1 ? [block] : block.kind === 'ladder' ? block.rungs : [];
    rungs.forEach((rung) => {
      const pace = catalogPace(rung.target);
      const token = lengthToken(rung.length);
      if (!pace || !token) return;
      const reason = restCap(pace, tokenSeconds(token, pace), restToken(rung.rest));
      // An open recovery lasts as long as the athlete needs: never "too little rest".
      const open = rung.rest.kind !== 'none' && rung.rest.length.kind === 'open';
      reasons.push(open && reason?.key === 'Beyond Daniels: too little rest for {anchor} reps' ? null : reason);
    });
  });
  const texts = reasons.filter((reason) => reason !== null).map((reason) => t(reason.key, reason.params));
  return [...new Set(texts)];
}

const hasTimed = (steps: ReadonlyArray<WorkoutStep>): boolean => steps.some((step) => (step.stepType === 'repeat' ? hasTimed(step.children ?? []) : step.durationKind === 'time' && step.durationValue !== null));
const isQuality = (block: WorkoutBlock) =>
  block.kind === 'ladder' || (block.kind === 'work' && !(block.target.kind === 'anchor' && block.target.anchor === 'E'));

/**
 * The locked code: the catalog's `TYPE·block@anchor·total`, and with more than one quality block every block in
 * order (`TMPO·2K@T+4×400@R·9KM`).
 */
export function blocksCode(type: string, blocks: ReadonlyArray<WorkoutBlock>): string {
  const steps = blocksToSteps(blocks);
  const quality = blocks.filter(isQuality);
  const whole = generateWorkoutCode(type, steps);
  // The code names every set with its rests (2K@T+2m›4×(400@R+20s)), like the catalog and the Library.
  if (quality.length < 2 || whole.includes('›')) return whole;
  const words = quality.map((block) => generateWorkoutCode(type, blockSteps(block)).split('·')[1]).filter(Boolean);
  // Blocks with one anchor that the code merged (2×@T then 4×@T-5s reads 6×(1.6K@T+400)) are one block already.
  const count = (text: string | undefined) => Number(/^(\d+)×/.exec(text ?? '')?.[1] ?? NaN);
  if (words.length === quality.length && words.reduce((sum, word) => sum + count(word), 0) === count(whole.split('·')[1])) return whole;
  return [generateWorkoutCode(type, []), words.join('+'), formatCodeTotal(nominalWorkoutMeters(steps), hasTimed(steps), hasOpenStep(steps))].join('·');
}
