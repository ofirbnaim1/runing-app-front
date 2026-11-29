// Pure helpers for the Home "Today" card: what the athlete does today (planned, done or rest) and
// what comes next. Statuses come from the backend `executionStatus`; dates are local yyyy-MM-dd days.
// No React, so it runs under `node --test`.
import { normalizeExecutionStatus, type ExecutionStatus } from '../api/execution-status.ts';
import { buildExecution, type ExecutionView } from './planScores.ts';
import { getLocale, t, tk } from '../i18n/i18n.ts';

/** The fields the Today card reads from an athlete workout list item (GET /api/athlete/workouts). */
export type TodayWorkout = {
  id: string;
  type?: string | null;
  status?: string | null;
  title: string;
  scheduledDate: string;
  activityId?: string | null;
  assignedWorkoutId?: string | null;
  executionStatus?: unknown;
  compliance?: { score?: number | null; scorePercent?: number | null } | null;
};

/** The fields the Today card reads from a synced run (dashboard recent workouts). */
export type TodayRun = {
  activityId: string;
  workoutName?: string | null;
  localDate?: string | null;
  activityDate?: string | null;
  date?: string | null;
  executionStatus?: unknown;
  complianceScore?: number | null;
};

export type NextUp<T extends TodayWorkout> = {
  workout: T;
  dayKey: string;
  /** "Tomorrow", "Thu" (within a week) or "Oct 22". */
  dayLabel: string;
  /** "Next: Thu, Tempo". */
  text: string;
};

export type TodayState<T extends TodayWorkout, R extends TodayRun> =
  | {
    kind: 'planned';
    workout: T;
    status: ExecutionStatus | null;
    /** Other planned workouts already done today (a double day). */
    doneToday: number;
  }
  | {
    kind: 'done';
    /** The planned workout done today; null for a run without a plan. */
    workout: T | null;
    run: R | null;
    /** Where "See result" goes; null while the run is not linked yet. */
    activityId: string | null;
    title: string;
    status: ExecutionStatus | null;
    /** "92% on target"; null until the run has a compliance score. */
    execution: ExecutionView | null;
    next: NextUp<T> | null;
  }
  | {
    kind: 'rest';
    next: NextUp<T> | null;
  };

const WEEKDAYS = [tk('Sun'), tk('Mon'), tk('Tue'), tk('Wed'), tk('Thu'), tk('Fri'), tk('Sat')];

function pad(value: number) {
  return String(value).padStart(2, '0');
}

