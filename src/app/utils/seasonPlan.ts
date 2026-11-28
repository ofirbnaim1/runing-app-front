import { sizeSegments, stepOf } from './longSegments.ts';
import type {
  SaveSeasonPlanRequest,
  SeasonBlock,
  SeasonDefault,
  SeasonLongSegment,
  SeasonDeviation,
  SeasonGoalKind,
  SeasonPhase,
  SeasonPlan,
  SeasonPlanWarning,
  SeasonProgress,
  SeasonSessionActual,
  SeasonStartModifier,
  SeasonWeek,
  SeasonWeekRace,
  SeasonWeekProgress,
  SeasonWeekStatus,
} from '../api/planning-contracts';
import { t, tn } from '../i18n/i18n.ts';
import { formatMonthDay } from './coachGlass.ts';
import { formatDurationUnits } from './formatters.ts';
import { weekdayName } from './progressText.ts';
import { fallbackFastKm, hasFastPart, LONG_SHAPES, longPaceLabel, longRunText, longShapeLabel, readShape, shapePace } from './longRunShapes.ts';

// Pure rules of the coach's season plan screens. The server owns the calendar; this reads it for display.

export const SESSION_KINDS = [
  'repetitions', 'intervals', 'intervals_5k', 'intervals_10k', 'tempo_t', 'tempo_15k', 'tempo_hm', 'tempo_m', 'progression',
  'fartlek', 'hills', 'test', 'runwalk', 'easy', 'recovery', 'strides', 'long', 'none', 'other',
] as const;
export const LONG_RUN_KINDS = LONG_SHAPES;

export function phaseLabel(phase: SeasonPhase): string {
  if (phase === 'specific') return t('Specific');
  if (phase === 'taper') return t('Taper');
  if (phase === 'ladder') return t('Ladder');
  if (phase === 'consolidation') return t('Consolidation');
  if (phase === 'continuous') return t('Non-stop');
  return t('Build');
}

// ── A goal with no race: the walk-run ladder, in minutes ──

export type LadderStep = {
  step: number;
  run: number;
  walk: number;
  reps: number;
  regular: number;
  variety: number;
  long: number | null;
  continuous: number;
};

/** The table the coach approved on 2026-11-08, the same as the server's SeasonLadder.Table. Minutes. */
export const LADDER_STEPS: LadderStep[] = [
  { step: 1, run: 1, walk: 2, reps: 8, regular: 24, variety: 24, long: null, continuous: 1 },
  { step: 2, run: 1, walk: 1.5, reps: 10, regular: 25, variety: 25, long: null, continuous: 1 },
  { step: 3, run: 1.5, walk: 1.5, reps: 9, regular: 27, variety: 27, long: 33, continuous: 1.5 },
  { step: 4, run: 2, walk: 1.5, reps: 8, regular: 28, variety: 29, long: 35, continuous: 2 },
  { step: 5, run: 3, walk: 1.5, reps: 6, regular: 27, variety: 28, long: 31.5, continuous: 3 },
  { step: 6, run: 4, walk: 1, reps: 6, regular: 30, variety: 29, long: 35, continuous: 4 },
  { step: 7, run: 5, walk: 1, reps: 5, regular: 30, variety: 30, long: 36, continuous: 5 },
  { step: 8, run: 8, walk: 1, reps: 3, regular: 27, variety: 29, long: 33, continuous: 8 },
  { step: 9, run: 12, walk: 1, reps: 2, regular: 26, variety: 27, long: 32, continuous: 12 },
  { step: 10, run: 16, walk: 1, reps: 1, regular: 27, variety: 27, long: 33, continuous: 16 },
  { step: 11, run: 22, walk: 1, reps: 1, regular: 28, variety: 28, long: 35, continuous: 22 },
  { step: 12, run: 30, walk: 0, reps: 1, regular: 30, variety: 30, long: 37, continuous: 30 },
];

export const START_LEVELS = [0, 1, 2, 3, 4] as const;
export const START_MODIFIERS: SeasonStartModifier[] = ['careful', 'ex_runner'];
export const SESSION_COUNTS = [2, 3, 4] as const;

/** A plan, draft or form for a goal with no race. */
export function isLadder(plan: { goalKind?: SeasonGoalKind | null } | null | undefined): boolean {
  return Boolean(plan?.goalKind);
}

