// Pure data for the coach's "Performance" tab on the athlete page: one period selector (a week, or the last 1 / 2 /
// 3 / 4 months as 5 / 9 / 13 / 17 weeks ending with this week) drives every card — the hero, weekly volume against
// the plan, cumulative km against the period before, the quality workouts not done, and the signals.
// No React, so it runs under `node --test`. Weeks start on Sunday, as everywhere else.
import type { AssignedWorkout } from '../api/planning-contracts';
import { readExecutionStatus } from '../api/execution-status.ts';
import {
  adherenceBetween,
  daysBetween,
  paceKindOf,
  plannedKmBetween,
  type Adherence,
  type ProgressPlan,
  type ProgressRun,
} from './progressPeriods.ts';
import { getRunOrigin } from './runningActivities.ts';
import { classifyWorkoutKind, isKeyWorkout } from './workoutKinds.ts';
import { addDaysToKey, getRunDay, getWeekStartKey, toDayKeyFromApi } from './weeklySummary.ts';

export const COACH_PERIODS = ['week', '1', '2', '3', '4'] as const;
export type CoachPeriod = (typeof COACH_PERIODS)[number];
export const DEFAULT_COACH_PERIOD: CoachPeriod = 'week';

/** Weeks shown for each period: a month is the last 5 weeks, up to 4 months = 17 weeks (with this week). */
export const COACH_PERIOD_WEEKS: Record<CoachPeriod, number> = { week: 1, '1': 5, '2': 9, '3': 13, '4': 17 };

/** The most weeks any period needs, with the period before it: what the screen asks the server for. */
export const COACH_TRENDS_MAX_WEEKS = COACH_PERIOD_WEEKS['4'];

/** Share of the average a closed week may stray and still count as steady. */
export const STEADY_BAND = 0.2;
/** A week this much above the 4 weeks before it is a volume jump (the 10% rule, with room for noise). */
export const JUMP_SHARE = 0.3;
/** Easy runs above this share of max heart rate count as too fast (the club's easy ceiling, 2026-11-21). */
export const EASY_HR_SHARE = 0.7;

export type CoachRun = ProgressRun & {
  complianceScore?: number | null;
  athleteFeedback?: { rpe?: number | null } | null;
};

export type CoachWindow = {
  period: CoachPeriod;
  weeks: number;
  /** First day (a Sunday) and last day (a Saturday) of the period. */
  start: string;
  end: string;
  /** The last day counted: today, or the end of a past week. */
  last: string;
  prevStart: string;
  prevEnd: string;
  /** The period before up to the same point as `last`. */
  prevLast: string;
};

/** The window of a period; `weekStart` picks the shown week for "week" (default: this week). */
export function coachWindow(period: CoachPeriod, today: string, weekStart?: string): CoachWindow {
  const weeks = COACH_PERIOD_WEEKS[period];
  const thisWeek = getWeekStartKey(today);
  const lastWeek = period === 'week' && weekStart && weekStart <= thisWeek ? getWeekStartKey(weekStart) : thisWeek;
  const start = addDaysToKey(lastWeek, -7 * (weeks - 1));
  const end = addDaysToKey(lastWeek, 6);
  const last = end < today ? end : today;
  const prevStart = addDaysToKey(start, -7 * weeks);
  const prevEnd = addDaysToKey(start, -1);
  return { period, weeks, start, end, last, prevStart, prevEnd, prevLast: addDaysToKey(last, -7 * weeks) };
}

/** The athlete's first saved run day ('' when there is none). */
export function firstRunDay(runs: ReadonlyArray<ProgressRun>): string {
  return datedRuns(runs)[0]?.day ?? '';
}

/**
 * Does the saved history reach back to the start of the period? A month range that starts before the
 * first saved run would show the same numbers as a shorter one, so the screen says there is not enough
 * data instead. The first week of the range counts as covered; the week, and an athlete with no runs, always are.
 */
export function periodCovered(period: CoachPeriod, firstDay: string, today: string): boolean {
  if (period === 'week' || !firstDay) return true;
  return firstDay <= addDaysToKey(coachWindow(period, today).start, 6);
}

