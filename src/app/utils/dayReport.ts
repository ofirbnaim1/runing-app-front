// Coach "Training Day" (/planning/day): pure helpers for the filters, sort, deviation colouring and
// the evening framing. No React, so they run under `node --test`.

import { ltr, t, tk, tn } from '../i18n/i18n.ts';
import type { CoachDayAthlete, CoachDayFlag, CoachDayUnplannedRun, CoachDayWorkout, CoachDayReportSummary, CoachDayStatus } from '../api/day-report-contracts';
import type { ExecutionStatus } from '../api/execution-status';
import { shiftIsoDate } from './coachGlass.ts';

/** The Today screen, "Today's workouts" tab (the old /planning/day redirects here). */
export const DAY_ROUTE = '/planning?tab=day';

/** Within this many percent of the plan is "on plan" (green). */
export const DEVIATION_GOOD_PERCENT = 10;
/** Up to this many percent is "a bit off" (amber); beyond it is red. */
export const DEVIATION_WARN_PERCENT = 25;
/** From this local hour the page frames itself as the evening summary. */
export const EVENING_HOUR = 19;

export type DeviationTone = 'good' | 'partial' | 'bad' | 'neutral';

/** Tone of a distance/duration deviation. A missed day is always bad; no number is neutral. */
export function getDeviationTone(percent: number | null | undefined, status?: CoachDayStatus | string | null): DeviationTone {
  if (status === 'missed') return 'bad';
  if (typeof percent !== 'number' || !Number.isFinite(percent)) return 'neutral';
  const size = Math.abs(percent);
  if (size <= DEVIATION_GOOD_PERCENT) return 'good';
  if (size <= DEVIATION_WARN_PERCENT) return 'partial';
  return 'bad';
}

/** "+12%", "-8%", "0%" as an isolated left-to-right token; empty without a number. */
export function formatDeviation(percent: number | null | undefined): string {
  if (typeof percent !== 'number' || !Number.isFinite(percent)) return '';
  const rounded = Math.round(percent);
  const text = rounded > 0 ? `+${rounded}%` : rounded < 0 ? `−${Math.abs(rounded)}%` : '0%';
  return ltr(text);
}

/** Words for a screen reader: "12% over the plan". */
export function describeDeviation(percent: number | null | undefined): string {
  if (typeof percent !== 'number' || !Number.isFinite(percent)) return '';
  const rounded = Math.round(percent);
  if (rounded === 0) return t('Exactly on plan');
  return rounded > 0
    ? t('{percent}% over the plan', { percent: rounded })
    : t('{percent}% under the plan', { percent: Math.abs(rounded) });
}

export type DayFilter = 'all' | 'completed' | 'missed' | 'pending' | 'flagged';

export const DAY_FILTERS: ReadonlyArray<DayFilter> = ['all', 'completed', 'missed', 'pending', 'flagged'];

export const DAY_FILTER_LABELS: Readonly<Record<DayFilter, string>> = {
  all: tk('All'),
  completed: tk('Completed'),
  missed: tk('Missed'),
  pending: tk('Pending'),
  flagged: tk('Flagged'),
};

export type DaySort = 'status' | 'deviation' | 'name';

export const DAY_SORTS: ReadonlyArray<{ value: DaySort; label: string }> = [
  { value: 'status', label: tk('By status') },
  { value: 'deviation', label: tk('By deviation') },
  { value: 'name', label: tk('By name') },
];

export function isDayFilter(value: unknown): value is DayFilter {
  return typeof value === 'string' && (DAY_FILTERS as readonly string[]).includes(value);
}

export function isDaySort(value: unknown): value is DaySort {
  return value === 'status' || value === 'deviation' || value === 'name';
}

function matchesFilter(row: CoachDayAthlete, filter: DayFilter): boolean {
  switch (filter) {
    case 'all':
      return true;
    case 'flagged':
      return row.flags.length > 0;
    // Done or not done only: "Completed" holds the partly done too.
    case 'completed':
      return row.status === 'completed' || row.status === 'partial';
    default:
      return row.status === filter;
  }
}

function inGroup(row: CoachDayAthlete, groupId: string): boolean {
  return !groupId || row.groupIds.includes(groupId) || row.groupId === groupId;
}