export function goalKindLabel(kind: SeasonGoalKind | null | undefined, other?: string | null): string {
  switch (kind) {
    case 'continuous_5k': return t('5 km non-stop');
    case 'continuous_10k': return t('10 km non-stop');
    case 'continuous_30m': return t('30 minutes non-stop');
    case 'other': return other?.trim() || t('Other');
    default: return '';
  }
}

/** The sentence the coach picks: it sets the ladder step of the first week. */
export function startLevelLabel(level: number | null | undefined): string {
  switch (level) {
    case 0: return t('Walks 20 minutes briskly without stopping');
    case 1: return t('Walks 30 minutes or more, tried running a minute or two');
    case 2: return t('Runs 2 to 3 minutes non-stop, slowly, then has to stop');
    case 3: return t('Runs 5 to 10 minutes non-stop');
    case 4: return t('Runs 15 to 20 minutes non-stop, slowly');
    default: return '';
  }
}

export function startModifierLabel(modifier: SeasonStartModifier): string {
  return modifier === 'careful' ? t('Back from injury · over 55 · BMI over 30') : t('Ran in the past');
}

/** Minutes as the app writes durations: 24m, 90s, 31m30s. */
export function minutesText(value: number | null | undefined): string {
  return value == null ? '—' : formatDurationUnits(value * 60);
}

/** One step in words, never "1 / 2": a slash between numbers flips in a right-to-left line. */
export function ladderStepText(step: number | null | undefined): string {
  const row = LADDER_STEPS.find((item) => item.step === step);
  if (!row) return '';
  if (row.walk === 0) return t('Run {run} non-stop', { run: minutesText(row.run) });
  if (row.reps === 1) {
    return t('Run {run}, walk {walk}, run {rest}', {
      run: minutesText(row.run),
      walk: minutesText(row.walk),
      rest: minutesText(row.regular - row.run - row.walk),
    });
  }
  return tn(row.reps, 'Run {run}, walk {walk}, once', 'Run {run}, walk {walk}, {count} times', {
    run: minutesText(row.run),
    walk: minutesText(row.walk),
  });
}

/** What a ladder plan's week trains: its step in words, or easy runs after the ladder, and its long session. */
export function ladderWeekText(week: SeasonWeek): string {
  const main = week.ladderStep != null
    ? t('Step {step}: {text}', { step: week.ladderStep, text: ladderStepText(week.ladderStep) })
    : week.phase === 'ladder' ? '' : t('Easy runs, non-stop');
  const long = week.longMinutes != null ? t('long session {minutes}', { minutes: minutesText(week.longMinutes) }) : '';
  return [main, long].filter(Boolean).join(' · ');
}

/** The ladder's last step in a plan's weeks, and the first week after it: where the arc draws "non-stop from here". */
export function firstNonStopWeek(plan: SeasonPlan): number | null {
  if (!isLadder(plan)) return null;
  const index = plan.weeks.findIndex((week) => week.phase !== 'ladder');
  return index > 0 ? plan.weeks[index].number : null;
}

/** A goal with no race, still to be built: 12 ladder weeks and 3 to consolidate, from the next Sunday. */
export function newLadderRequest(todayIso: string): SaveSeasonPlanRequest {
  const today = new Date(`${todayIso}T00:00:00Z`);
  today.setUTCDate(today.getUTCDate() + (7 - today.getUTCDay()));
  const startWeek = today.toISOString().slice(0, 10);
  return {
    raceGoalId: '',
    goalKind: 'continuous_5k',
    targetDate: shiftWeek(startWeek, 15),
    goalOther: null,
    startLevel: null,
    startModifiers: [],
    startWeek,
    deloadEvery: 0,
    blocks: [],
    weeks: [],
  };
}

/** A placeholder plan for the sheet until the first preview answers. */
export function emptyPlanOf(request: SaveSeasonPlanRequest): SeasonPlan {
  return {
    raceGoalId: request.raceGoalId,
    raceName: request.goalKind === 'other' ? request.goalOther ?? '' : '',
    raceDate: request.targetDate ?? request.startWeek,
    goalKind: request.goalKind ?? null,
    startLevel: request.startLevel ?? null,
    startModifiers: request.startModifiers ?? [],
    startWeek: request.startWeek,
    deloadEvery: request.deloadEvery,
    blocks: [],
    weeks: [],
    status: 'draft',
  } as SeasonPlan;
}

