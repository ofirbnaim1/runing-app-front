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
