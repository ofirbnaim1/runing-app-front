// Pure data for the coach's per-athlete progress table (the "Performance" tab): every run of the period with
// its main part (work reps only, no warm-up, cool-down, rests or Strides) and the whole run, grouped by week,
// the main-part pace per type week by week, and one verdict on the paces. No React: runs under `node --test`.
import type { WorkoutComparisonMainSetDto } from '../api/contracts';
import type { CoachRun, CoachWindow } from './coachTrends.ts';
import type { ProgressPlan } from './progressPeriods.ts';
import { getRunOrigin } from './runningActivities.ts';
import { addDaysToKey, getRunDay } from './weeklySummary.ts';
import { classifyWorkoutKind } from './workoutKinds.ts';

/** The chips of the table, in the Library's wording: tempo, intervals, long, easy, unplanned (and the rest). */
export type ProgressKind = 'tempo' | 'intervals' | 'long' | 'easy' | 'unplanned' | 'other';
/** The type chips, in order; "other" shows only when the period has such a run. */
export const PROGRESS_KINDS: readonly ProgressKind[] = ['tempo', 'intervals', 'long', 'easy', 'unplanned', 'other'];
/** The types the table shows: several at once; the table opens with every type on. */
export type ProgressFilter = ReadonlySet<ProgressKind>;
export const ALL_PROGRESS_KINDS: ProgressFilter = new Set(PROGRESS_KINDS);

/** The kinds whose pace is followed over time (the chart lines and the verdict). */
export const PACE_KINDS = ['tempo', 'intervals', 'long'] as const;
export type PaceKind = (typeof PACE_KINDS)[number];

/** A main part this close to the whole run is the run itself (a continuous run): the table shows "—". */
export const MAIN_SAME_AS_RUN_SHARE = 0.9;
/** Fewer sessions of a type than this, and the type says nothing about a trend. */
export const MIN_SESSIONS_FOR_TREND = 3;
/** A pace change smaller than this (s/km) is never a change, whatever the athlete's spread. */
const MIN_PACE_CHANGE = 3;

export type ProgressPart = { km: number; paceSeconds: number | null; hr: number | null };

export type ProgressRow = {
  activityId: string;
  day: string;
  name: string;
  kind: ProgressKind;
  total: ProgressPart;
  /** The main part, or null when the run has none or it is the whole run. */
  main: (ProgressPart & { reps: number }) | null;
  /** The reps run without the rests ("10×1K"); a fartlek that alternates shows its parts ("6×(3m/2m)"). */
  structure: string | null;
};

export type ProgressWeek = { weekStart: string; end: string; rows: ProgressRow[]; km: number; isCurrent: boolean };

const PLAN_TYPE_KIND: Record<string, ProgressKind> = {
  tempo: 'tempo',
  progression: 'tempo',
  intervals: 'intervals',
  repetitions: 'intervals',
  fartlek: 'intervals',
  hills: 'intervals',
  test: 'intervals',
  long: 'long',
  easy: 'easy',
  recovery: 'easy',
  runwalk: 'easy',
  strides: 'easy',
};

type KindPlan = Pick<ProgressPlan, 'assignedWorkoutId' | 'title'> & { workoutType?: string | null };

/** The run's type: its plan's Library type first, then its name; a run with no plan is "unplanned". */
export function progressKindOf(run: CoachRun, plan: KindPlan | undefined): ProgressKind {
  const planned = getRunOrigin({
    source: run.source ?? null,
    isPlanned: run.isPlanned ?? false,
    plannedWorkoutKey: run.plannedWorkoutKey ?? null,
    assignedWorkoutId: run.assignedWorkoutId ?? null,
  } as Parameters<typeof getRunOrigin>[0]) === 'planned';
  if (!planned) return 'unplanned';
  const byType = plan?.workoutType ? PLAN_TYPE_KIND[plan.workoutType.toLowerCase()] : undefined;
  if (byType) return byType;
  switch (classifyWorkoutKind(plan?.title || run.workoutName)) {
    case 'threshold':
      return 'tempo';
    case 'intervals':
      return 'intervals';
    case 'long':
      return 'long';
    case 'easy':
      return 'easy';
    default:
      return 'other';
  }
}

function positive(value: number | null | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
}