export function sessionLabel(kind: string | null | undefined, other?: string | null): string {
  switch (kind) {
    case 'repetitions': return t('Repetitions');
    case 'intervals': return t('Intervals');
    case 'intervals_5k': return t('Intervals at 5K pace');
    case 'intervals_10k': return t('Intervals at 10K pace');
    case 'tempo_t': return t('Tempo T');
    case 'tempo_15k': return t('Tempo 15K');
    case 'tempo_hm': return t('Tempo HM');
    case 'tempo_m': return t('Tempo M');
    case 'progression': return t('Progression');
    case 'fartlek': return t('Fartlek');
    case 'hills': return t('Hills');
    case 'test': return t('Test');
    case 'runwalk': return t('Run-walk');
    case 'easy': return t('Easy');
    case 'recovery': return t('Recovery');
    case 'strides': return t('Strides');
    case 'long': return t('Long run');
    case 'none': return t('None');
    case 'other': return other?.trim() || t('Other');
    default: return '';
  }
}

/** A block's row: the main kind and whatever takes its turn after it. */
export function sessionWithAlternates(kind: string, alternates: string[] | undefined, other?: string | null): string {
  const main = sessionLabel(kind, other);
  if (!main || !alternates?.length) return main;
  const others = alternates.map((item) => sessionLabel(item, other)).join(', ');
  return t('{session}, alternates with {others}', { session: main, others });
}

/** Adds or removes one kind; the order picked is the order of the turns. */
export function toggleAlternate(alternates: string[] | undefined, kind: string): string[] {
  const list = alternates ?? [];
  return list.includes(kind) ? list.filter((item) => item !== kind) : [...list, kind];
}

/** The long run by its shape and the pace of its fast part: "Fast finish · HM". Old kinds read as the shape they meant. */
export function longRunLabel(
  kind: string | null | undefined,
  other?: string | null,
  raceKm?: number | null,
  pace?: { pace?: string | null; paceOther?: string | null; strides?: boolean | null },
): string {
  return longRunText({ kind, other, pace: pace?.pace, paceOther: pace?.paceOther, strides: Boolean(pace?.strides), raceKm });
}

/** "Fast finish · 5 km at HM": the week's long with its fast km; a shape with no km at a pace keeps its name. */
export function weekLongRunText(plan: SeasonPlan, week: SeasonWeek): string {
  const block = blockOf(plan, week);
  const kind = week.longRun || week.longRunTurn || block?.longRun;
  const { shape, pace } = readShape(kind, week.longRunPace || block?.longRunPace);
  const shown = shapePace(shape, pace, plan.raceDistanceKm);
  const paceOther = block?.longRunPaceOther;
  const strides = shape === 'easy' && !week.deload && Boolean(block?.longRunStrides);
  const name = longRunLabel(kind, block?.longRunOther, plan.raceDistanceKm, { pace: shown, paceOther, strides });
  if (!shown || week.longFastKm == null || week.longFastKm <= 0 || shown === 'every_km' || shown === 'hills') return name;
  return `${longShapeLabel(shape)} · ${t('{km} km at {pace}', { km: shownKm(week.longFastKm), pace: longPaceLabel(shown, paceOther) })}`;
}

export type BlockLongWeek = {
  week: SeasonWeek;
  light: boolean;
  /** The race that takes the long's place this week. */
  race: string | null;
  shape: string | null;
  pace: string | null;
  km: number | null;
  fastKm: number | null;
  /** The block's segments for this week, sized; null when the week runs another shape or the block has none. */
  blockSegments: SeasonLongSegment[] | null;
  /** The week's segments: its own, else the block's. */
  segments: SeasonLongSegment[] | null;
  /** Where the week stands in the block's normal weeks, 0 to 1; null outside them. */
  step: number | null;
};

/**
 * The long run of every week of a block as the block's choices make it, before the server builds them again: the
 * block's fast km spread over its normal weeks as the server's BlockFastKm, a week the coach fixed keeps its own,
 * and a lighter week runs the lighter week's shape.
 */
