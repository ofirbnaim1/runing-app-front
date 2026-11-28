// The library tree: each workout type splits into sub-groups (intervals by rep length or time, tempo by shape,
// long runs by what they carry…). Derived from the code and the steps, never stored. Pure, no React.

import type { WorkoutStep } from '../../api/planning-contracts.ts';
import { tk } from '../../i18n/i18n.ts';
import { isNamedSession } from './library-organize.ts';
import { FAST_PACE_ANCHORS, REPETITION_PACE_ANCHORS, nominalWorkoutMeters, paceAnchorOf, type OfferedWorkoutType, type PaceAnchor } from './workout-code.ts';

export type TypeGroup = { id: string; label: string };

/** Workouts that fit no sub-group of their type. */
export const MIXED_GROUP = 'mixed';

const mixed: TypeGroup = { id: MIXED_GROUP, label: tk('Combined') };

/** Every type's sub-groups, in the order of the tree. */
export const TYPE_GROUPS: Readonly<Record<OfferedWorkoutType, ReadonlyArray<TypeGroup>>> = {
  intervals: [
    { id: 'd200', label: tk('200 m') },
    { id: 'd400', label: tk('400 m') },
    { id: 'd600', label: tk('600 m') },
    { id: 'd800', label: tk('800 m') },
    { id: 'd1000', label: tk('1000 m') },
    { id: 'd1200', label: tk('1200–1400 m') },
    { id: 'd1500', label: tk('1500 m and up') },
    { id: 't60', label: tk('Up to 1m') },
    { id: 't120', label: tk('75s–2m') },
    { id: 't180', label: tk('3m') },
    { id: 't300', label: tk('4m–5m') },
    { id: 't360', label: tk('6m and up') },
    { id: 'ladder', label: tk('Ladder and pyramid') },
    mixed,
  ],
  tempo: [
    { id: 'continuous', label: tk('Continuous') },
    { id: 'cruise', label: tk('Cruise reps') },
    { id: 'combined', label: tk('Combined paces') },
    mixed,
  ],
  repetitions: [
    { id: 'r200', label: tk('150–200 m') },
    { id: 'r300', label: tk('300 m') },
    { id: 'r400', label: tk('400 m') },
    { id: 'r600', label: tk('600 m and up') },
    mixed,
  ],
  fartlek: [
    { id: 'custom', label: tk('Mine') },
    { id: 'fixed', label: tk('Fixed on/off') },
    { id: 'ladder', label: tk('Ladder and pyramid') },
    { id: 'named', label: tk('Named sessions') },
    { id: 'free', label: tk('Free by time') },
    mixed,
  ],
  long: [
    { id: 'easy', label: tk('Easy only') },
    { id: 'finish', label: tk('Fast finish') },
    { id: 'reps', label: tk('With pace blocks') },
    mixed,
  ],
  progression: [
    { id: 'M', label: tk('Ends at M') },
    { id: 'T', label: tk('Ends at T') },
    { id: 'I', label: tk('Ends at I') },
    { id: 'gradual', label: tk('Gradual') },
    mixed,
  ],
  easy: [
    { id: 'plain', label: tk('Easy run') },
    { id: 'strides', label: tk('With Strides') },
    { id: 'extras', label: tk('With touches') },
    mixed,
  ],
  recovery: [
    { id: 'plain', label: tk('Recovery run') },
    { id: 'walk', label: tk('With walk breaks') },
    { id: 'extras', label: tk('With touches') },
    mixed,
  ],
  runwalk: [
    { id: 'ladder', label: tk('Beginners ladder') },
    { id: 'ratio', label: tk('Run/walk ratio') },
    { id: 'pyramid', label: tk('Ladder and pyramid') },
    { id: 'distance', label: tk('By distance') },
    mixed,
  ],
  hills: [
    { id: 'short', label: tk('Up to 20s') },
    { id: 'mid', label: tk('30s–90s') },
    { id: 'long', label: tk('2m and up') },
    { id: 'continuous', label: tk('Continuous and circuits') },
    mixed,
  ],
  strides: [
    { id: 'flat', label: tk('Flat') },
    { id: 'hill', label: tk('Uphill') },
    { id: 'sets', label: tk('Sets and ladders') },
    mixed,
  ],
  test: [
    { id: 'distance', label: tk('Time trial by distance') },
    { id: 'time', label: tk('Time trial by time') },
    { id: 'field', label: tk('Field tests') },
    mixed,
  ],
  race: [
    { id: 'short', label: tk('Up to 3K') },
    { id: 'mid', label: tk('5K to 16K') },
    { id: 'long', label: tk('Half marathon and up') },
    mixed,
  ],
};