/** yyyy-MM-dd of a local Date. */
export function toTodayKey(date: Date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** yyyy-MM-dd from an ISO day ("2026-10-15", "2026-10-15T06:00:00Z") or the legacy dd/MM/yyyy; '' when unknown. */
export function readDayKey(value: string | null | undefined): string {
  const text = (value ?? '').trim();
  const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const legacy = text.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  return legacy ? `${legacy[3]}-${legacy[2]}-${legacy[1]}` : '';
}

function toUtcDay(dayKey: string) {
  const [year, month, day] = dayKey.split('-').map(Number);
  return Date.UTC(year, month - 1, day);
}

/** Whole calendar days from `fromKey` to `toKey` (negative when `toKey` is earlier). */
export function daysBetween(fromKey: string, toKey: string) {
  return Math.round((toUtcDay(toKey) - toUtcDay(fromKey)) / 86_400_000);
}

/** "Tomorrow", a weekday within the coming week, else "Oct 22". */
export function formatNextDayLabel(dayKey: string, todayKey: string) {
  const days = daysBetween(todayKey, dayKey);
  if (days === 1) return t('Tomorrow');
  const [year, month, day] = dayKey.split('-').map(Number);
  if (days > 1 && days < 7) return t(WEEKDAYS[new Date(year, month - 1, day).getDay()]);
  return new Date(year, month - 1, day).toLocaleDateString(getLocale(), { month: 'short', day: 'numeric' });
}

function statusOf(item: { executionStatus?: unknown }) {
  return normalizeExecutionStatus(item.executionStatus);
}

/** A coach-planned workout (not a plain synced run), not cancelled. */
function isPlanItem(item: TodayWorkout) {
  return Boolean(item.assignedWorkoutId) && item.type !== 'activity' && statusOf(item) !== 'cancelled';
}

function isDone(item: TodayWorkout) {
  const status = statusOf(item);
  if (status === 'completed' || status === 'partial') return true;
  return !status && (item.status || '').trim().toLowerCase() === 'completed' && Boolean(item.activityId);
}

/** Still to run: planned, or missed (it can still be run today), or an older item without a status. */
function isOpen(item: TodayWorkout) {
  if (isDone(item)) return false;
  const status = statusOf(item);
  return status === null || status === 'planned' || status === 'missed';
}

function isUpcoming(item: TodayWorkout) {
  const status = statusOf(item);
  if (status) return status === 'planned';
  return (item.status || '').trim().toLowerCase() === 'scheduled';
}

function readScore(compliance: TodayWorkout['compliance']): number | null {
  if (!compliance) return null;
  if (typeof compliance.score === 'number' && Number.isFinite(compliance.score)) return compliance.score;
  if (typeof compliance.scorePercent === 'number' && Number.isFinite(compliance.scorePercent)) return compliance.scorePercent / 100;
  return null;
}

/** The first planned workout after today that is still to come. */
export function pickNextUp<T extends TodayWorkout>(workouts: ReadonlyArray<T>, todayKey: string): NextUp<T> | null {
  const candidates = workouts
    .filter((item) => isPlanItem(item) && isUpcoming(item))
    .map((item) => ({ item, dayKey: readDayKey(item.scheduledDate) }))
    .filter((entry) => entry.dayKey && entry.dayKey > todayKey)
    .sort((left, right) => left.dayKey.localeCompare(right.dayKey));
  const first = candidates[0];
  if (!first) return null;
  const dayLabel = formatNextDayLabel(first.dayKey, todayKey);
  const title = first.item.title?.trim() || t('Workout');
  return { workout: first.item, dayKey: first.dayKey, dayLabel, text: t('Next: {day}, {title}', { day: dayLabel, title }) };
}

export type TodayStateInput<T extends TodayWorkout, R extends TodayRun> = {
  workouts: ReadonlyArray<T>;
  runs: ReadonlyArray<R>;
  todayKey: string;
};

/**
 * One of three states for today:
 *   - planned: a coach workout is scheduled today and not done yet;
 *   - done: today's workout is done (or the athlete ran without a plan). It never jumps to
 *     tomorrow's workout; that shows as `next`;
 *   - rest: nothing planned or run today, with what comes next.
 */
export function selectTodayState<T extends TodayWorkout, R extends TodayRun>({ workouts, runs, todayKey }: TodayStateInput<T, R>): TodayState<T, R> {
  const plans = workouts.filter(isPlanItem);
  const today = plans.filter((item) => readDayKey(item.scheduledDate) === todayKey);
  const open = today.filter(isOpen);
  const done = today.filter(isDone);
  const next = pickNextUp(plans, todayKey);

  if (open.length > 0) {
    return { kind: 'planned', workout: open[0], status: statusOf(open[0]), doneToday: done.length };
  }

  if (done.length > 0) {
    const workout = done[0];
    return {
      kind: 'done',
      workout,
      run: null,
      activityId: workout.activityId?.trim() || null,
      title: workout.title?.trim() || t('Workout'),
      status: statusOf(workout),
      execution: buildExecution(readScore(workout.compliance)),
      next,
    };
  }

  const runToday = runs.find((run) => run.activityId && readDayKey(run.localDate || run.activityDate || run.date) === todayKey) ?? null;
  if (runToday) {
    return {
      kind: 'done',
      workout: null,
      run: runToday,
      activityId: runToday.activityId,
      title: runToday.workoutName?.trim() || t('Run'),
      status: statusOf(runToday),
      execution: buildExecution(runToday.complianceScore),
      next,
    };
  }

  return { kind: 'rest', next };
}

// ---- Today overview: every run of the local day, its totals and today's planned items ----

/** `today` block of GET /api/dashboard/home (the athlete's local day, all runs). */
export type TodayDashboardRun = {
  activityId: string;
  name?: string | null;
  startTime?: string | null;
  startTimeUtc?: string | null;
  distanceKm?: number | null;
  durationSeconds?: number | null;
  avgPace?: string | null;
  avgHr?: number | null;
  isLinked?: boolean | null;
  plannedWorkoutKey?: string | null;
  executionStatus?: unknown;
  complianceScore?: number | null;
};

export type TodayDashboardBlock = {
  date?: string | null;
  runs?: ReadonlyArray<TodayDashboardRun> | null;
};

/** A run row of the day, normalised from either the `today` block or a recent-workouts item. */
export type TodayRunRow = {
  activityId: string;
  name: string;
  /** Local "HH:mm"; null when the start time is unknown. */
  startTime: string | null;
  distanceKm: number;
  durationSeconds: number;
  /** Seconds per km; null without distance or time. */
  paceSeconds: number | null;
  avgHr: number | null;
  linked: boolean;
  /** Title of the planned workout this run is linked to, when the plan is in today's list. */
  planTitle: string | null;
  status: ExecutionStatus | null;
  score: number | null;
  /** distance / longest run of the day, 0..1, for the mini bar. */
  share: number;
};

export type TodayTotals = {
  count: number;
  distanceKm: number;
  movingSeconds: number;
  /** Distance-weighted average pace, seconds per km. */
  paceSeconds: number | null;
  /** Time-weighted average heart rate over the runs that have one; null when none does. */
  avgHr: number | null;
};

export type TodayPlanItem<T extends TodayWorkout> = {
  workout: T;
  state: 'open' | 'done' | 'missed';
  status: ExecutionStatus | null;
};

export type TodayOverview<T extends TodayWorkout, R extends TodayRun> = {
  state: TodayState<T, R>;
  runs: TodayRunRow[];
  totals: TodayTotals;
  /** Today's planned items: still to run first, then done. */
  plans: TodayPlanItem<T>[];
  next: NextUp<T> | null;
};

type RunLike = TodayRun & {
  workoutName?: string | null;
  totalDistanceKm?: number | null;
  totalTimeSeconds?: number | null;
  avgHr?: number | null;
  startTimeUtc?: string | null;
  plannedWorkoutKey?: string | null;
  assignedWorkoutId?: string | null;
  isPlanned?: boolean | null;
};

function finitePositive(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
}

/** Local "HH:mm" of a UTC ISO start, in the device time zone; null when it cannot be read. */
export function formatLocalClock(startTimeUtc: string | null | undefined): string | null {
  const time = Date.parse((startTimeUtc ?? '').trim());
  if (!Number.isFinite(time)) return null;
  const date = new Date(time);
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function paceOf(distanceKm: number, seconds: number) {
  return distanceKm > 0 && seconds > 0 ? seconds / distanceKm : null;
}

export function buildTodayTotals(runs: ReadonlyArray<Pick<TodayRunRow, 'distanceKm' | 'durationSeconds'> & { avgHr?: number | null }>): TodayTotals {
  const distanceKm = runs.reduce((sum, run) => sum + run.distanceKm, 0);
  const movingSeconds = runs.reduce((sum, run) => sum + run.durationSeconds, 0);
  const withHr = runs.filter((run) => finitePositive(run.avgHr) > 0 && run.durationSeconds > 0);
  const hrSeconds = withHr.reduce((sum, run) => sum + run.durationSeconds, 0);
  const avgHr = hrSeconds > 0 ? Math.round(withHr.reduce((sum, run) => sum + (run.avgHr ?? 0) * run.durationSeconds, 0) / hrSeconds) : null;
  return { count: runs.length, distanceKm, movingSeconds, paceSeconds: paceOf(distanceKm, movingSeconds), avgHr };
}

/**
 * Everything the Today card shows. The runs come from the backend `today` block when it describes this
 * local day (all runs, oldest first); otherwise (older backend, or the device day differs) from the recent
 * workouts of this day, which are capped at three. Planned items come from the athlete workout list.
 */
export function buildTodayOverview<T extends TodayWorkout, R extends RunLike>({
  workouts,
  runs,
  todayKey,
  today,
}: TodayStateInput<T, R> & { today?: TodayDashboardBlock | null }): TodayOverview<T, R> {
  const state = selectTodayState({ workouts, runs, todayKey });
  const planItems = workouts.filter(isPlanItem).filter((item) => readDayKey(item.scheduledDate) === todayKey);
  const plans: TodayPlanItem<T>[] = [
    ...planItems.filter(isOpen).map((workout): TodayPlanItem<T> => {
      const status = statusOf(workout);
      return { workout, state: status === 'missed' ? 'missed' : 'open', status };
    }),
    ...planItems.filter(isDone).map((workout): TodayPlanItem<T> => ({ workout, state: 'done', status: statusOf(workout) })),
  ];

  const planByActivity = new Map<string, T>();
  for (const item of workouts) {
    if (isPlanItem(item) && item.activityId?.trim()) planByActivity.set(item.activityId.trim(), item);
  }

  type Source = { id: string; name: string; start: string | null; km: number; seconds: number; hr: number; linked: boolean; status: unknown; score: number | null | undefined };
  let sources: Source[];
  const block = today && readDayKey(today.date) === todayKey && Array.isArray(today.runs) ? today.runs : null;
  if (block) {
    sources = block.filter((run) => run.activityId).map((run) => ({
      id: run.activityId,
      name: run.name?.trim() ?? '',
      start: run.startTime?.trim() || formatLocalClock(run.startTimeUtc),
      km: finitePositive(run.distanceKm),
      seconds: finitePositive(run.durationSeconds),
      hr: finitePositive(run.avgHr),
      linked: Boolean(run.isLinked),
      status: run.executionStatus,
      score: run.complianceScore,
    }));
  } else {
    sources = runs
      .filter((run) => run.activityId && readDayKey(run.localDate || run.activityDate || run.date) === todayKey)
      .map((run) => ({
        id: run.activityId,
        name: run.workoutName?.trim() ?? '',
        start: formatLocalClock(run.startTimeUtc),
        km: finitePositive(run.totalDistanceKm),
        seconds: finitePositive(run.totalTimeSeconds),
        hr: finitePositive(run.avgHr),
        linked: Boolean(run.assignedWorkoutId || run.plannedWorkoutKey || run.isPlanned),
        status: run.executionStatus,
        score: run.complianceScore,
      }))
      .sort((left, right) => (left.start ?? '99:99').localeCompare(right.start ?? '99:99'));
  }

  const longest = sources.reduce((max, run) => Math.max(max, run.km), 0);
  const rows: TodayRunRow[] = sources.map((run) => {
    const plan = planByActivity.get(run.id);
    const status = normalizeExecutionStatus(run.status);
    return {
      activityId: run.id,
      name: run.name,
      startTime: run.start,
      distanceKm: run.km,
      durationSeconds: run.seconds,
      paceSeconds: paceOf(run.km, run.seconds),
      avgHr: run.hr > 0 ? Math.round(run.hr) : null,
      linked: run.linked || Boolean(plan) || (status !== null && status !== 'unplanned'),
      planTitle: plan?.title?.trim() || null,
      status,
      score: typeof run.score === 'number' && Number.isFinite(run.score) ? run.score : null,
      share: longest > 0 ? run.km / longest : 0,
    };
  });

  return { state, runs: rows, totals: buildTodayTotals(rows), plans, next: state.kind === 'planned' ? pickNextUp(workouts.filter(isPlanItem), todayKey) : state.next };
}