export function blockLongWeeks(plan: SeasonPlan, block: SeasonBlock): BlockLongWeek[] {
  const rows: BlockLongWeek[] = plan.weeks.filter((week) => week.phase === block.phase).map((week) => {
    const kind = week.longRun || (week.deload ? block.longRunInLightWeek || block.longRun : block.longRun);
    const read = readShape(kind, week.longRunPace || block.longRunPace);
    return {
      week,
      light: week.deload,
      race: week.races.find((race) => race.replacesLong)?.name ?? null,
      shape: read.shape,
      pace: shapePace(read.shape, read.pace, plan.raceDistanceKm),
      km: week.longKm ?? null,
      fastKm: null,
      blockSegments: null,
      segments: null,
      step: null,
    };
  });
  const normal = rows.filter((row) => !row.light && !row.race && hasFastPart(row.shape));
  const from = block.longRunFastKm && block.longRunFastKm > 0 ? block.longRunFastKm : null;
  const to = block.longRunFastKmTo && block.longRunFastKmTo > 0 ? block.longRunFastKmTo : from;
  normal.forEach((row, index) => {
    row.fastKm = from != null && to != null
      ? Math.round(from + (to - from) * (normal.length > 1 ? index / (normal.length - 1) : 1))
      : row.week.longFastKm ?? fallbackFastKm(row.pace, row.km);
  });
  for (const row of rows) {
    if (row.week.sources?.longFastKm === 'coach' && row.week.longFastKm != null) row.fastKm = row.week.longFastKm;
    else if (row.fastKm == null && !row.race && hasFastPart(row.shape)) row.fastKm = fallbackFastKm(row.pace, row.km);
  }
  // The segments, as the server's SeasonLongSegments.ForWeek: a grown one steps across the weeks on the block's shape.
  const blockShape = readShape(block.longRun).shape;
  const onShape = rows.filter((row) => !row.light && !row.race && row.shape === blockShape);
  onShape.forEach((row, index) => { row.step = stepOf(index, onShape.length); });
  for (const row of rows) {
    if (block.longRunSegments?.length && row.shape === blockShape && !row.race) row.blockSegments = sizeSegments(block.longRunSegments, row.km, row.step);
    row.segments = row.week.longRunSegments?.length ? sizeSegments(row.week.longRunSegments, row.km, null) : row.blockSegments;
  }
  return rows;
}

export function blockOf(plan: SeasonPlan, week: SeasonWeek): SeasonBlock | undefined {
  return plan.blocks.find((block) => block.phase === week.phase);
}

/** A session of this week as it reads in the list: nothing for "none", and the taper's sessions are short ones. */
function weekSession(week: SeasonWeek, kind: string | null | undefined, other?: string | null): string {
  if (kind === 'none') return '';
  const label = sessionLabel(kind, other);
  return label && week.phase === 'taper' ? t('{session}, short', { session: label }) : label;
}

/**
 * What this week trains: its own choice, else whose turn it is, else its block's.
 * A race takes the key slot and leaves no second session.
 */
export function weekSessions(plan: SeasonPlan, week: SeasonWeek): { key: string; second: string; longRun: string; keyText: string; secondText: string } {
  const block = blockOf(plan, week);
  const race = week.races.find((item) => item.replacesKeySession);
  const raceLong = week.races.find((item) => item.replacesLong);
  const plainLong = raceLong ? raceLong.name : weekLongRunText(plan, week);
  const longRun = week.halfMarathonKmInLong != null && week.longFastKm == null
    ? t('{long}, {km} km at half marathon pace', { long: plainLong, km: shownKm(week.halfMarathonKmInLong) })
    : plainLong;
  if (race) return { key: race.name, second: '', longRun, keyText: race.name, secondText: '' };
  const keyKind = week.keySessionTurn || block?.keySession;
  // A marathon-pace session the week has no marathon km for was computed as a tempo, so it reads as one.
  const tempoInstead = keyKind === 'tempo_m' && week.keySessionKm != null && week.marathonKmInKey == null;
  const key = week.keySessionCode || weekSession(week, tempoInstead ? 'tempo_t' : keyKind, block?.keySessionOther);
  const strides = week.stridesDay != null && !week.secondSession;
  const second = strides
    ? t('Easy with Strides')
    : weekSession(week, week.secondSession || week.secondSessionTurn || block?.secondSession, block?.secondSessionOther);
  return {
    key,
    second,
    longRun,
    keyText: sessionText(key, week.keySessionKm, week.keySessionDay),
    secondText: sessionText(second, strides ? null : week.secondSessionKm, strides ? week.stridesDay : week.secondSessionDay),
  };
}

/** What a race of the week stands in for. "other" = neither: it comes on top of the week. */
export const RACE_SLOTS = ['key', 'long', 'both', 'other'] as const;
export type RaceSlot = (typeof RACE_SLOTS)[number];

export function raceSlot(race: Pick<SeasonWeekRace, 'replacesKeySession' | 'replacesLong'>): RaceSlot {
  if (race.replacesKeySession && race.replacesLong) return 'both';
  if (race.replacesLong) return 'long';
  return race.replacesKeySession ? 'key' : 'other';
}