/** Runs of the window, newest first, each with its whole run and its main part. */
export function buildProgressRows(input: {
  runs: ReadonlyArray<CoachRun>;
  plans: ReadonlyArray<KindPlan>;
  mainParts: ReadonlyMap<string, WorkoutComparisonMainSetDto>;
  window: Pick<CoachWindow, 'start' | 'end'>;
}): ProgressRow[] {
  const planById = new Map(input.plans.filter((plan) => plan.assignedWorkoutId).map((plan) => [plan.assignedWorkoutId as string, plan] as const));
  const seen = new Set<string>();
  const rows: ProgressRow[] = [];
  for (const run of input.runs) {
    const day = getRunDay(run);
    if (!day || day < input.window.start || day > input.window.end) continue;
    if (run.activityId) {
      if (seen.has(run.activityId)) continue;
      seen.add(run.activityId);
    }
    const km = positive(run.totalDistanceKm);
    const seconds = positive(run.totalTimeSeconds);
    const plan = run.assignedWorkoutId ? planById.get(run.assignedWorkoutId) : undefined;
    const set = run.activityId ? input.mainParts.get(run.activityId) : undefined;
    const showMain = set && set.distanceKm > 0 && (km <= 0 || set.distanceKm < km * MAIN_SAME_AS_RUN_SHARE);
    rows.push({
      activityId: run.activityId,
      day,
      name: (plan?.title || run.workoutName || '').trim(),
      kind: progressKindOf(run, plan),
      total: { km, paceSeconds: km > 0 && seconds > 0 ? seconds / km : null, hr: positive(run.avgHr) || null },
      main: showMain
        ? { km: set.distanceKm, paceSeconds: positive(set.paceSeconds) || null, hr: positive(set.avgHr) || null, reps: set.repCount }
        : null,
      structure: showMain ? structureOf(set, plan?.workoutType, plan?.title || run.workoutName) : null,
    });
  }
  return rows.sort((a, b) => b.day.localeCompare(a.day));
}

/**
 * What the reps were, without the rests: "10×1K". A fartlek that alternates fast and easy (3m/2m) shows both parts,
 * since there the easy part is part of the work: "6×(3m/2m)" (owner, 2026-12-02).
 */
export function structureOf(set: WorkoutComparisonMainSetDto | undefined, workoutType: string | null | undefined, name: string | null | undefined): string | null {
  if (!set) return null;
  const fartlek = (workoutType ?? '').toLowerCase() === 'fartlek' || /^\s*FRTK\b/i.test(name ?? '');
  return (fartlek && set.alternatingStructure?.trim()) || set.structure?.trim() || null;
}

export function matchesFilter(row: ProgressRow, filter: ProgressFilter): boolean {
  return filter.has(row.kind);
}

/**
 * A chip tap: a type that is on goes off and the rest stay; "*" (the clear chip) turns every type off, or, when
 * none is on, every type back on.
 */
export function toggleProgressKind(filter: ProgressFilter, kind: ProgressKind | '*'): ProgressFilter {
  if (kind === '*') return filter.size > 0 ? new Set() : ALL_PROGRESS_KINDS;
  const next = new Set(filter);
  if (next.has(kind)) next.delete(kind);
  else next.add(kind);
  return next;
}

/** The weeks of the window, newest first; every week is listed, also one without runs. */
export function groupProgressWeeks(rows: ReadonlyArray<ProgressRow>, window: Pick<CoachWindow, 'start' | 'weeks'>, today: string): ProgressWeek[] {
  const weeks: ProgressWeek[] = [];
  for (let index = window.weeks - 1; index >= 0; index -= 1) {
    const weekStart = addDaysToKey(window.start, 7 * index);
    const end = addDaysToKey(weekStart, 6);
    const inWeek = rows.filter((row) => row.day >= weekStart && row.day <= end);
    weeks.push({
      weekStart,
      end,
      rows: inWeek,
      km: Math.round(inWeek.reduce((sum, row) => sum + row.total.km, 0) * 10) / 10,
      isCurrent: today >= weekStart && today <= end,
    });
  }
  return weeks;
}

