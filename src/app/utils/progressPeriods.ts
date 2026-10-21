// Pure data for the Progress screen: the chosen period (week, month, 3 months, half year, year) against the
// period before it, volume against the plan, pace trend by kind of run, intensity split from heart-rate zones,
// and the pair of similar runs offered for comparison. No React, so it runs under `node --test`.
//
// Weeks start on Sunday (as in weeklySummary). Calendar periods (week, month, year) compare "to date" with the
// same point of the previous one; rolling periods (3 months, half year) end today and compare with the same
// length right before.
import type { AthleteWorkoutListItemDto, WorkoutComparisonResponseDto, WorkoutSummaryListItemDto } from '../api/contracts';
import { readExecutionStatus } from '../api/execution-status.ts';
import { getRunOrigin } from './runningActivities.ts';
import { normalizeStepIntensity } from './workoutComparisonSummary.ts';
import { classifyWorkoutKind, isKeyWorkout } from './workoutKinds.ts';
import { addDaysToKey, getRunDay, getWeekStartKey, toDayKeyFromApi, toLocalDayKey } from './weeklySummary.ts';

export const PROGRESS_PERIODS = ['week', 'month', 'quarter', 'half', 'year'] as const;
export type ProgressPeriod = (typeof PROGRESS_PERIODS)[number];
export const DEFAULT_PROGRESS_PERIOD: ProgressPeriod = 'week';

export function parseProgressPeriod(value: string | null | undefined): ProgressPeriod {
  return (PROGRESS_PERIODS as readonly string[]).includes(value ?? '') ? (value as ProgressPeriod) : DEFAULT_PROGRESS_PERIOD;
}

export type ProgressRun = Pick<
  WorkoutSummaryListItemDto,
  'activityId' | 'activityDate' | 'date' | 'totalDistanceKm' | 'totalTimeSeconds' | 'workoutName' | 'avgHr'
> & Partial<Pick<WorkoutSummaryListItemDto, 'localDate' | 'hrZoneSeconds' | 'isPlanned' | 'plannedWorkoutKey' | 'assignedWorkoutId' | 'source' | 'actualRunDistanceKm' | 'actualRunDurationSeconds'>>;

export type ProgressPlan = Pick<AthleteWorkoutListItemDto, 'id' | 'type' | 'title' | 'scheduledDate' | 'assignedWorkoutId' | 'distanceMeters' | 'isKeySession'> & {
  executionStatus?: AthleteWorkoutListItemDto['executionStatus'] | string | null;
  status?: AthleteWorkoutListItemDto['status'] | string | null;
};

// ---- dates ----

function parseKey(key: string): Date {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day);
}

/** The same day `months` months away, clamped to the month's last day (31 Mar - 1 month = 28/29 Feb). */
export function addMonthsToKey(key: string, months: number): string {
  const date = parseKey(key);
  const target = new Date(date.getFullYear(), date.getMonth() + months, 1);
  const last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(date.getDate(), last));
  return toLocalDayKey(target);
}

/** Whole days from `from` to `to` (both yyyy-MM-dd); DST-safe. */
export function daysBetween(from: string, to: string): number {
  const a = parseKey(from);
  const b = parseKey(to);
  return Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 86_400_000);
}

function monthStart(key: string) {
  return `${key.slice(0, 7)}-01`;
}

function monthEnd(key: string) {
  const date = parseKey(key);
  return toLocalDayKey(new Date(date.getFullYear(), date.getMonth() + 1, 0));
}

export type PeriodWindow = {
  period: ProgressPeriod;
  /** First day of the period. */
  start: string;
  today: string;
  /** Last day of the whole period (after today for a calendar period in progress). */
  end: string;
  prevStart: string;
  prevEnd: string;
  /** Days from start to today, inclusive. */
  elapsedDays: number;
  /** Days in the whole period, and in the previous one. */
  fullDays: number;
  prevDays: number;
  /** Ends today (3 months, half year): compared whole with the same length before it. */
  rolling: boolean;
};