export function raceSlotFlags(slot: RaceSlot): { replacesKeySession: boolean; replacesLong: boolean } {
  return { replacesKeySession: slot === 'key' || slot === 'both', replacesLong: slot === 'long' || slot === 'both' };
}

export function raceSlotLabel(slot: RaceSlot): string {
  return slot === 'key' ? t('The key session') : slot === 'long' ? t('The long run') : slot === 'both' ? t('Both') : t('Other');
}

/** The short words on a week: its races and what makes it unusual. */
export function weekTags(week: SeasonWeek): string[] {
  return [
    ...week.races.map((race) => race.name),
    week.repeat ? t('Repeated week') : '',
    week.deload ? t('Lighter') : '',
    week.recovering ? t('Recovery week') : week.postRace ? t('After race') : '',
    week.doubleRunHelps ? t('Double run possible') : '',
  ].filter(Boolean);
}

/**
 * "Tempo T: 8 km, Tuesday": what the formulas gave the session. The label is isolated, or a Latin letter at its end
 * pulls the number after it across in a right-to-left line. 2023-01-01 was a Sunday, so day 0 lands on it.
 */
function sessionText(label: string, km: number | null | undefined, day: number | null | undefined): string {
  if (!label) return '';
  const details = [
    km != null ? `${shownKm(km)} ${t('km')}` : '',
    day != null ? weekdayName(`2023-01-0${day + 1}`) : '',
  ].filter(Boolean).join(', ');
  return details ? `\u2068${label}\u2069: ${details}` : label;
}

export type SeasonPosition =
  | { state: 'before'; week: SeasonWeek }
  | { state: 'during'; week: SeasonWeek }
  | { state: 'after' };

/** Where today falls in the season. Weeks are Sunday to Saturday, so ISO strings compare by day. */
export function seasonPosition(plan: SeasonPlan, todayIso: string): SeasonPosition {
  const first = plan.weeks[0];
  if (!first || todayIso > plan.raceDate) return { state: 'after' };
  if (todayIso < first.weekStart) return { state: 'before', week: first };
  const current = [...plan.weeks].reverse().find((week) => week.weekStart <= todayIso);
  return { state: 'during', week: current ?? first };
}

export type ArcBar = {
  number: number;
  phase: SeasonPhase;
  height: number;
  race: boolean;
  deload: boolean;
  pending: boolean;
  /** Share of the bar that was run, 0 to 1; null = nothing to show yet. */
  fill: number | null;
  status: SeasonWeekStatus | null;
  donePercent: number | null;
};

const ARC_FLAT = 0.7;
const ARC_LIGHT = 0.46;
const ARC_FLOOR = 0.12;

/**
 * The arc's bars. A week with a number is scaled to the biggest week; a week still without one keeps a neutral
 * flat shape (lighter weeks shorter, taper stepping down), never a made-up volume.
 */
export function arcBars(plan: SeasonPlan, progress?: SeasonProgress | null): ArcBar[] {
  const done = progressByWeek(progress);
  // A goal with no race is planned in minutes, so its bars stand for minutes.
  const ladder = isLadder(plan);
  const plannedOf = (week: SeasonWeek) => (ladder ? week.weekMinutes : week.plannedKm) ?? null;
  const doneOf = (week: SeasonWeekProgress) => (ladder ? week.doneMinutes ?? 0 : week.doneKm);
  const peak = Math.max(0, ...plan.weeks.map((week) => plannedOf(week) ?? 0));
  const taper = plan.weeks.filter((week) => week.phase === 'taper');
  return plan.weeks.map((week) => {
    const planned = plannedOf(week);
    const pending = planned == null;
    const race = week.races.length > 0;
    let height = ARC_FLAT;
    if (!pending && peak > 0) height = Math.max(ARC_FLOOR, planned! / peak);
    else if (week.phase === 'taper') height = ARC_FLAT * (1 - (taper.indexOf(week) + 1) / (taper.length + 1));
    else if (week.deload || race) height = ARC_LIGHT;
    const actual = done.get(week.weekStart);
    const started = Boolean(actual && (actual.finished || doneOf(actual) > 0));
    return {
      number: week.number,
      phase: week.phase,
      height,
      race,
      deload: week.deload,
      pending,
      fill: started && !pending && planned! > 0 ? Math.min(1, doneOf(actual!) / planned!) : null,
      status: actual?.status ?? null,
      donePercent: actual?.donePercent ?? null,
    };
  });
}