/** Interval sub-group by rep distance: 200/400/600/800/1000/1200–1400/1500+. */
export function intervalGroupOfMeters(meters: number): string {
  if (meters <= 300) return 'd200';
  if (meters <= 500) return 'd400';
  if (meters <= 700) return 'd600';
  if (meters <= 900) return 'd800';
  if (meters <= 1100) return 'd1000';
  if (meters <= 1400) return 'd1200';
  return 'd1500';
}

/** Interval sub-group by rep time: ≤1′ / 75″–2′ / 3′ / 4′–5′ / 6′+. */
export function intervalGroupOfSeconds(seconds: number): string {
  if (seconds <= 60) return 't60';
  if (seconds <= 150) return 't120';
  if (seconds <= 210) return 't180';
  if (seconds <= 330) return 't300';
  return 't360';
}

/** Repetition sub-group by rep distance: 150–200 / 300 / 400 / 600+. */
export function repsGroupOfMeters(meters: number): string {
  if (meters <= 250) return 'r200';
  if (meters <= 350) return 'r300';
  if (meters <= 500) return 'r400';
  return 'r600';
}

/** Hill sub-group by rep time: ≤20″ / 30–90″ / 2′+. */
export function hillGroupOfSeconds(seconds: number): string {
  if (seconds <= 20) return 'short';
  if (seconds <= 90) return 'mid';
  return 'long';
}

/** Race sub-group by distance. */
export function raceGroupOfMeters(meters: number): string {
  if (meters <= 3300) return 'short';
  if (meters <= 16100) return 'mid';
  return 'long';
}

// ── Classification of a saved workout ───────────────────────────────────────────────────────────────

/** Reps buckets of the filter row: ≤4, 5–6, 7–8, 9–10, 11–12, 13+. */
export const REPS_BUCKETS = ['r4', 'r6', 'r8', 'r10', 'r12', 'r13'] as const;
export type RepsBucket = (typeof REPS_BUCKETS)[number];
/** Main-part volume buckets: ≤3, 3–5, 5–7, 7–9, 9+ km. */
export const VOLUME_BUCKETS = ['v3', 'v5', 'v7', 'v9', 'v10'] as const;
export type VolumeBucket = (typeof VOLUME_BUCKETS)[number];

export const REPS_BUCKET_LABELS: Readonly<Record<RepsBucket, string>> = {
  r4: tk('Up to 4'), r6: tk('5–6'), r8: tk('7–8'), r10: tk('9–10'), r12: tk('11–12'), r13: tk('13 and up'),
};
export const VOLUME_BUCKET_LABELS: Readonly<Record<VolumeBucket, string>> = {
  v3: tk('Up to 3 km'), v5: tk('3–5 km'), v7: tk('5–7 km'), v9: tk('7–9 km'), v10: tk('9 km and up'),
};

export function repsBucket(count: number): RepsBucket {
  if (count <= 4) return 'r4';
  if (count <= 6) return 'r6';
  if (count <= 8) return 'r8';
  if (count <= 10) return 'r10';
  if (count <= 12) return 'r12';
  return 'r13';
}

export function volumeBucket(km: number): VolumeBucket {
  if (km <= 3) return 'v3';
  if (km <= 5) return 'v5';
  if (km <= 7) return 'v7';
  if (km <= 9) return 'v9';
  return 'v10';
}

/** What the library reads off a workout's steps: its group, its family card and the filter buckets. */
export type WorkoutClass = {
  type: OfferedWorkoutType;
  group: string;
  /** Same type, group, rep and anchor: one family card (`type|group|rep|anchor`). */
  family: string;
  /** The rep of the main block (`d400`, `t180`), or '' when there is no single rep. */
  rep: string;
  anchor: PaceAnchor | '';
  reps: number;
  /** The recovery of the main block (`t90`, `d200`, `w60` walk, `s60` stand), or ''. */
  rest: string;
  mainKm: number;
  repsBucket: RepsBucket | null;
  volumeBucket: VolumeBucket;
};

