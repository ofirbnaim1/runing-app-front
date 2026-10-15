// Client-side weekly summary for the Glass Weekly screen: planned vs done workouts and planned / actual /
// target km per week (weeks start on Sunday). It is computed from the athlete workout list
// (GET /api/athlete/workouts), the run search (GET /api/workouts) and the weekly running target until a
// backend weekly-summary endpoint (D3) exists; keep the output shape so it can be swapped for that endpoint.
import { getLang, t, tn } from '../i18n/i18n.ts';
import type { AthleteWorkoutListItemDto, WorkoutSummaryListItemDto } from '../api/contracts';
import { readExecutionStatus, type ExecutionStatus } from '../api/execution-status.ts';

const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

function pad(value: number) {
  return String(value).padStart(2, '0');
}

/** yyyy-MM-dd of a local Date. */
export function toLocalDayKey(date: Date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function parseDayKey(value: string | null | undefined): Date | null {
  const match = (value || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

/** Normalises an API date ("2026-10-15", "2026-10-15T06:00:00Z") to its yyyy-MM-dd day, or '' when unknown. */
export function toDayKeyFromApi(value: string | null | undefined) {
  const parsed = parseDayKey(value);
  return parsed ? toLocalDayKey(parsed) : '';
}

export function addDaysToKey(dayKey: string, delta: number) {
  const date = parseDayKey(dayKey);
  if (!date) return '';
  date.setDate(date.getDate() + delta);
  return toLocalDayKey(date);
}

/** Sunday of the week that contains the day. */
export function getWeekStartKey(day: string | Date) {
  const date = day instanceof Date ? new Date(day.getFullYear(), day.getMonth(), day.getDate()) : parseDayKey(day);
  if (!date) return '';
  date.setDate(date.getDate() - date.getDay());
  return toLocalDayKey(date);
}

type RunLike = Pick<WorkoutSummaryListItemDto, 'activityId' | 'activityDate' | 'date' | 'totalDistanceKm' | 'totalTimeSeconds'> & {
  localDate?: string | null;
  executionStatus?: ExecutionStatus | string | null;
};

type PlanLike = Pick<AthleteWorkoutListItemDto, 'id' | 'type' | 'title' | 'scheduledDate' | 'assignedWorkoutId' | 'distanceMeters' | 'durationSeconds'> & {
  executionStatus?: ExecutionStatus | string | null;
  /** D2 stored compliance summary; its score is the plan's execution. */
  compliance?: { score?: number | null; scorePercent?: number | null } | null;
};

/** The athlete's local day of a run: D1 `localDate` first, then the legacy activity / UTC date. */
export function getRunDay(run: RunLike) {
  return toDayKeyFromApi(run.localDate || run.activityDate || run.date);
}

function finitePositive(value: number | null | undefined) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
}

function isPlanItem(item: PlanLike) {
  return Boolean(item.assignedWorkoutId) && item.type !== 'activity' && readExecutionStatus(item) !== 'cancelled';
}

export type WeekPlannedEntry = {
  id: string;
  title: string;
  executionStatus: ExecutionStatus | null;
  plannedKm: number;
  /** Compliance score 0-1, null when not evaluated. */
  score: number | null;
  assignedWorkoutId: string | null;
};

export type WeekDaySummary = {
  dayKey: string;
  weekday: (typeof WEEKDAY_SHORT)[number];
  planned: WeekPlannedEntry[];
  actualKm: number;
  actualSeconds: number;
  runCount: number;
  /** The day's run ids, in the order the runs were listed. */
  activityIds: string[];
};

export type WeekSummary = {
  weekStart: string;
  weekEnd: string;
  plannedCount: number;
  /** Planned workouts whose executionStatus is completed or partial. */
  doneCount: number;
  partialCount: number;
  missedCount: number;
  /** Due workouts: done + missed (upcoming ones are not due yet). Adherence = done / due. */
  dueCount: number;
  /** Execution: mean compliance score (0-1) of the week's scored workouts, null when none has one. */
  avgComplianceScore: number | null;
  /** Workouts with a compliance score: the base of avgComplianceScore. */
  scoredCount: number;
  /** Sum of the planned (estimated) distances; 0 when nothing planned has a distance. */
  plannedKm: number;
  actualKm: number;
  actualSeconds: number;
  runCount: number;
  avgPaceSecondsPerKm: number | null;
  targetKm: number | null;
  /** actualKm / targetKm in whole percent, null without a target. */
  targetPercent: number | null;
  days: WeekDaySummary[];
};

export type WeeklySummaryInput = {
  weekStart: string;
  plans: ReadonlyArray<PlanLike>;
  /** Running activities only (filter with isRunningWorkoutSummary first). */
  runs: ReadonlyArray<RunLike>;
  targetKm?: number | null;
};

function round1(value: number) {
  return Math.round(value * 10) / 10;
}

function readScore(compliance: PlanLike['compliance']): number | null {
  if (!compliance) return null;
  if (typeof compliance.score === 'number' && Number.isFinite(compliance.score)) return compliance.score;
  if (typeof compliance.scorePercent === 'number' && Number.isFinite(compliance.scorePercent)) return compliance.scorePercent / 100;
  return null;
}

export function buildWeekSummary({ weekStart, plans, runs, targetKm = null }: WeeklySummaryInput): WeekSummary {
  const start = getWeekStartKey(weekStart);
  const dayKeys = Array.from({ length: 7 }, (_, index) => addDaysToKey(start, index));
  const days: WeekDaySummary[] = dayKeys.map((dayKey, index) => ({
    dayKey,
    weekday: WEEKDAY_SHORT[index],
    planned: [],
    actualKm: 0,
    actualSeconds: 0,
    runCount: 0,
    activityIds: [],
  }));
  const byDay = new Map(days.map((day) => [day.dayKey, day] as const));

  plans.filter(isPlanItem).forEach((plan) => {
    const day = byDay.get(toDayKeyFromApi(plan.scheduledDate));
    if (!day) return;
    day.planned.push({
      id: plan.id,
      title: plan.title,
      executionStatus: readExecutionStatus(plan),
      plannedKm: finitePositive(plan.distanceMeters) / 1000,
      score: readScore(plan.compliance),
      assignedWorkoutId: plan.assignedWorkoutId ?? null,
    });
  });

  const seenRuns = new Set<string>();
  runs.forEach((run) => {
    if (run.activityId && seenRuns.has(run.activityId)) return;
    if (run.activityId) seenRuns.add(run.activityId);
    const day = byDay.get(getRunDay(run));
    if (!day) return;
    day.actualKm += finitePositive(run.totalDistanceKm);
    day.actualSeconds += finitePositive(run.totalTimeSeconds);
    day.runCount += 1;
    if (run.activityId) day.activityIds.push(run.activityId);
  });

  const planned = days.flatMap((day) => day.planned);
  const actualKm = days.reduce((sum, day) => sum + day.actualKm, 0);
  const actualSeconds = days.reduce((sum, day) => sum + day.actualSeconds, 0);
  const validTarget = targetKm !== null && Number.isFinite(targetKm) && targetKm > 0 ? targetKm : null;
  const doneCount = planned.filter((entry) => entry.executionStatus === 'completed' || entry.executionStatus === 'partial').length;
  const missedCount = planned.filter((entry) => entry.executionStatus === 'missed').length;
  const scores = planned.map((entry) => entry.score).filter((score): score is number => score !== null);

  return {
    weekStart: start,
    weekEnd: dayKeys[6],
    plannedCount: planned.length,
    doneCount,
    partialCount: planned.filter((entry) => entry.executionStatus === 'partial').length,
    missedCount,
    dueCount: doneCount + missedCount,
    avgComplianceScore: scores.length > 0 ? scores.reduce((sum, score) => sum + score, 0) / scores.length : null,
    scoredCount: scores.length,
    plannedKm: round1(planned.reduce((sum, entry) => sum + entry.plannedKm, 0)),
    actualKm: round1(actualKm),
    actualSeconds: Math.round(actualSeconds),
    runCount: days.reduce((sum, day) => sum + day.runCount, 0),
    avgPaceSecondsPerKm: actualKm > 0 && actualSeconds > 0 ? Math.round(actualSeconds / actualKm) : null,
    targetKm: validTarget,
    targetPercent: validTarget ? Math.round((actualKm / validTarget) * 100) : null,
    days: days.map((day) => ({ ...day, actualKm: round1(day.actualKm), actualSeconds: Math.round(day.actualSeconds) })),
  };
}

export type WeekHistoryPoint = {
  weekStart: string;
  plannedKm: number;
  plannedSeconds: number;
  actualKm: number;
  actualSeconds: number;
  runCount: number;
  avgPaceSecondsPerKm: number | null;
};

/** `count` weeks ending with the week of `lastWeekStart`, oldest first. */
export function buildWeeklyHistory(
  lastWeekStart: string,
  count: number,
  plans: ReadonlyArray<PlanLike>,
  runs: ReadonlyArray<RunLike>,
): WeekHistoryPoint[] {
  const last = getWeekStartKey(lastWeekStart);
  return Array.from({ length: Math.max(0, count) }, (_, index) => addDaysToKey(last, -7 * (count - 1 - index))).map((weekStart) => {
    const summary = buildWeekSummary({ weekStart, plans, runs });
    const plannedSeconds = plans
      .filter(isPlanItem)
      .filter((plan) => getWeekStartKey(toDayKeyFromApi(plan.scheduledDate)) === weekStart)
      .reduce((sum, plan) => sum + finitePositive(plan.durationSeconds), 0);
    return {
      weekStart,
      plannedKm: summary.plannedKm,
      plannedSeconds,
      actualKm: summary.actualKm,
      actualSeconds: summary.actualSeconds,
      runCount: summary.runCount,
      avgPaceSecondsPerKm: summary.avgPaceSecondsPerKm,
    };
  });
}

export type WeeklyBaselineMode = 'last-week' | 'four-week-avg';

export type WeekBaseline = {
  actualKm: number;
  actualSeconds: number;
  runCount: number;
  avgPaceSecondsPerKm: number | null;
  /** Number of weeks the baseline averages. */
  weeks: number;
};

/** Previous week, or the average of the 4 weeks before `weekStart`; null when there is no earlier week in history. */
export function buildBaseline(history: ReadonlyArray<WeekHistoryPoint>, weekStart: string, mode: WeeklyBaselineMode): WeekBaseline | null {
  const earlier = history.filter((point) => point.weekStart < weekStart).slice(mode === 'last-week' ? -1 : -4);
  if (earlier.length === 0) return null;
  const n = earlier.length;
  const km = earlier.reduce((sum, point) => sum + point.actualKm, 0);
  const seconds = earlier.reduce((sum, point) => sum + point.actualSeconds, 0);
  return {
    actualKm: round1(km / n),
    actualSeconds: Math.round(seconds / n),
    runCount: Math.round((earlier.reduce((sum, point) => sum + point.runCount, 0) / n) * 10) / 10,
    avgPaceSecondsPerKm: km > 0 && seconds > 0 ? Math.round(seconds / km) : null,
    weeks: n,
  };
}

export type WeekDeltas = {
  distanceKm: number | null;
  seconds: number | null;
  runs: number | null;
  /** Negative = faster than the baseline. */
  paceSeconds: number | null;
};

export function compareWeekToBaseline(week: Pick<WeekSummary, 'actualKm' | 'actualSeconds' | 'runCount' | 'avgPaceSecondsPerKm'>, baseline: WeekBaseline | null): WeekDeltas {
  if (!baseline) return { distanceKm: null, seconds: null, runs: null, paceSeconds: null };
  return {
    distanceKm: round1(week.actualKm - baseline.actualKm),
    seconds: week.actualSeconds - baseline.actualSeconds,
    runs: round1(week.runCount - baseline.runCount),
    paceSeconds: week.avgPaceSecondsPerKm !== null && baseline.avgPaceSecondsPerKm !== null
      ? week.avgPaceSecondsPerKm - baseline.avgPaceSecondsPerKm
      : null,
  };
}

const MINUS = '−';

/** Keeps a leading +/− on the left of its number inside right-to-left text. */
const signMark = () => (getLang() === 'he' ? '‎' : '');

function signed(value: number, digits: number) {
  const rounded = Number(Math.abs(value).toFixed(digits));
  if (rounded === 0) return null;
  return `${signMark()}${value > 0 ? '+' : MINUS}${rounded.toFixed(digits)}`;
}

/** "+3.6 km" / "−3.6 km" / "same distance"; null without a baseline. Signed so direction never relies on colour. */
export function formatKmDelta(delta: number | null) {
  if (delta === null) return null;
  const text = signed(delta, 1);
  return text ? `${text} ${t('km')}` : t('same distance');
}

/** "+19 min" / "−5 min" / "same time"; null without a baseline. */
export function formatMinutesDelta(deltaSeconds: number | null) {
  if (deltaSeconds === null) return null;
  const text = signed(deltaSeconds / 60, 0);
  return text ? `${text} ${t('min')}` : t('same time');
}

/** "6 s faster" / "4 s slower" / "same pace"; null without both paces. */
export function formatPaceDelta(deltaSeconds: number | null) {
  if (deltaSeconds === null) return null;
  const rounded = Math.round(deltaSeconds);
  if (rounded === 0) return t('same pace');
  return rounded < 0 ? t('{seconds} s faster', { seconds: Math.abs(rounded) }) : t('{seconds} s slower', { seconds: Math.abs(rounded) });
}

/** "+1 run" / "−2 runs" / "same runs"; null without a baseline. */
export function formatRunsDelta(delta: number | null) {
  if (delta === null) return null;
  const rounded = Math.round(delta * 10) / 10;
  if (rounded === 0) return t('same runs');
  const abs = Math.abs(rounded);
  return `${signMark()}${rounded > 0 ? '+' : MINUS}${tn(abs, '{count} run', '{count} runs')}`;
}