/** The coach's default for a race distance, if they saved one. */
export function seasonDefaultFor(defaults: readonly SeasonDefault[] | null | undefined, distanceKm: number | null | undefined): SeasonDefault | undefined {
  if (distanceKm == null) return undefined;
  return (defaults ?? []).find((item) => Math.abs(item.distanceKm - distanceKm) < 0.05);
}

/**
 * A plan's blocks with the coach's default laid over them: the session kinds of each block, and the weeks of the
 * specific and taper blocks when the season is long enough to leave a build block. The build weeks are never
 * taken from a default: they are what is left until the race.
 */
export function applySeasonDefault(blocks: readonly SeasonBlock[], value: SeasonDefault): SeasonBlock[] {
  const total = blocks.reduce((sum, block) => sum + block.weeks, 0);
  const wanted = value.blocks.filter((block) => block.phase !== 'build').reduce((sum, block) => sum + block.weeks, 0);
  const fits = wanted > 0 && wanted < total;
  return blocks.map((block) => {
    const from = value.blocks.find((item) => item.phase === block.phase);
    if (!from) return block;
    return {
      ...block,
      weeks: fits && block.phase !== 'build' ? from.weeks : block.weeks,
      keySession: from.keySession || block.keySession,
      secondSession: from.secondSession || block.secondSession,
      longRun: from.longRun || block.longRun,
      keySessionOther: from.keySessionOther ?? null,
      secondSessionOther: from.secondSessionOther ?? null,
      longRunOther: from.longRunOther ?? null,
      keySessionAlternates: from.keySessionAlternates ?? [],
      secondSessionAlternates: from.secondSessionAlternates ?? [],
      longRunInLightWeek: from.longRunInLightWeek ?? null,
    };
  });
}

export type SeasonReviewGroup = {
  phase: SeasonPhase;
  weeks: SeasonWeek[];
  /** The long run most weeks of the block share: said once on the block, and only a week that differs repeats its own. */
  longRun: string;
};

/**
 * The season's weeks as the review shows them: one group per run of weeks in the same block, so what the block
 * holds in common is said once and each week is a single short row.
 */
export function seasonReviewGroups(plan: SeasonPlan): SeasonReviewGroup[] {
  const groups: SeasonReviewGroup[] = [];
  for (const week of plan.weeks) {
    const last = groups[groups.length - 1];
    if (last && last.phase === week.phase) last.weeks.push(week);
    else groups.push({ phase: week.phase, weeks: [week], longRun: '' });
  }
  for (const group of groups) {
    const counts = new Map<string, number>();
    for (const week of group.weeks) {
      const text = weekSessions(plan, week).longRun;
      if (text) counts.set(text, (counts.get(text) ?? 0) + 1);
    }
    group.longRun = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
  }
  return groups;
}

/** Through Tuesday a week that holds nothing can still be approved as a week; later the next one is the one to look at. */
const LAST_DAY_FOR_THIS_WEEK = 2;

export type SeasonNextStep = {
  weekStart: string;
  /** waiting: nothing scheduled in that week yet, the weekly approval is the next step. */
  state: 'waiting' | 'scheduled';
};

/**
 * What comes after an approved season: its weeks become workouts one week at a time, in the weekly approval
 * ("שבוע מוצע"). The week to look at is this week while it is still young and empty, else next week; none once
 * the plan has no such week.
 */
export function seasonNextStep(plan: SeasonPlan, progress: SeasonProgress | null | undefined, todayIso: string): SeasonNextStep | null {
  if (plan.status !== 'approved') return null;
  const today = new Date(`${todayIso}T00:00:00Z`);
  const day = today.getUTCDay();
  today.setUTCDate(today.getUTCDate() - day);
  const current = today.toISOString().slice(0, 10);
  const next = shiftWeek(current, 1);
  const byWeek = progressByWeek(progress);
  const inPlan = (weekStart: string) => plan.weeks.some((week) => week.weekStart === weekStart);
  const scheduled = (weekStart: string) => (byWeek.get(weekStart)?.assignedKm ?? 0) > 0;
  if (inPlan(current) && day <= LAST_DAY_FOR_THIS_WEEK && !scheduled(current)) return { weekStart: current, state: 'waiting' };
  if (!inPlan(next)) return null;
  return { weekStart: next, state: scheduled(next) ? 'scheduled' : 'waiting' };
}