/** The longest period the history fully covers (the week when no month range is). */
export function longestCoveredPeriod(firstDay: string, today: string): CoachPeriod {
  return [...COACH_PERIODS].reverse().find((period) => periodCovered(period, firstDay, today)) ?? 'week';
}

/** A coach assignment in the shape the Progress helpers read. */
export function toProgressPlan(item: AssignedWorkout): ProgressPlan & { code?: string; workoutType?: string } {
  return {
    id: item.assignedWorkoutId,
    type: 'planned',
    title: item.name,
    scheduledDate: item.scheduledDate,
    assignedWorkoutId: item.assignedWorkoutId,
    distanceMeters: item.estimatedDistanceMeters ?? null,
    isKeySession: item.isKeySession,
    executionStatus: item.executionStatus ?? null,
    status: item.status,
    code: item.code,
    workoutType: item.workoutType,
  } as ProgressPlan & { code?: string; workoutType?: string };
}

function positive(value: number | null | undefined) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
}

function round1(value: number) {
  return Math.round(value * 10) / 10;
}

function mean(values: number[]) {
  return values.length > 0 ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
}

type Dated = Array<{ run: CoachRun; day: string }>;

/** Unique runs by activity id, each with its local day, oldest first. */
function datedRuns<T extends ProgressRun>(runs: ReadonlyArray<T>) {
  const seen = new Set<string>();
  const out: Array<{ run: T; day: string }> = [];
  for (const run of runs) {
    if (run.activityId) {
      if (seen.has(run.activityId)) continue;
      seen.add(run.activityId);
    }
    const day = getRunDay(run);
    if (day) out.push({ run, day });
  }
  return out.sort((a, b) => a.day.localeCompare(b.day));
}

function isPlanned(run: ProgressRun) {
  return getRunOrigin({
    source: run.source ?? null,
    isPlanned: run.isPlanned ?? false,
    plannedWorkoutKey: run.plannedWorkoutKey ?? null,
    assignedWorkoutId: run.assignedWorkoutId ?? null,
  } as Parameters<typeof getRunOrigin>[0]) === 'planned';
}

export type TrendWeek = {
  weekStart: string;
  end: string;
  plannedKm: number;
  plannedDoneKm: number;
  unplannedKm: number;
  totalKm: number;
  runs: number;
  isCurrent: boolean;
};

function weekBuckets(runs: Dated, plans: ReadonlyArray<ProgressPlan>, start: string, weeks: number, today: string): TrendWeek[] {
  return Array.from({ length: weeks }, (_, index) => {
    const weekStart = addDaysToKey(start, 7 * index);
    const end = addDaysToKey(weekStart, 6);
    let plannedDoneKm = 0;
    let unplannedKm = 0;
    let count = 0;
    for (const { run, day } of runs) {
      if (day < weekStart || day > end) continue;
      const km = positive(run.totalDistanceKm);
      if (isPlanned(run)) plannedDoneKm += km;
      else unplannedKm += km;
      count += 1;
    }
    return {
      weekStart,
      end,
      plannedKm: plannedKmBetween(plans, weekStart, end),
      plannedDoneKm: round1(plannedDoneKm),
      unplannedKm: round1(unplannedKm),
      totalKm: round1(plannedDoneKm + unplannedKm),
      runs: count,
      isCurrent: weekStart <= today && today <= end,
    };
  });
}

export type MissedQuality = { id: string; date: string; name: string; code: string };

export type SignalTone = 'warn' | 'good' | 'calm';

export type TrendSignal =
  | { kind: 'jump'; tone: SignalTone; percent: number; weekStart: string; km: number; baseKm: number; unplannedKm: number }
  | { kind: 'easyFast'; tone: SignalTone; over: number; total: number; ceiling: number }
  | { kind: 'easyEffort'; tone: SignalTone; before: number; now: number }
  | { kind: 'qualityScore'; tone: SignalTone; before: number; now: number }
  | { kind: 'longRun'; tone: SignalTone; first: number; last: number }
  | { kind: 'gap'; tone: SignalTone; days: number; from: string; to: string; lastRun: string | null };