export function periodWindow(period: ProgressPeriod, todayDate: Date = new Date()): PeriodWindow {
  const today = toLocalDayKey(todayDate);
  let start: string;
  let end: string;
  let prevStart: string;
  let prevEnd: string;
  let rolling = false;

  if (period === 'week') {
    start = getWeekStartKey(today);
    end = addDaysToKey(start, 6);
    prevStart = addDaysToKey(start, -7);
    prevEnd = addDaysToKey(start, -1);
  } else if (period === 'month') {
    start = monthStart(today);
    end = monthEnd(today);
    prevStart = addMonthsToKey(start, -1);
    prevEnd = addDaysToKey(start, -1);
  } else if (period === 'year') {
    start = `${today.slice(0, 4)}-01-01`;
    end = `${today.slice(0, 4)}-12-31`;
    prevStart = `${Number(today.slice(0, 4)) - 1}-01-01`;
    prevEnd = `${Number(today.slice(0, 4)) - 1}-12-31`;
  } else {
    const months = period === 'quarter' ? 3 : 6;
    rolling = true;
    start = addDaysToKey(addMonthsToKey(today, -months), 1);
    end = today;
    prevEnd = addDaysToKey(start, -1);
    prevStart = addDaysToKey(addMonthsToKey(today, -2 * months), 1);
  }

  return {
    period,
    start,
    today,
    end,
    prevStart,
    prevEnd,
    elapsedDays: daysBetween(start, today) + 1,
    fullDays: daysBetween(start, end) + 1,
    prevDays: daysBetween(prevStart, prevEnd) + 1,
    rolling,
  };
}

// ---- totals ----

function positive(value: number | null | undefined) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
}

function round1(value: number) {
  return Math.round(value * 10) / 10;
}

export type RunTotals = { km: number; seconds: number; runs: number };

/** Unique runs (by activity id), each with its local day. */
function datedRuns(runs: ReadonlyArray<ProgressRun>) {
  const seen = new Set<string>();
  const out: Array<{ run: ProgressRun; day: string }> = [];
  for (const run of runs) {
    if (run.activityId) {
      if (seen.has(run.activityId)) continue;
      seen.add(run.activityId);
    }
    const day = getRunDay(run);
    if (day) out.push({ run, day });
  }
  return out;
}

export function totalsBetween(runs: ReadonlyArray<ProgressRun>, from: string, to: string): RunTotals {
  let km = 0;
  let seconds = 0;
  let count = 0;
  for (const { run, day } of datedRuns(runs)) {
    if (day < from || day > to) continue;
    km += positive(run.totalDistanceKm);
    seconds += positive(run.totalTimeSeconds);
    count += 1;
  }
  return { km: round1(km), seconds: Math.round(seconds), runs: count };
}

function isPlanItem(plan: ProgressPlan) {
  return Boolean(plan.assignedWorkoutId) && plan.type !== 'activity' && readExecutionStatus(plan) !== 'cancelled';
}

export type Adherence = { done: number; due: number; percent: number | null };

/**
 * Planned workouts done (completed or partial) out of those already due (done + missed), between two days. With
 * `today`, a workout planned for today and not run yet counts as due too, so today's workout shows before it is run.
 */
export function adherenceBetween(
  plans: ReadonlyArray<ProgressPlan>,
  from: string,
  to: string,
  include: (plan: ProgressPlan) => boolean = () => true,
  today?: string,
): Adherence {
  let done = 0;
  let missed = 0;
  let pending = 0;
  for (const plan of plans) {
    if (!isPlanItem(plan) || !include(plan)) continue;
    const day = toDayKeyFromApi(plan.scheduledDate);
    if (!day || day < from || day > to) continue;
    const status = readExecutionStatus(plan);
    if (status === 'completed' || status === 'partial') done += 1;
    else if (status === 'missed') missed += 1;
    else if (today && day === today) pending += 1;
  }
  const due = done + missed + pending;
  return { done, due, percent: due > 0 ? Math.round((done / due) * 100) : null };
}