export function progressByWeek(progress?: SeasonProgress | null): Map<string, SeasonWeekProgress> {
  return new Map((progress?.weeks ?? []).map((week) => [week.weekStart, week]));
}

/** The server's distances can carry long fractions: one decimal is what the screens show. */
export function shownKm(value: number | null | undefined): number | null {
  return value == null ? null : Math.round(value * 10) / 10;
}

export function deviationText(deviation: SeasonDeviation, ladder = false): string {
  const reasons = deviation.reasons.map((reason) => {
    if (reason === 'volume') return ladder ? t('Time under the plan') : t('Volume under the plan');
    if (reason === 'long_run') return t('Long run under the plan');
    if (reason === 'sessions') return t('Sessions missed');
    return t('Key session missed');
  });
  return t('{reasons} · weeks {from}–{to}', { reasons: reasons.join(', '), from: deviation.fromWeek, to: deviation.toWeek });
}

/** Status tags are only ever done / not done; a session still ahead has none. */
export function sessionDone(session: SeasonSessionActual): boolean | null {
  if (session.status === 'completed' || session.status === 'partial') return true;
  return session.status === 'missed' ? false : null;
}

/** A training block with no race, in words: what it is, how long, and its last day (raceDate is the day after it). */
export function blockText(plan: Pick<SeasonPlan, 'raceDate' | 'weeks'>): string {
  const last = new Date(`${plan.raceDate}T00:00:00Z`);
  last.setUTCDate(last.getUTCDate() - 1);
  return t('Training block with no race · {count} weeks · until {date}', { count: plan.weeks.length, date: formatMonthDay(last.toISOString().slice(0, 10)) });
}

export function toSaveRequest(plan: SeasonPlan): SaveSeasonPlanRequest {
  return {
    raceGoalId: plan.raceGoalId,
    raceDistanceKm: plan.raceDistanceKm ?? null,
    // A goal with no race keeps its target date where the race date stands, and the coach's words where its name stands.
    goalKind: plan.goalKind ?? null,
    targetDate: plan.goalKind ? plan.raceDate : null,
    goalOther: plan.goalKind === 'other' ? plan.raceName : null,
    startLevel: plan.startLevel ?? null,
    startModifiers: plan.startModifiers ?? [],
    startWeek: plan.startWeek,
    deloadEvery: plan.deloadEvery,
    // A training block with no race keeps its length: the weeks it has.
    noRaceWeeks: plan.noRace ? plan.weeks.length : null,
    // On unless the coach turned it off: a plan drives the weekly goal.
    targetFollowsPlan: plan.targetFollowsPlan ?? true,
    startingWeeklyKm: plan.startingWeeklyKm ?? null,
    startingLongestKm: plan.startingLongestKm ?? null,
    peakWeeklyKm: plan.peakWeeklyKm ?? null,
    peakLongKm: plan.peakLongKm ?? null,
    deloadSizePercent: plan.deloadSizePercent ?? null,
    taperStepsPercent: plan.taperStepsPercent ?? null,
    marathonShareCapPercent: plan.marathonShareCapPercent ?? null,
    longMarathonShareCapPercent: plan.longMarathonShareCapPercent ?? null,
    weeklyRiseCapPercent: plan.weeklyRiseCapPercent ?? null,
    riseCapAfterLightWeekPercent: plan.riseCapAfterLightWeekPercent ?? null,
    blocks: plan.blocks,
    weeks: plan.weeks,
  };
}

/** A new distance means another session table, but a distance that did not change, or the first one set over the coach's own choices, keeps them. */
export function blocksForDistance<T extends { keySession?: string | null }>(blocks: T[], before: number | null, km: number | null): T[] {
  if (km === before) return blocks;
  return before == null && blocks.some((block) => block.keySession) ? blocks : [];
}

const COACH_NUMBERS = [
  'plannedKm', 'longKm', 'marathonKmInLong', 'halfMarathonKmInLong', 'longFastKm',
  'ladderStep', 'sessions', 'weekMinutes', 'longMinutes', 'continuousMinutes',
] as const;

/** What keeps the weeks empty: the coach needs it on the first step, before any review. */
export function missingForNumbers(warnings: SeasonPlanWarning[]): SeasonPlanWarning[] {
  return warnings.filter((warning) => ['no_race_distance', 'no_weekly_target', 'no_easy_pace', 'no_start_level'].includes(warning.code));
}