/** Athletes of the group (all when `groupId` is empty) that pass the status filter. */
export function filterDayRows(rows: ReadonlyArray<CoachDayAthlete>, filter: DayFilter, groupId = ''): CoachDayAthlete[] {
  return rows.filter((row) => inGroup(row, groupId) && matchesFilter(row, filter));
}

/** Chip counts for the group, so the numbers match what each chip shows. */
export function countDayFilters(rows: ReadonlyArray<CoachDayAthlete>, groupId = ''): Record<DayFilter, number> {
  const scoped = rows.filter((row) => inGroup(row, groupId));
  const counts = { all: scoped.length, completed: 0, missed: 0, pending: 0, flagged: 0 } as Record<DayFilter, number>;
  for (const row of scoped) {
    const status = row.status === 'partial' ? 'completed' : row.status;
    if (status in counts) counts[status as DayFilter] += 1;
    if (row.flags.length > 0) counts.flagged += 1;
  }
  return counts;
}

const STATUS_RANK: Record<CoachDayStatus, number> = { missed: 0, partial: 1, pending: 2, completed: 3, rest: 4 };

function byName(a: CoachDayAthlete, b: CoachDayAthlete): number {
  return a.displayName.localeCompare(b.displayName, undefined, { sensitivity: 'base' }) || a.athleteId.localeCompare(b.athleteId);
}

/** Never mutates. "deviation": missed first, then the biggest miss of the plan either way, no number last. */
export function sortDayRows(rows: ReadonlyArray<CoachDayAthlete>, sort: DaySort): CoachDayAthlete[] {
  const copy = [...rows];
  switch (sort) {
    case 'name':
      return copy.sort(byName);
    case 'deviation':
      return copy.sort((a, b) => {
        const rank = (row: CoachDayAthlete) => (row.status === 'missed' ? 0 : row.distanceDeviationPercent == null ? 2 : 1);
        const diff = rank(a) - rank(b);
        if (diff !== 0) return diff;
        const size = (row: CoachDayAthlete) => Math.abs(row.distanceDeviationPercent ?? 0);
        return size(b) - size(a) || byName(a, b);
      });
    default:
      return copy.sort((a, b) => STATUS_RANK[a.status] - STATUS_RANK[b.status] || byName(a, b));
  }
}

/** Day status -> the status badge shown on the card. Pending reads as "planned" (still to come). */
export function toExecutionStatus(status: CoachDayStatus): ExecutionStatus | null {
  switch (status) {
    case 'completed':
      return 'completed';
    case 'partial':
      return 'completed';
    case 'missed':
      return 'missed';
    case 'pending':
      return 'planned';
    default:
      return null;
  }
}

export function getDayStatusLabel(status: CoachDayStatus): string {
  switch (status) {
    // A tag says only done or not done: a partial run reads "Completed".
    case 'completed':
    case 'partial':
      return t('Completed');
    case 'missed':
      return t('Missed');
    case 'pending':
      return t('Pending');
    default:
      return t('Rest day');
  }
}

export const FLAG_LABELS: Readonly<Record<CoachDayFlag, string>> = {
  pain: tk('Pain reported'),
  high_rpe: tk('Very hard effort'),
  missed_key_session: tk('Missed key session'),
  large_deviation: tk('Far from the plan'),
  easy_too_fast: tk('Easy run too fast'),
};

export function describeFlag(flag: string): string {
  const key = FLAG_LABELS[flag as CoachDayFlag];
  return key ? t(key) : '';
}