export function plannedKmBetween(plans: ReadonlyArray<ProgressPlan>, from: string, to: string): number {
  let meters = 0;
  for (const plan of plans) {
    if (!isPlanItem(plan)) continue;
    const day = toDayKeyFromApi(plan.scheduledDate);
    if (day && day >= from && day <= to) meters += positive(plan.distanceMeters);
  }
  return round1(meters / 1000);
}

export type PeriodHero = {
  current: RunTotals;
  /** The previous period up to the same point (whole, for a rolling period); null before the first run. */
  previous: RunTotals | null;
  deltaKm: number | null;
  /** Rounded percent change, null without a previous total. */
  deltaPercent: number | null;
  /** Planned km of the whole week / month; null for longer periods or without a plan. */
  plannedKm: number | null;
  /** Key workouts (quality, long, race) done of those already due. */
  keyWorkouts: Adherence;
};

export function buildPeriodHero(
  window: PeriodWindow,
  runs: ReadonlyArray<ProgressRun>,
  plans: ReadonlyArray<ProgressPlan>,
  weeklyTargetKm: number | null = null,
): PeriodHero {
  const current = totalsBetween(runs, window.start, window.today);
  const sameEnd = window.rolling ? window.prevEnd : minKey(addDaysToKey(window.prevStart, window.elapsedDays - 1), window.prevEnd);
  const firstDay = datedRuns(runs).reduce((first, { day }) => (!first || day < first ? day : first), '');
  const hasHistory = Boolean(firstDay) && firstDay <= window.prevEnd;
  const previous = hasHistory ? totalsBetween(runs, window.prevStart, sameEnd) : null;
  const deltaKm = previous ? round1(current.km - previous.km) : null;
  const deltaPercent = previous && previous.km > 0 ? Math.round(((current.km - previous.km) / previous.km) * 100) : null;
  let plannedKm: number | null = null;
  if (window.period === 'week' || window.period === 'month') {
    const planned = plannedKmBetween(plans, window.start, window.end);
    plannedKm = planned > 0 ? planned : window.period === 'week' && weeklyTargetKm && weeklyTargetKm > 0 ? weeklyTargetKm : null;
  }
  return { current, previous, deltaKm, deltaPercent, plannedKm, keyWorkouts: adherenceBetween(plans, window.start, window.today, isKeyWorkout, window.today) };
}

function minKey(a: string, b: string) {
  return a < b ? a : b;
}

// ---- cumulative ----

export type CumulativeSeries = {
  /** Running km total for each day from the start of the period to today. */
  current: number[];
  /** Running km total for each day of the whole previous period. */
  previous: number[];
  /** X slots: the longer of the whole period and the previous one. */
  length: number;
};

function dailyKm(runs: ReadonlyArray<ProgressRun>, from: string, days: number): number[] {
  const out = new Array<number>(Math.max(0, days)).fill(0);
  for (const { run, day } of datedRuns(runs)) {
    if (day < from) continue;
    const index = daysBetween(from, day);
    if (index >= 0 && index < out.length) out[index] += positive(run.totalDistanceKm);
  }
  return out;
}

function runningTotal(values: number[]) {
  let sum = 0;
  return values.map((value) => {
    sum += value;
    return round1(sum);
  });
}

export function buildCumulative(window: PeriodWindow, runs: ReadonlyArray<ProgressRun>): CumulativeSeries {
  return {
    current: runningTotal(dailyKm(runs, window.start, window.elapsedDays)),
    previous: runningTotal(dailyKm(runs, window.prevStart, window.prevDays)),
    length: Math.max(window.fullDays, window.prevDays),
  };
}

// ---- volume against the plan ----