/** The pace followed for a type: the main part of quality sessions, the whole run of a long run without one. */
export function trendPace(row: ProgressRow): number | null {
  if (row.kind === 'long') return row.main?.paceSeconds ?? row.total.paceSeconds;
  if (row.kind === 'tempo' || row.kind === 'intervals') return row.main?.paceSeconds ?? null;
  return null;
}

/** The main-part pace of each type, week by week, oldest week first (the chart reads left to right). */
export function paceSeriesByWeek(rows: ReadonlyArray<ProgressRow>, window: Pick<CoachWindow, 'start' | 'weeks'>): Record<PaceKind, Array<number | null>> {
  const out = { tempo: [], intervals: [], long: [] } as Record<PaceKind, Array<number | null>>;
  for (let index = 0; index < window.weeks; index += 1) {
    const weekStart = addDaysToKey(window.start, 7 * index);
    const end = addDaysToKey(weekStart, 6);
    for (const kind of PACE_KINDS) {
      const paces = rows.filter((row) => row.kind === kind && row.day >= weekStart && row.day <= end).map(trendPace).filter((pace): pace is number => pace !== null);
      out[kind].push(paces.length > 0 ? Math.round(paces.reduce((sum, pace) => sum + pace, 0) / paces.length) : null);
    }
  }
  return out;
}

export type KindTrend = {
  kind: PaceKind;
  sessions: number;
  /** Average pace of the first and of the last sessions, s/km. */
  firstPace: number;
  lastPace: number;
  /** Last minus first: negative is faster. */
  change: number;
  /** The athlete's own normal spread between two sessions of the type in a row, s/km. */
  spread: number;
  direction: 'faster' | 'slower' | 'same';
};

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/**
 * The pace trend of one type, or null with fewer than 3 sessions. A change counts only when it is bigger than
 * the athlete's own normal spread between sessions of the type (no fixed percentages): first sessions against last.
 */
export function kindTrend(rows: ReadonlyArray<ProgressRow>, kind: PaceKind): KindTrend | null {
  const paces = rows
    .filter((row) => row.kind === kind)
    .map((row) => ({ day: row.day, pace: trendPace(row) }))
    .filter((item): item is { day: string; pace: number } => item.pace !== null)
    .sort((a, b) => a.day.localeCompare(b.day))
    .map((item) => item.pace);
  if (paces.length < MIN_SESSIONS_FOR_TREND) return null;
  const take = paces.length >= 4 ? 2 : 1;
  const average = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
  const firstPace = Math.round(average(paces.slice(0, take)));
  const lastPace = Math.round(average(paces.slice(-take)));
  const change = lastPace - firstPace;
  const spread = Math.round(median(paces.slice(1).map((pace, index) => Math.abs(pace - paces[index]))));
  const threshold = Math.max(MIN_PACE_CHANGE, spread);
  const direction = Math.abs(change) <= threshold ? 'same' : change < 0 ? 'faster' : 'slower';
  return { kind, sessions: paces.length, firstPace, lastPace, change, spread, direction };
}

export type ProgressVerdict = {
  level: 'progress' | 'steady' | 'attention' | 'notEnough';
  trends: KindTrend[];
};

/** One verdict on the paces: slower in any type needs attention, faster in one is progress, else steady. */
export function buildProgressVerdict(rows: ReadonlyArray<ProgressRow>): ProgressVerdict {
  const trends = PACE_KINDS.map((kind) => kindTrend(rows, kind)).filter((trend): trend is KindTrend => trend !== null);
  if (trends.length === 0) return { level: 'notEnough', trends };
  if (trends.some((trend) => trend.direction === 'slower')) return { level: 'attention', trends };
  if (trends.some((trend) => trend.direction === 'faster')) return { level: 'progress', trends };
  return { level: 'steady', trends };
}

/** The runs worth asking the server about: planned runs only (an unplanned run has no steps). */
export function mainPartCandidates(runs: ReadonlyArray<CoachRun>, from: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const sorted = [...runs].sort((a, b) => (getRunDay(b) || '').localeCompare(getRunDay(a) || ''));
  for (const run of sorted) {
    const day = getRunDay(run);
    if (!run.activityId || seen.has(run.activityId) || !day || day < from) continue;
    if (!(run.isPlanned || run.plannedWorkoutKey || run.assignedWorkoutId)) continue;
    seen.add(run.activityId);
    out.push(run.activityId);
  }
  return out;
}