const kindOf = (step: WorkoutStep) => (step.stepType || '').toLowerCase();
const isWalkStep = (step: WorkoutStep) => (step.plannedNotes || '').trim().toLowerCase() === 'walk';

/** A measured step as a token: `d400`, `t90`. */
function lengthToken(step: WorkoutStep): string {
  const value = Number(step.durationValue) || 0;
  switch ((step.durationUnit || '').toLowerCase()) {
    case 'km': return `d${Math.round(value * 1000)}`;
    case 'meters': return `d${Math.round(value)}`;
    case 'minutes': return `t${Math.round(value * 60)}`;
    case 'seconds': return `t${Math.round(value)}`;
    default: return '';
  }
}

const tokenValue = (token: string) => Number(token.slice(1)) || 0;

/** Every running step, a repeat's children counted once. */
function runSteps(steps: ReadonlyArray<WorkoutStep>): WorkoutStep[] {
  return steps.flatMap((step) => (kindOf(step) === 'repeat' ? runSteps(step.children ?? []) : kindOf(step) === 'run' ? [step] : []));
}

const anchorOf = (step: WorkoutStep | undefined): PaceAnchor | '' => (step ? paceAnchorOf(step.plannedNotes) ?? '' : '');
const isEasyRun = (step: WorkoutStep) => anchorOf(step) === 'E' || anchorOf(step) === '';
const FAST_ANCHORS: ReadonlySet<string> = new Set(['10K', ...FAST_PACE_ANCHORS]);
const TEMPO_ANCHORS: ReadonlySet<string> = new Set(['M', 'HM', '15K', 'T']);

/** A Strides block: a repeat of one run of ≤150 m at Strides pace (3K or faster, or no pace). */
function isStridesBlock(step: WorkoutStep): boolean {
  if (kindOf(step) !== 'repeat') return false;
  const runs = runSteps(step.children ?? []);
  if (runs.length !== 1) return false;
  const token = lengthToken(runs[0]);
  const anchor = anchorOf(runs[0]);
  return token.startsWith('d') && tokenValue(token) <= 150 && (anchor === '' || REPETITION_PACE_ANCHORS.has(anchor));
}

/** The main part: the warm-up (and the Strides that end it) and the cool-down set aside. */
export function mainSteps(steps: ReadonlyArray<WorkoutStep>): WorkoutStep[] {
  let start = 0;
  while (start < steps.length && kindOf(steps[start]) === 'warmup') start += 1;
  if (start > 0 && start < steps.length - 1 && isStridesBlock(steps[start])) start += 1;
  let end = steps.length;
  while (end > start && kindOf(steps[end - 1]) === 'cooldown') end -= 1;
  return steps.slice(start, end);
}

export type WorkoutMeasure = 'distance' | 'time' | 'mixed';
const EASY_DAY_TYPES: ReadonlySet<OfferedWorkoutType> = new Set(['easy', 'recovery', 'long', 'runwalk']);

/**
 * How the workout's main part is measured (the library's distance/time filter, owner 2026-11-21): every running step
 * of the main part in km or meters, every one in minutes or seconds, or both. Strides blocks do not count unless they
 * are all there is; a workout with no main part reads its whole run; null when no running step is measured.
 * Which running decides: in the easy-day types (easy, recovery, long, run-walk) the easy running, so pick-ups added to
 * a 40′ easy run keep it a timed run; in every other type the fast running, so a 1′ jog between 200 m reps keeps them
 * a distance session.
 */
export function workoutMeasure(type: OfferedWorkoutType, steps: ReadonlyArray<WorkoutStep>): WorkoutMeasure | null {
  const main = mainSteps(steps);
  const all = [runSteps(main.filter((one) => !isStridesBlock(one))), runSteps(main), runSteps(steps)].find((list) => list.length) ?? [];
  const easyDay = EASY_DAY_TYPES.has(type);
  // Easy days: the continuous easy run first (a 100 m jog back inside a pick-up block is not it).
  const continuous = easyDay ? main.filter((step) => kindOf(step) === 'run' && isEasyRun(step)) : [];
  const deciding = continuous.length ? continuous : all.filter((step) => isEasyRun(step) === easyDay);
  const runs = deciding.length ? deciding : all;
  const kinds = new Set(runs.map((step) => lengthToken(step).charAt(0)).filter(Boolean));
  if (kinds.has('d') && kinds.has('t')) return 'mixed';
  if (kinds.has('d')) return 'distance';
  if (kinds.has('t')) return 'time';
  return null;
}