export type CoachTrends = {
  window: CoachWindow;
  weeks: TrendWeek[];
  /** Weekly km of the period right before, the same number of weeks. */
  previousWeeks: number[];
  doneKm: number;
  runs: number;
  /** The period before, up to the same point; null before the athlete's first run. */
  previousKm: number | null;
  deltaKm: number | null;
  deltaPercent: number | null;
  /** Planned km due by the last day (today for the current period). */
  plannedKm: number;
  /** Average km of the closed weeks since the first run; null with none. */
  averageKm: number | null;
  steadyWeeks: number;
  closedWeeks: number;
  peakKm: number;
  adherence: Adherence;
  quality: Adherence;
  missed: MissedQuality[];
  /** Running km totals: by day for a week (7 slots), by week for longer periods. */
  cumulative: { unit: 'day' | 'week'; keys: string[]; current: number[]; previous: number[] };
  signals: TrendSignal[];
};

type Input = {
  period: CoachPeriod;
  runs: ReadonlyArray<CoachRun>;
  plans: ReadonlyArray<ProgressPlan & { code?: string }>;
  today: string;
  /** The week shown by the week card, for "week". */
  weekStart?: string;
  maxHr?: number | null;
};

const TONE_ORDER: Record<SignalTone, number> = { warn: 0, good: 1, calm: 2 };

export function buildCoachTrends({ period, runs, plans, today, weekStart, maxHr }: Input): CoachTrends {
  const window = coachWindow(period, today, weekStart);
  const dated = datedRuns(runs);
  const weeks = weekBuckets(dated, plans, window.start, window.weeks, today);
  const previousWeeks = weekBuckets(dated, plans, window.prevStart, window.weeks, today).map((week) => week.totalKm);

  const inRange = (from: string, to: string) => dated.filter(({ day }) => day >= from && day <= to);
  const current = inRange(window.start, window.last);
  const doneKm = round1(current.reduce((sum, { run }) => sum + positive(run.totalDistanceKm), 0));
  const firstDay = dated[0]?.day ?? '';
  const hasHistory = Boolean(firstDay) && firstDay <= window.prevEnd;
  const previousKm = hasHistory ? round1(inRange(window.prevStart, window.prevLast).reduce((sum, { run }) => sum + positive(run.totalDistanceKm), 0)) : null;
  const deltaKm = previousKm === null ? null : round1(doneKm - previousKm);
  const deltaPercent = previousKm ? Math.round(((doneKm - previousKm) / previousKm) * 100) : null;

  const closed = weeks.filter((week) => week.end < today && (!firstDay || week.end >= firstDay));
  const averageKm = closed.length > 0 ? round1(closed.reduce((sum, week) => sum + week.totalKm, 0) / closed.length) : null;
  const steadyWeeks = averageKm ? closed.filter((week) => Math.abs(week.totalKm - averageKm) <= averageKm * STEADY_BAND).length : 0;

  const missed: MissedQuality[] = plans
    .filter((plan) => plan.assignedWorkoutId && isKeyWorkout(plan) && readExecutionStatus(plan) === 'missed')
    .map((plan) => ({ plan, day: toDayKeyFromApi(plan.scheduledDate) }))
    .filter(({ day }) => day && day >= window.start && day <= window.last)
    .map(({ plan, day }) => ({ id: plan.assignedWorkoutId as string, date: day as string, name: plan.title || '', code: plan.code || '' }))
    .sort((a, b) => b.date.localeCompare(a.date));

  const signals = buildSignals({ window, weeks, dated, plans, today, maxHr });
  const cumulative = buildCumulativeSeries(window, weeks, previousWeeks, dated);

  return {
    window,
    weeks,
    previousWeeks,
    doneKm,
    runs: current.length,
    previousKm,
    deltaKm,
    deltaPercent,
    plannedKm: plannedKmBetween(plans, window.start, window.last),
    averageKm,
    steadyWeeks,
    closedWeeks: closed.length,
    peakKm: weeks.reduce((top, week) => Math.max(top, week.totalKm), 0),
    adherence: adherenceBetween(plans, window.start, window.last, () => true, today),
    quality: adherenceBetween(plans, window.start, window.last, isKeyWorkout, today),
    missed,
    cumulative,
    signals,
  };
}