/** Replaces one week. A number the coach changed is marked as theirs, so it stays visible against computed ones. */
export function applyWeekEdit(weeks: SeasonWeek[], edited: SeasonWeek): SeasonWeek[] {
  return weeks.map((week) => {
    if (week.weekStart !== edited.weekStart) return week;
    const sources = { ...week.sources };
    for (const field of COACH_NUMBERS) {
      if (edited[field] === week[field]) continue;
      if (edited[field] == null) delete sources[field];
      else sources[field] = 'coach';
    }
    // "Repeat the week" is the coach's, both ways: the server only repeats a week the coach marked.
    if (Boolean(edited.repeat) !== Boolean(week.repeat)) sources.repeat = 'coach';
    return {
      ...edited,
      sources,
      deloadByCoach: week.deloadByCoach || edited.deload !== week.deload,
    };
  });
}

/** A typed km value: '' clears it, anything unreadable stays null. */
export function parseKm(value: string): number | null {
  const trimmed = value.trim().replace(',', '.');
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

export function kmText(value: number | null | undefined): string {
  return value == null ? '' : String(value);
}

/** "8/11 – 14/11", Sunday to Saturday. */
export function weekDates(weekStart: string): string {
  const end = new Date(`${weekStart}T00:00:00Z`);
  end.setUTCDate(end.getUTCDate() + 6);
  return `${formatMonthDay(weekStart)} – ${formatMonthDay(end.toISOString().slice(0, 10))}`;
}

/** Moves a Sunday by whole weeks. */
export function shiftWeek(weekStart: string, weeks: number): string {
  const date = new Date(`${weekStart}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + weeks * 7);
  return date.toISOString().slice(0, 10);
}

export function warningText(warning: SeasonPlanWarning): string {
  switch (warning.code) {
    case 'numbers_pending':
      return tn(warning.count ?? 0, 'One week is still without numbers', '{count} weeks are still without numbers');
    case 'no_weekly_target':
      return t('Set a peak volume for the plan to compute the weeks');
    case 'no_easy_pace':
      return t('Set an easy pace for the athlete to compute the weeks');
    case 'no_race_distance':
      return t('Set the race distance to compute the weeks');
    case 'no_run_days':
      return t('Every day of the week is a rest day for the athlete, so the weeks cannot be computed');
    case 'peak_not_reached':
      return t('The season reaches {km} km a week, below the peak volume', { km: warning.count ?? '' });
    case 'peak_long_not_reached':
      return t('The longest run of the season reaches {km} km, below the peak long run', { km: warning.count ?? '' });
    case 'volume_low_for_distance':
      return t('The peak volume is low for this distance: the long run stays under {km} km. A higher peak long run can be typed by hand', { km: warning.count ?? '' });
    case 'block_no_key_session':
      return t('A block starting in week {week} has no key session', { week: warning.weekNumber ?? '' });
    case 'race_in_taper':
      return t('{race} falls inside the taper, in week {week}', { race: warning.raceName ?? '', week: warning.weekNumber ?? '' });
    case 'races_under_week':
      return t('{race} and {other} are less than a week apart', { race: warning.raceName ?? '', other: warning.otherRaceName ?? '' });
    case 'race_in_sent_week':
      return t('{race} falls in week {week}, which was already sent', { race: warning.raceName ?? '', week: warning.weekNumber ?? '' });
    case 'blocks_shortened':
      return tn(warning.count ?? 0, 'Fewer weeks than the source plan: the specific block is one week', 'Fewer weeks than the source plan: the specific block is {count} weeks');
    case 'other_distance':
      return t("Another race distance than the source plan's: the sessions are the source's, worth checking");
    case 'rules_updated':
      return t('This plan was computed by the earlier rules and stays as you approved it. Update it from the season card to compute it by the current ones');
    case 'no_start_level':
      return t('Choose an opening level to lay out the ladder');
    case 'ladder_not_reached':
      return t('By the target date the ladder reaches step {step} of 12, not 30 minutes non-stop. A later date fits, or the goal run with walk breaks', { step: warning.count ?? '' });
    case 'ladder_ends_early':
      return tn(warning.count ?? 0, 'The ladder ends a week before the target date, which consolidates', 'The ladder ends {count} weeks before the target date, which consolidate');
    case 'sessions_back_to_back':
      return t('From week {week}, four sessions leave two of them on days in a row. The ladder needs a rest day between sessions', { week: warning.weekNumber ?? '' });
    default:
      return '';
  }
}