/** The main repeat: the one with the most running (count × runs); a Strides block only when there is nothing else. */
function mainRepeat(main: ReadonlyArray<WorkoutStep>): WorkoutStep | null {
  const all = main.filter((step) => kindOf(step) === 'repeat');
  const repeats = all.some((step) => !isStridesBlock(step)) ? all.filter((step) => !isStridesBlock(step)) : all;
  if (repeats.length === 0) return null;
  const work = (step: WorkoutStep) => (step.repeatCount ?? 1) * runSteps(step.children ?? []).length;
  return repeats.reduce((best, step) => (work(step) > work(best) ? step : best));
}

function restToken(step: WorkoutStep | undefined): string {
  if (!step) return '';
  const token = lengthToken(step);
  if (isWalkStep(step)) return `w${tokenValue(token)}`;
  if (kindOf(step) === 'rest') return `s${tokenValue(token)}`;
  return token;
}

/** One rep repeated: N × (run + an optional recovery); sets of it (N × (M × rep + set rest)) count as the rep too. */
function uniformRep(block: WorkoutStep | null): { run: WorkoutStep; rest: string; count: number } | null {
  if (!block) return null;
  const children = block.children ?? [];
  const runs = children.filter((child) => kindOf(child) === 'run');
  const inner = children.filter((child) => kindOf(child) === 'repeat');
  const others = children.filter((child) => kindOf(child) !== 'run' && kindOf(child) !== 'repeat');
  if (runs.length === 0 && inner.length === 1 && others.length <= 1) {
    const nested = uniformRep(inner[0]);
    return nested ? { ...nested, count: nested.count * Math.max(1, block.repeatCount ?? 1) } : null;
  }
  if (runs.length !== 1 || inner.length > 0 || others.length > 1) return null;
  return { run: runs[0], rest: restToken(others[0]), count: Math.max(1, block.repeatCount ?? 1) };
}

/** The innermost repeated body: a set's inside, else the block's own. */
function innerBody(block: WorkoutStep): WorkoutStep[] {
  const children = block.children ?? [];
  const inner = children.filter((child) => kindOf(child) === 'repeat');
  return inner.length === 1 && !children.some((child) => kindOf(child) === 'run') ? innerBody(inner[0]) : children;
}

const runMeters = (step: WorkoutStep) => {
  const token = lengthToken(step);
  return token.startsWith('d') ? tokenValue(token) : tokenValue(token) * 5;
};

/**
 * Meters of one rep at Repetition pace (a time at about 5 m/s). Runs with no recovery between (a build into a fly) or
 * only a short stand (a broken 400) are one rep; reps of different lengths or paces give 0 (a ladder: "Combined").
 */
function repMeters(block: WorkoutStep): number {
  const reps: Array<{ meters: number; anchor: string }> = [];
  let current: { meters: number; anchor: string } | null = null;
  for (const step of innerBody(block)) {
    const kind = kindOf(step);
    if (kind === 'run') {
      current = { meters: (current?.meters ?? 0) + runMeters(step), anchor: anchorOf(step) };
      continue;
    }
    if (kind === 'rest' && tokenValue(lengthToken(step)) <= 30) continue;
    if (current) reps.push(current);
    current = null;
  }
  if (current) reps.push(current);
  if (reps.length === 0) return 0;
  return reps.every((one) => one.meters === reps[0].meters && one.anchor === reps[0].anchor) ? reps[0].meters : 0;
}

/** Seconds of the longest climb: a time as written, a distance at about 3.5 m/s uphill. */
function climbSeconds(runs: ReadonlyArray<WorkoutStep>): number {
  return Math.max(0, ...runs.filter((step) => !isEasyRun(step)).map((step) => {
    const token = lengthToken(step);
    return token.startsWith('t') ? tokenValue(token) : tokenValue(token) / 3.5;
  }));
}