function runningTotal(values: number[]) {
  let sum = 0;
  return values.map((value) => round1((sum += value)));
}

function buildCumulativeSeries(window: CoachWindow, weeks: TrendWeek[], previousWeeks: number[], dated: Dated): CoachTrends['cumulative'] {
  if (window.weeks === 1) {
    const keys = Array.from({ length: 7 }, (_, index) => addDaysToKey(window.start, index));
    const kmOn = (day: string) => dated.filter((item) => item.day === day).reduce((sum, { run }) => sum + positive(run.totalDistanceKm), 0);
    const shown = keys.filter((day) => day <= window.last);
    return {
      unit: 'day',
      keys,
      current: runningTotal(shown.map(kmOn)),
      previous: runningTotal(keys.map((day) => kmOn(addDaysToKey(day, -7)))),
    };
  }
  const shown = weeks.filter((week) => week.weekStart <= window.last);
  return {
    unit: 'week',
    keys: weeks.map((week) => week.weekStart),
    current: runningTotal(shown.map((week) => week.totalKm)),
    previous: runningTotal(previousWeeks),
  };
}

/** An easy run by its plan or name, else by its zones (most time in zones 1–2). */
function isEasyRun(run: ProgressRun) {
  if (classifyWorkoutKind(run.workoutName) === 'easy') return true;
  return paceKindOf(run) === 'easy';
}