export type VolumeBucket = {
  /** First day of the week / month. */
  key: string;
  end: string;
  unit: 'week' | 'month';
  plannedKm: number;
  /** Km of runs that were planned workouts. */
  plannedDoneKm: number;
  /** Km of runs without a plan ("unplanned"). */
  unplannedKm: number;
  totalKm: number;
  runs: number;
  isCurrent: boolean;
};

export type VolumeModel = {
  unit: 'week' | 'month';
  buckets: VolumeBucket[];
  /** Average total km of the closed buckets shown (the last 4 weeks, or the closed months). */
  averageKm: number | null;
  averageOf: number;
  adherence: Adherence;
};

/** Weekly buckets for week / month / 3 months (12, 12, 13), monthly for half year / year (6, 12); oldest first. */
export function volumeShape(period: ProgressPeriod): { unit: 'week' | 'month'; count: number } {
  if (period === 'half') return { unit: 'month', count: 6 };
  if (period === 'year') return { unit: 'month', count: 12 };
  return { unit: 'week', count: period === 'quarter' ? 13 : 12 };
}

export function buildVolume(
  period: ProgressPeriod,
  runs: ReadonlyArray<ProgressRun>,
  plans: ReadonlyArray<ProgressPlan>,
  todayDate: Date = new Date(),
): VolumeModel {
  const today = toLocalDayKey(todayDate);
  const { unit, count } = volumeShape(period);
  const starts = Array.from({ length: count }, (_, index) => {
    const back = count - 1 - index;
    return unit === 'week' ? addDaysToKey(getWeekStartKey(today), -7 * back) : addMonthsToKey(monthStart(today), -back);
  });
  const dated = datedRuns(runs);
  const buckets: VolumeBucket[] = starts.map((key) => {
    const end = unit === 'week' ? addDaysToKey(key, 6) : monthEnd(key);
    let plannedDoneKm = 0;
    let unplannedKm = 0;
    let runCount = 0;
    for (const { run, day } of dated) {
      if (day < key || day > end) continue;
      const km = positive(run.totalDistanceKm);
      if (getRunOrigin({ source: run.source ?? null, isPlanned: run.isPlanned ?? false, plannedWorkoutKey: run.plannedWorkoutKey ?? null, assignedWorkoutId: run.assignedWorkoutId ?? null } as Parameters<typeof getRunOrigin>[0]) === 'planned') plannedDoneKm += km;
      else unplannedKm += km;
      runCount += 1;
    }
    return {
      key,
      end,
      unit,
      plannedKm: plannedKmBetween(plans, key, end),
      plannedDoneKm: round1(plannedDoneKm),
      unplannedKm: round1(unplannedKm),
      totalKm: round1(plannedDoneKm + unplannedKm),
      runs: runCount,
      isCurrent: key <= today && today <= end,
    };
  });

  const closed = buckets.filter((bucket) => !bucket.isCurrent);
  const averaged = unit === 'week' ? closed.slice(-4) : closed;
  // Skip the leading empty buckets before the first run, so a new athlete's average is not dragged to zero.
  const firstDay = dated.reduce((first, { day }) => (!first || day < first ? day : first), '');
  const counted = averaged.filter((bucket) => firstDay && bucket.end >= firstDay);
  const averageKm = counted.length > 0 ? Math.round(counted.reduce((sum, bucket) => sum + bucket.totalKm, 0) / counted.length) : null;

  return {
    unit,
    buckets,
    averageKm,
    averageOf: counted.length,
    adherence: adherenceBetween(plans, buckets[0]?.key ?? today, today),
  };
}

// ---- pace trend ----

export type PaceKind = 'easy' | 'long' | 'threshold';
export const PACE_KINDS: readonly PaceKind[] = ['easy', 'long', 'threshold'];

/** Share of Z1–2 time from which a run without a recognised workout name counts as easy. */
export const EASY_ZONE_SHARE = 0.8;

export type ZoneSplit = { easy: number; moderate: number; hard: number; total: number };

