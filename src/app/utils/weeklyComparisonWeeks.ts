// Calendar weeks (Sunday start) for the week-by-week table on the Weekly screen. The table shows at most the
// last MAX_COMPARED_WEEKS weeks, so that is also the most periods sent to POST /api/comparisons/weekly.
import { tk } from '../i18n/i18n.ts';
import type { WeeklyComparisonPeriodRequestDto, WorkoutSummaryListItemDto } from '../api/contracts';
import { formatWeekRangeCompact } from './formatters.ts';

export const MAX_COMPARED_WEEKS = 12;

export const WEEKLY_RANGE_OPTIONS = [
  { value: '4', label: tk('Last 4 weeks') },
  { value: '8', label: tk('Last 8 weeks') },
  { value: '12', label: tk('Last 12 weeks') },
] as const;

export type WeeklyVisibleRange = (typeof WEEKLY_RANGE_OPTIONS)[number]['value'];

export type WeekOption = WeeklyComparisonPeriodRequestDto & {
  id: string;
};

function parseWorkoutDate(dateValue: string) {
  if (!dateValue) {
    return null;
  }

  if (/^\d{4}-\d{2}-\d{2}$/.test(dateValue)) {
    const [year, month, day] = dateValue.split('-').map((part) => Number.parseInt(part, 10));
    return new Date(year, (month ?? 1) - 1, day ?? 1);
  }

  if (/^\d{2}\/\d{2}\/\d{4}$/.test(dateValue)) {
    const [day, month, year] = dateValue.split('/').map((part) => Number.parseInt(part, 10));
    return new Date(year ?? 1970, (month ?? 1) - 1, day ?? 1);
  }

  const fallback = new Date(dateValue);
  return Number.isNaN(fallback.getTime()) ? null : fallback;
}

function normalizeDate(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function startOfWeek(dateValue: string | Date) {
  const baseDate = typeof dateValue === 'string' ? parseWorkoutDate(dateValue) : normalizeDate(dateValue);
  if (!baseDate) {
    return null;
  }

  const date = normalizeDate(baseDate);
  date.setDate(date.getDate() - date.getDay());
  return date;
}

function addDays(date: Date, days: number) {
  const next = normalizeDate(date);
  next.setDate(next.getDate() + days);
  return next;
}

function toIsoDate(date: Date) {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function buildWeekLabel(dateFrom: string, dateTo: string) {
  return formatWeekRangeCompact(dateFrom, dateTo) || `${dateFrom}-${dateTo}`;
}

/**
 * Weeks from the first run's week up to the current week, newest first, capped at `maxWeeks`. Every week
 * in that span is listed, including weeks without runs.
 */
export function buildWeekOptions(
  workouts: ReadonlyArray<Pick<WorkoutSummaryListItemDto, 'activityDate' | 'date'>>,
  today: Date = new Date(),
  maxWeeks: number = MAX_COMPARED_WEEKS,
): WeekOption[] {
  const currentWeekStart = startOfWeek(today);
  if (!currentWeekStart || maxWeeks < 1) {
    return [];
  }

  const firstRunWeekStart = workouts
    .map((workout) => startOfWeek(workout.activityDate || workout.date))
    .filter((value): value is Date => value !== null)
    .reduce<Date | null>((earliest, value) => (!earliest || value < earliest ? value : earliest), null);
  const oldestAllowed = addDays(currentWeekStart, -7 * (maxWeeks - 1));
  const firstWeekStart = !firstRunWeekStart || firstRunWeekStart > currentWeekStart
    ? currentWeekStart
    : firstRunWeekStart < oldestAllowed ? oldestAllowed : firstRunWeekStart;

  const weeks: WeekOption[] = [];
  for (let start = currentWeekStart; start.getTime() >= firstWeekStart.getTime(); start = addDays(start, -7)) {
    const dateFrom = toIsoDate(start);
    const dateTo = toIsoDate(addDays(start, 6));
    weeks.push({ id: dateFrom, label: buildWeekLabel(dateFrom, dateTo), dateFrom, dateTo });
  }

  return weeks;
}