/** `date` query param: a valid yyyy-MM-dd, else today. */
export function normalizeDayParam(value: string | null | undefined, todayIso: string): string {
  const text = (value ?? '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return todayIso;
  const parsed = new Date(`${text}T00:00:00Z`);
  return Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== text ? todayIso : text;
}

/** `/planning?tab=day`, with `&date=` unless it is today. */
export function buildDayPath(date: string, todayIso: string): string {
  return date && date !== todayIso ? `${DAY_ROUTE}&date=${date}` : DAY_ROUTE;
}

export function shiftDay(date: string, delta: number): string {
  return shiftIsoDate(date, delta);
}

/** After ~19:00 on today's page the coach reads the day as a summary, not a plan. */
export function isEveningSummary(isToday: boolean, now: Date = new Date()): boolean {
  return isToday && now.getHours() >= EVENING_HOUR;
}

export function getDayTitle(evening: boolean): string {
  return evening ? t('Day summary') : t('Training day');
}

/** The one-line verdict under the title: "8 of 10 athletes did their workout". */
export function describeDayHeadline(summary: CoachDayReportSummary, isFuture: boolean): string {
  if (summary.athletesPlanned === 0) {
    return summary.athleteCount === 0 ? t('No athletes in the club yet.') : t('Nobody has a workout this day.');
  }
  if (isFuture) {
    return tn(summary.athletesPlanned, '{count} athlete has a workout planned', '{count} athletes have a workout planned');
  }
  const done = summary.completed + summary.partial;
  if (summary.pending > 0 && done === 0 && summary.missed === 0) {
    return tn(summary.athletesPlanned, 'Waiting on {count} athlete', 'Waiting on {count} athletes');
  }
  return t('{done} of {planned} athletes did their workout', { done, planned: summary.athletesPlanned });
}

/** Share of settled athletes (done or missed) who did the work, 0..100; null while none is settled. */
export function getCompletionPercent(summary: CoachDayReportSummary): number | null {
  return typeof summary.completionRate === 'number' ? Math.round(summary.completionRate * 100) : null;
}

export type TodayTeaser = {
  total: number;
  done: number;
  partial: number;
  missed: number;
  pending: number;
};

/** The hub teaser: today's workouts by status, from the dashboard's upcoming list (no extra request). */
export function summarizeTodayFromUpcoming(
  upcoming: ReadonlyArray<{ date: string; items?: ReadonlyArray<{ executionStatus?: string | null }> | null }> | null | undefined,
  todayIso: string,
): TodayTeaser {
  const teaser: TodayTeaser = { total: 0, done: 0, partial: 0, missed: 0, pending: 0 };
  const day = (upcoming ?? []).find((entry) => entry.date === todayIso);
  for (const item of day?.items ?? []) {
    if (item.executionStatus === 'cancelled') continue;
    teaser.total += 1;
    if (item.executionStatus === 'completed') teaser.done += 1;
    else if (item.executionStatus === 'partial') teaser.partial += 1;
    else if (item.executionStatus === 'missed') teaser.missed += 1;
    else teaser.pending += 1;
  }
  return teaser;
}

/** "Planned for 25.11" when the workout was planned for another day and run on this one; null otherwise. */
export function describePlannedFor(workout: Pick<CoachDayWorkout, 'plannedForDate'>): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(workout.plannedForDate ?? '');
  if (!match) return null;
  return t('Planned for {date}', { date: `${Number(match[3])}.${Number(match[2])}` });
}

/** A finished planned workout (it has a run) that the coach has not opened. A missing flag means no dot. */
export function isWorkoutUnseen(workout: Pick<CoachDayWorkout, 'activityId' | 'actualDistanceKm' | 'coachSeen'>): boolean {
  return workout.coachSeen === false && Boolean(workout.activityId) && workout.actualDistanceKm != null;
}

/** An unplanned run always has a run, so only the flag matters. */
export function isRunUnseen(run: Pick<CoachDayUnplannedRun, 'coachSeen'>): boolean {
  return run.coachSeen === false;
}

export type SeenTarget = { kind: 'assignment' | 'activity'; id: string };

/** Optimistic update: the same rows with that one workout or run flagged as seen. */
export function markRowsSeen(rows: ReadonlyArray<CoachDayAthlete>, athleteId: string, target: SeenTarget): CoachDayAthlete[] {
  return rows.map((athlete) => {
    if (athlete.athleteId !== athleteId) return athlete;
    const workouts = athlete.workouts.map((workout) =>
      target.kind === 'assignment' && workout.assignedWorkoutId === target.id ? { ...workout, coachSeen: true } : workout);
    const unplannedRuns = athlete.unplannedRuns.map((run) =>
      target.kind === 'activity' && run.activityId === target.id ? { ...run, coachSeen: true } : run);
    const unseen = workouts.filter(isWorkoutUnseen).length + unplannedRuns.filter(isRunUnseen).length;
    return {
      ...athlete,
      workouts,
      unplannedRuns,
      ...(athlete.unseenCompletedCount != null ? { unseenCompletedCount: unseen } : {}),
    };
  });
}