/** Seconds in Z1–2 / Z3 / Z4–5; null when the run has no zone data. */
export function zoneSplit(zones: ReadonlyArray<number> | null | undefined): ZoneSplit | null {
  if (!Array.isArray(zones) || zones.length < 5) return null;
  const value = (index: number) => positive(zones[index]);
  const easy = value(0) + value(1);
  const moderate = value(2);
  const hard = value(3) + value(4);
  const total = easy + moderate + hard;
  return total > 0 ? { easy, moderate, hard, total } : null;
}

/**
 * Kind of a run for the pace trend: by the workout name (easy / long / threshold), and a run without a known
 * kind counts as easy when most of its time was in zones 1–2. Intervals and races are left out: their average
 * pace mixes fast reps and rest, so it says little about progress.
 */
export function paceKindOf(run: Pick<ProgressRun, 'workoutName' | 'hrZoneSeconds'>): PaceKind | null {
  const kind = classifyWorkoutKind(run.workoutName);
  if (kind === 'easy') return 'easy';
  if (kind === 'long') return 'long';
  if (kind === 'threshold') return 'threshold';
  if (kind !== 'other') return null;
  const split = zoneSplit(run.hrZoneSeconds);
  return split && split.easy / split.total >= EASY_ZONE_SHARE ? 'easy' : null;
}

export type PacePoint = { weekStart: string; paceSeconds: number | null; hr: number | null; runs: number };

export type PaceTrend = {
  points: PacePoint[];
  /** Seconds per km gained (positive = faster), from the first to the last weeks with runs; null with too few. */
  gainSeconds: number | null;
  /** Heart-rate change over the same span (negative = lower). */
  hrChange: number | null;
  /** Weeks between the first and the last week with runs of this kind. */
  spanWeeks: number;
  weeks: number;
};

/** Weeks of history in the pace trend for each period. */
export function paceTrendWeeks(period: ProgressPeriod): number {
  if (period === 'quarter') return 13;
  if (period === 'half') return 26;
  if (period === 'year') return 52;
  return 12;
}

function mean(values: number[]) {
  return values.length > 0 ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
}

export function buildPaceTrend(runs: ReadonlyArray<ProgressRun>, kind: PaceKind, weeks: number, todayDate: Date = new Date()): PaceTrend {
  const lastWeek = getWeekStartKey(todayDate);
  const starts = Array.from({ length: weeks }, (_, index) => addDaysToKey(lastWeek, -7 * (weeks - 1 - index)));
  const index = new Map(starts.map((start, position) => [start, position] as const));
  const sums = starts.map(() => ({ km: 0, seconds: 0, hrSeconds: 0, hrWeight: 0, runs: 0 }));
  for (const { run, day } of datedRuns(runs)) {
    if (paceKindOf(run) !== kind) continue;
    const slot = index.get(getWeekStartKey(day));
    if (slot === undefined) continue;
    const km = positive(run.actualRunDistanceKm) || positive(run.totalDistanceKm);
    const seconds = positive(run.actualRunDurationSeconds) || positive(run.totalTimeSeconds);
    if (!km || !seconds) continue;
    const pace = seconds / km;
    if (pace < 120 || pace > 900) continue; // GPS glitches and walks
    const sum = sums[slot];
    sum.km += km;
    sum.seconds += seconds;
    sum.runs += 1;
    if (positive(run.avgHr)) {
      sum.hrSeconds += run.avgHr * seconds;
      sum.hrWeight += seconds;
    }
  }
  const points: PacePoint[] = starts.map((weekStart, position) => {
    const sum = sums[position];
    return {
      weekStart,
      paceSeconds: sum.km > 0 ? Math.round(sum.seconds / sum.km) : null,
      hr: sum.hrWeight > 0 ? Math.round(sum.hrSeconds / sum.hrWeight) : null,
      runs: sum.runs,
    };
  });

  // Compare the first and last weeks with runs: the two values the chart labels, so the sentence matches them.
  const withPace = points.filter((point) => point.paceSeconds !== null);
  const spanWeeks = withPace.length >= 2 ? Math.round(daysBetween(withPace[0].weekStart, withPace[withPace.length - 1].weekStart) / 7) : 0;
  let gainSeconds: number | null = null;
  let hrChange: number | null = null;
  if (withPace.length >= 2) {
    const head = withPace[0];
    const tail = withPace[withPace.length - 1];
    gainSeconds = (head.paceSeconds as number) - (tail.paceSeconds as number);
    hrChange = head.hr !== null && tail.hr !== null ? tail.hr - head.hr : null;
  }
  return { points, gainSeconds, hrChange, spanWeeks, weeks };
}