/** A short fast piece (a surge, a 200): ≤400 m or ≤60″, faster than tempo. */
function isShortFast(step: WorkoutStep): boolean {
  const token = lengthToken(step);
  const short = token.startsWith('d') ? tokenValue(token) <= 400 : tokenValue(token) <= 60;
  return short && FAST_ANCHORS.has(anchorOf(step));
}

/** The interval sub-group of sequences: ladders, pyramids and cut-downs. */
export const INTERVAL_LADDER_GROUP = 'ladder';

/**
 * A ladder, a pyramid or a cut-down (owner 2026-11-28): three reps or more, all by distance or all by time, of two
 * lengths or more, that climb, come down, or climb and come back down. Reps that go up and down more than once
 * (1000 + 400 combos, Michigan) are not one: they stay "Combined".
 */
function isLadderSequence(runs: ReadonlyArray<WorkoutStep>): boolean {
  const tokens = runs.filter((step) => anchorOf(step) !== 'E').map(lengthToken);
  if (tokens.length < 3 || tokens.some((token) => !token || token.charAt(0) !== tokens[0].charAt(0))) return false;
  const sizes = tokens.map(tokenValue);
  if (new Set(sizes).size < 2) return false;
  let at = 1;
  while (at < sizes.length && sizes[at] >= sizes[at - 1]) at += 1;
  while (at < sizes.length && sizes[at] <= sizes[at - 1]) at += 1;
  return at === sizes.length;
}

function groupOf(type: OfferedWorkoutType, main: ReadonlyArray<WorkoutStep>, named: boolean, mainMeters: number): string {
  const block = mainRepeat(main);
  const uniform = uniformRep(block);
  const alone = block !== null && main.every((step) => step === block);
  const inStrides = (step: WorkoutStep) => main.some((one) => isStridesBlock(one) && runSteps([one]).includes(step));
  const allRuns = runSteps(main);
  // Strides around a session are not its work, unless they are all there is (100 m hill sprints, 150 m reps).
  const work = allRuns.filter((step) => !inStrides(step));
  const runs = work.length > 0 && type !== 'strides' ? work : allRuns;
  const rep = uniform ? lengthToken(uniform.run) : '';
  const single = !block && runs.length === 1;
  switch (type) {
    case 'intervals':
      if (!uniform || !alone || !rep) return isLadderSequence(runs) ? INTERVAL_LADDER_GROUP : MIXED_GROUP;
      return rep.startsWith('d') ? intervalGroupOfMeters(tokenValue(rep)) : intervalGroupOfSeconds(tokenValue(rep));
    case 'repetitions':
      return block && alone && repMeters(block) > 0 ? repsGroupOfMeters(repMeters(block)) : MIXED_GROUP;
    case 'tempo': {
      const tempoRuns = runs.filter((step) => TEMPO_ANCHORS.has(anchorOf(step)));
      const rest = runs.filter((step) => !tempoRuns.includes(step));
      const shortOnly = rest.every((step) => isShortFast(step) || isEasyRun(step));
      const topTempo = main.filter((step) => kindOf(step) === 'run' && TEMPO_ANCHORS.has(anchorOf(step)));
      // Surges inside a tempo run: a short fast piece every few minutes (an over/under is the tempo run's equal).
      const surgeBlock = alone && block && (block.children ?? []).every((child) => kindOf(child) === 'run') && tempoRuns.length === 1
        && nominalWorkoutMeters(tempoRuns) >= 3 * nominalWorkoutMeters(rest);
      if (tempoRuns.length === 1 && shortOnly && (topTempo.length === 1 || surgeBlock)) return 'continuous';
      if (tempoRuns.length > 0 && rest.length === 0 && new Set(tempoRuns.map(anchorOf)).size === 1) return 'cruise';
      return runs.length > 0 ? 'combined' : MIXED_GROUP;
    }
    case 'fartlek':
      if (named) return 'named';
      if (single || (block && alone && runSteps(block.children ?? []).some(isEasyRun))) return 'free';
      if (uniform && block && main.every((step) => step === block || (kindOf(step) === 'run' && isEasyRun(step)))) return 'fixed';
      return runs.length > 1 ? 'ladder' : MIXED_GROUP;
    case 'long': {
      if (runs.every(isEasyRun)) return 'easy';
      const last = main[main.length - 1];
      if (last && kindOf(last) === 'run' && !isEasyRun(last) && !block) return 'finish';
      return 'reps';
    }
    case 'progression': {
      const anchors = runs.map(anchorOf).filter((anchor) => anchor && anchor !== 'E');
      const recovers = main.some((step) => kindOf(step) === 'recover' || kindOf(step) === 'rest');
      if ((block && runSteps(block.children ?? []).filter((step) => !isEasyRun(step)).length >= 2) || (!recovers && new Set(anchors).size >= 3 && runs.length >= 4)) return 'gradual';
      const last = anchorOf([...runs].reverse().find((step) => !isEasyRun(step)));
      if (last === 'M' || last === 'HM') return 'M';
      if (last === 'T' || last === '15K') return 'T';
      if (FAST_ANCHORS.has(last)) return 'I';
      return MIXED_GROUP;
    }
    case 'easy':
    case 'recovery': {
      if (type === 'recovery' && main.some((step) => isWalkStep(step) || (step.children ?? []).some(isWalkStep))) return 'walk';
      if (allRuns.some((step) => !isEasyRun(step) && !inStrides(step))) return 'extras';
      if (main.some(isStridesBlock)) return type === 'easy' ? 'strides' : 'extras';
      return allRuns.length > 0 ? 'plain' : MIXED_GROUP;
    }
    case 'runwalk':
      if (uniform && alone) return rep.startsWith('d') ? 'distance' : 'ratio';
      return runs.length > 1 ? 'pyramid' : MIXED_GROUP;
    case 'hills':
      if (single || named) return 'continuous';
      if (!block && runs.length <= 1) return MIXED_GROUP;
      return hillGroupOfSeconds(climbSeconds(runs));
    case 'strides': {
      const sets = main.filter((step) => kindOf(step) === 'repeat');
      const plain = uniformRep(block);
      const nested = block && (block.children ?? []).some((child) => kindOf(child) === 'repeat');
      if (sets.length > 1 || nested || (block && !plain)) return 'sets';
      if (!block) return runs.filter((step) => !isEasyRun(step)).length > 1 ? 'sets' : MIXED_GROUP;
      return (plain?.rest ?? '').startsWith('w') ? 'hill' : 'flat';
    }
    case 'test':
      if (single && !anchorOf(runs[0])) return lengthToken(runs[0]).startsWith('t') ? 'time' : 'distance';
      return runs.length > 0 ? 'field' : MIXED_GROUP;
    case 'race':
      return mainMeters > 0 ? raceGroupOfMeters(mainMeters) : MIXED_GROUP;
    default:
      return MIXED_GROUP;
  }
}