function buildSignals({ window, weeks, dated, plans, today, maxHr }: {
  window: CoachWindow;
  weeks: TrendWeek[];
  dated: Dated;
  plans: ReadonlyArray<ProgressPlan>;
  today: string;
  maxHr?: number | null;
}): TrendSignal[] {
  const out: TrendSignal[] = [];
  const inRange = (from: string, to: string) => dated.filter(({ day }) => day >= from && day <= to);
  const kmOfWeek = (start: string) => inRange(start, addDaysToKey(start, 6)).reduce((sum, { run }) => sum + positive(run.totalDistanceKm), 0);
  const current = inRange(window.start, window.last);

  // Volume jump: the week furthest above the average of the 4 weeks before it.
  let jump: Extract<TrendSignal, { kind: 'jump' }> | null = null;
  for (const week of weeks) {
    if (week.weekStart > today) continue;
    const before = [1, 2, 3, 4].map((back) => kmOfWeek(addDaysToKey(week.weekStart, -7 * back)));
    const base = mean(before) ?? 0;
    if (base < 5) continue;
    const percent = Math.round(((week.totalKm - base) / base) * 100);
    // The open week counts only once it is already a jump: part of a week says nothing about steadiness.
    if (week.isCurrent && percent < JUMP_SHARE * 100) continue;
    if (!jump || percent > jump.percent) {
      jump = { kind: 'jump', tone: percent >= JUMP_SHARE * 100 ? 'warn' : 'good', percent, weekStart: week.weekStart, km: week.totalKm, baseKm: Math.round(base), unplannedKm: week.unplannedKm };
    }
  }
  if (jump) out.push(jump);

  // Easy runs above the easy heart-rate ceiling.
  const ceiling = maxHr && maxHr > 100 ? Math.round(maxHr * EASY_HR_SHARE) : null;
  if (ceiling) {
    const easy = current.filter(({ run }) => isEasyRun(run) && positive(run.avgHr) > 0);
    if (easy.length > 0) {
      const over = easy.filter(({ run }) => run.avgHr > ceiling).length;
      out.push({ kind: 'easyFast', tone: over >= 2 && over / easy.length >= 0.2 ? 'warn' : 'good', over, total: easy.length, ceiling });
    }
  }

  // "How was it?" on easy runs: the period against the one before.
  const rpeOf = (from: string, to: string) => mean(inRange(from, to)
    .filter(({ run }) => isEasyRun(run) && positive(run.athleteFeedback?.rpe ?? null) > 0)
    .map(({ run }) => run.athleteFeedback?.rpe as number));
  const rpeNow = rpeOf(window.start, window.last);
  const rpeBefore = rpeOf(window.prevStart, window.prevLast);
  if (rpeNow !== null && rpeBefore !== null) {
    const now = round1(rpeNow);
    const before = round1(rpeBefore);
    out.push({ kind: 'easyEffort', tone: now - before >= 1 ? 'warn' : now <= before ? 'good' : 'calm', before, now });
  }

  // Execution score of the quality workouts: the period against the one before.
  const planById = new Map(plans.map((plan) => [plan.assignedWorkoutId, plan] as const));
  const scoreOf = (from: string, to: string) => mean(inRange(from, to)
    .filter(({ run }) => {
      const plan = run.assignedWorkoutId ? planById.get(run.assignedWorkoutId) : undefined;
      return plan ? isKeyWorkout(plan) : false;
    })
    .map(({ run }) => run.complianceScore)
    .filter((score): score is number => typeof score === 'number' && Number.isFinite(score))
    .map((score) => score * 100));
  const scoreNow = scoreOf(window.start, window.last);
  const scoreBefore = scoreOf(window.prevStart, window.prevLast);
  if (scoreNow !== null && scoreBefore !== null) {
    const now = Math.round(scoreNow);
    const before = Math.round(scoreBefore);
    out.push({ kind: 'qualityScore', tone: now - before <= -5 ? 'warn' : now >= before ? 'good' : 'calm', before, now });
  }

  // The longest run: the first week with runs against the last closed one (a single week: against the week before).
  const longest = (from: string, to: string) => inRange(from, to).reduce((top, { run }) => Math.max(top, positive(run.totalDistanceKm)), 0);
  const withRuns = weeks.filter((week) => week.runs > 0 && (window.weeks === 1 || !week.isCurrent));
  const firstLong = window.weeks === 1 ? longest(window.prevStart, window.prevEnd) : withRuns.length >= 2 ? longest(withRuns[0].weekStart, withRuns[0].end) : 0;
  const lastLong = withRuns.length > 0 ? longest(withRuns[withRuns.length - 1].weekStart, withRuns[withRuns.length - 1].end) : 0;
  if (firstLong > 0 && lastLong > 0) {
    out.push({ kind: 'longRun', tone: 'calm', first: round1(firstLong), last: round1(lastLong) });
  }

  // The longest stretch of days without a run in the period, up to today.
  const days = current.map(({ day }) => day);
  let gap = { days: 0, from: '', to: '' };
  let cursor = window.start;
  const lastRunBefore = inRange('0000-01-01', addDaysToKey(window.start, -1)).at(-1)?.day ?? null;
  if (lastRunBefore) cursor = addDaysToKey(lastRunBefore, 1) > window.start ? addDaysToKey(lastRunBefore, 1) : window.start;
  for (const day of [...new Set(days)]) {
    const length = daysBetween(cursor, day);
    if (length > gap.days) gap = { days: length, from: cursor, to: addDaysToKey(day, -1) };
    cursor = addDaysToKey(day, 1);
  }
  const tail = daysBetween(cursor, window.last) + 1;
  if (tail > gap.days) gap = { days: tail, from: cursor, to: window.last };
  if (gap.days > 0 && (days.length > 0 || lastRunBefore)) {
    out.push({ kind: 'gap', tone: gap.days >= 7 ? 'warn' : 'calm', days: gap.days, from: gap.from, to: gap.to, lastRun: dated.filter(({ day }) => day <= window.last).at(-1)?.day ?? null });
  }

  return out.sort((a, b) => TONE_ORDER[a.tone] - TONE_ORDER[b.tone]);
}

/** Training-load weeks and fitness days inside the window. */
export function inWindow<T>(items: ReadonlyArray<T> | null | undefined, keyOf: (item: T) => string, window: CoachWindow): T[] {
  return (items ?? []).filter((item) => {
    const key = toDayKeyFromApi(keyOf(item));
    return Boolean(key) && (key as string) >= window.start && (key as string) <= window.end;
  });
}