// ---- intensity ----

export type IntensitySplit = { easy: number; moderate: number; hard: number; totalSeconds: number; runs: number };

/** The 80/20 guideline: at least this share of the time easy. */
export const EASY_TARGET_PERCENT = 80;
/** Below this the split is called out ("too much moderate and hard"); the 2 points under the target are noise. */
export const EASY_GOOD_PERCENT = 78;

/** Percent of time in easy / moderate / hard over the runs between two days; null without zone data. */
export function buildIntensity(runs: ReadonlyArray<ProgressRun>, from: string, to: string): IntensitySplit | null {
  let easy = 0;
  let moderate = 0;
  let hard = 0;
  let count = 0;
  for (const { run, day } of datedRuns(runs)) {
    if (day < from || day > to) continue;
    const split = zoneSplit(run.hrZoneSeconds);
    if (!split) continue;
    easy += split.easy;
    moderate += split.moderate;
    hard += split.hard;
    count += 1;
  }
  const total = easy + moderate + hard;
  if (total <= 0) return null;
  // Largest remainder, so the three always add up to 100.
  const raw = [easy, moderate, hard].map((value) => (value / total) * 100);
  const floors = raw.map(Math.floor);
  let left = 100 - floors.reduce((sum, value) => sum + value, 0);
  raw.map((value, position) => ({ position, rest: value - floors[position] }))
    .sort((a, b) => b.rest - a.rest)
    .forEach(({ position }) => {
      if (left > 0) {
        floors[position] += 1;
        left -= 1;
      }
    });
  return { easy: floors[0], moderate: floors[1], hard: floors[2], totalSeconds: Math.round(total), runs: count };
}

// ---- fitness ----

/** Percent change of fitness from the first day to the last; null when the start is too small to compare. */
export function fitnessChangePercent(days: ReadonlyArray<{ fitness: number }>): number | null {
  if (days.length < 2) return null;
  const first = days[0].fitness;
  const last = days[days.length - 1].fitness;
  if (!(first >= 1) || !Number.isFinite(last)) return null;
  return Math.round(((last - first) / first) * 100);
}

// ---- runs to compare ----