/**
 * Group, family and filter buckets of a workout of `type`, read off its steps, and its code or the catalog (named
 * sessions). A workout that fits no sub-group of its type lands in "Combined".
 */
export function classifyWorkout(type: OfferedWorkoutType, steps: ReadonlyArray<WorkoutStep>, code = '', named = false): WorkoutClass {
  const main = mainSteps(steps);
  const mainMeters = nominalWorkoutMeters(main);
  // The beginners ladder opens with a brisk walk: its own group, whatever the shape inside.
  const ladder = type === 'runwalk' && steps[0]?.stepType === 'warmup' && steps[0]?.plannedNotes === 'walk';
  const group = ladder ? 'ladder' : groupOf(type, main, named || isNamedSession(code), mainMeters);
  const block = mainRepeat(main);
  const uniform = uniformRep(block);
  const rep = uniform ? lengthToken(uniform.run) : '';
  const runs = runSteps(main);
  const anchor = uniform ? anchorOf(uniform.run) : anchorOf(runs.find((step) => !isEasyRun(step)) ?? runs[0]);
  const count = uniform?.count ?? (block ? Math.max(1, block.repeatCount ?? 1) : 0);
  const mainKm = Math.round(mainMeters / 100) / 10;
  return {
    type,
    group,
    family: `${type}|${group}|${rep}|${anchor}`,
    rep,
    anchor,
    reps: count,
    rest: uniform?.rest ?? '',
    mainKm,
    repsBucket: count > 0 ? repsBucket(count) : null,
    volumeBucket: volumeBucket(mainKm),
  };
}