function normalizedName(value: string | null | undefined) {
  return (value || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * The newest run that has an earlier similar run, and that earlier run: the same library workout
 * (plannedWorkoutKey), else the same planned workout name. Looks at the 10 newest runs; null when none repeats.
 */
export function pickComparePair<T extends ProgressRun>(runs: ReadonlyArray<T>): { latest: T; previous: T } | null {
  const sorted = datedRuns(runs)
    .sort((a, b) => (a.day === b.day ? String(b.run.activityDate || '').localeCompare(String(a.run.activityDate || '')) : b.day.localeCompare(a.day)))
    .map(({ run }) => run as T);
  for (let index = 0; index < Math.min(10, sorted.length); index += 1) {
    const latest = sorted[index];
    const key = (latest.plannedWorkoutKey || '').trim();
    const planned = Boolean(key || latest.assignedWorkoutId || latest.isPlanned);
    const name = normalizedName(latest.workoutName);
    if (!planned) continue;
    const previous = sorted.slice(index + 1).find((candidate) => {
      const candidateKey = (candidate.plannedWorkoutKey || '').trim();
      if (key && candidateKey) return key === candidateKey;
      const candidatePlanned = Boolean(candidateKey || candidate.assignedWorkoutId || candidate.isPlanned);
      return candidatePlanned && Boolean(name) && normalizedName(candidate.workoutName) === name;
    });
    if (previous) return { latest, previous };
  }
  return null;
}

export type RepPoint = { latestPace: number | null; previousPace: number | null; latestHr: number | null; previousHr: number | null };

export type RepComparison = {
  /** Work reps of the planned workout ("Rep n"), else Garmin laps ("Lap n"). */
  unit: 'rep' | 'lap';
  points: RepPoint[];
  /** Mean seconds per km gained per rep (positive = the latest run was faster); null without paired reps. */
  gainSeconds: number | null;
  /** Mean heart-rate change per rep (negative = lower in the latest run). */
  hrChange: number | null;
};

function paceOf(km: number | null | undefined, seconds: number | null | undefined) {
  const distance = positive(km);
  const time = positive(seconds);
  if (!distance || !time) return null;
  const pace = time / distance;
  return pace >= 120 && pace <= 900 ? Math.round(pace) : null;
}

/**
 * Rep by rep pace and heart rate of two runs of the same workout: the planned work steps when both runs
 * have at least two of them, else the laps both runs share. Null when fewer than two reps line up.
 */
export function buildRepComparison(
  comparison: Pick<WorkoutComparisonResponseDto, 'stepSeries' | 'lapSeries'>,
  latestId: string,
  previousId: string,
): RepComparison | null {
  const fromSteps: RepPoint[] = [];
  for (const point of comparison.stepSeries ?? []) {
    const latest = point.values?.find((value) => value.activityId === latestId);
    const previous = point.values?.find((value) => value.activityId === previousId);
    if (!latest?.hasStep || !previous?.hasStep) continue;
    if (normalizeStepIntensity(latest.intensity) !== 'run' || normalizeStepIntensity(previous.intensity) !== 'run') continue;
    fromSteps.push({
      latestPace: latest.hasActualData ? paceOf(latest.actualDistanceKm, latest.actualTimeSeconds) : null,
      previousPace: previous.hasActualData ? paceOf(previous.actualDistanceKm, previous.actualTimeSeconds) : null,
      latestHr: positive(latest.actualAvgHr) || null,
      previousHr: positive(previous.actualAvgHr) || null,
    });
  }

  const fromLaps: RepPoint[] = (comparison.lapSeries ?? [])
    .map((point) => {
      const latest = point.values?.find((value) => value.activityId === latestId);
      const previous = point.values?.find((value) => value.activityId === previousId);
      return {
        latestPace: latest ? paceOf(latest.distanceKm, latest.timeSeconds) : null,
        previousPace: previous ? paceOf(previous.distanceKm, previous.timeSeconds) : null,
        latestHr: positive(latest?.avgHr) || null,
        previousHr: positive(previous?.avgHr) || null,
      };
    })
    .filter((point) => point.latestPace !== null || point.previousPace !== null);

  const paired = (points: RepPoint[]) => points.filter((point) => point.latestPace !== null && point.previousPace !== null);
  const unit: 'rep' | 'lap' | null = paired(fromSteps).length >= 2 ? 'rep' : paired(fromLaps).length >= 2 ? 'lap' : null;
  if (!unit) return null;
  const points = unit === 'rep' ? fromSteps : fromLaps;
  const both = paired(points);
  const gainSeconds = Math.round(mean(both.map((point) => (point.previousPace as number) - (point.latestPace as number))) ?? 0);
  const hrPairs = points.filter((point) => point.latestHr !== null && point.previousHr !== null);
  const hrChange = hrPairs.length > 0 ? Math.round(mean(hrPairs.map((point) => (point.latestHr as number) - (point.previousHr as number))) ?? 0) : null;
  return { unit, points, gainSeconds, hrChange };
}
