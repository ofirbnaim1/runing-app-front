import type { AthleteWorkoutListItemDto, WorkoutSummaryListItemDto } from '../../api/contracts';
import type { AthleteWeek, WeekDay } from '../../utils/athleteWeek.ts';

/** A month as "2026-10". */
export type MonthKey = string;

/** The months the agenda shows, inclusive. */
export type AgendaRange = { from: MonthKey; to: MonthKey };

export type AgendaRow =
  | { kind: 'month'; key: string; month: MonthKey }
  | { kind: 'week'; key: string; weekStart: string }
  | { kind: 'day'; key: string; day: WeekDay }
  | { kind: 'rest'; key: string; day: WeekDay }
  | { kind: 'loading'; key: string; dayKey: string };

export type LoadedMonth = { planned: AthleteWorkoutListItemDto[]; runs: WorkoutSummaryListItemDto[] };

export function monthOf(dayKey: string): MonthKey {
  return dayKey.slice(0, 7);
}

export function addMonths(month: MonthKey, delta: number): MonthKey {
  const [year, monthIndex] = month.split('-').map(Number);
  const date = new Date(year, monthIndex - 1 + delta, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export function listMonths(range: AgendaRange): MonthKey[] {
  const months: MonthKey[] = [];
  for (let month = range.from; month <= range.to; month = addMonths(month, 1)) months.push(month);
  return months;
}

/**
 * The range after the agenda reached `month`: scrolling into an edge month grows the range by one month that
 * way, so the days keep running on; a jump outside the range (picker, swipe) starts over around that month.
 */
export function ensureAgendaRange(range: AgendaRange | null, month: MonthKey): AgendaRange {
  const around = { from: addMonths(month, -1), to: addMonths(month, 1) };
  if (!range || month < range.from || month > range.to) return around;
  const next = { from: around.from < range.from ? around.from : range.from, to: around.to > range.to ? around.to : range.to };
  return next.from === range.from && next.to === range.to ? range : next;
}

/** The loaded months as one list each; a workout on the spare day two month fetches share is kept once. */
export function mergeLoadedMonths(months: ReadonlyArray<LoadedMonth>): LoadedMonth {
  const planned = new Map<string, AthleteWorkoutListItemDto>();
  const runs = new Map<string, WorkoutSummaryListItemDto>();
  months.forEach((month) => {
    month.planned.forEach((item) => planned.set(item.id, item));
    month.runs.forEach((item) => runs.set(item.activityId, item));
  });
  return { planned: [...planned.values()], runs: [...runs.values()] };
}

/**
 * The scrolling days under the pinned month: the month's name on its 1st, the week's dates on each Sunday
 * (and on the first row), then one row per day. A day with a workout (or today, or an unavailable span) is a
 * card; any other day is a one-line rest row; days of a month still loading are a quiet loading line.
 */
export function buildAgendaRows(input: {
  weeks: readonly AthleteWeek[];
  range: AgendaRange;
  loadedMonths: ReadonlySet<MonthKey>;
  /** Days that show something besides workouts, such as an unavailable span. */
  busyDays?: ReadonlySet<string>;
}): AgendaRow[] {
  const first = `${input.range.from}-01`;
  const rows: AgendaRow[] = [];
  input.weeks.forEach((week) => {
    week.days.forEach((day) => {
      const month = monthOf(day.dayKey);
      if (day.dayKey < first || month > input.range.to) return;
      if (day.dayKey.endsWith('-01')) rows.push({ kind: 'month', key: `m-${month}`, month });
      if (day.weekdayIndex === 0 || day.dayKey === first) rows.push({ kind: 'week', key: `w-${day.dayKey}`, weekStart: week.weekStart });
      if (!input.loadedMonths.has(month)) {
        rows.push({ kind: 'loading', key: day.dayKey, dayKey: day.dayKey });
      } else if (day.entries.length > 0 || day.movedOut.length > 0 || day.isToday || input.busyDays?.has(day.dayKey)) {
        rows.push({ kind: 'day', key: day.dayKey, day });
      } else {
        rows.push({ kind: 'rest', key: day.dayKey, day });
      }
    });
  });
  return rows;
}

/** The planned pace in seconds per km, from the planned time and distance; null when either is missing. */
export function plannedPaceSeconds(plannedKm: number | null, plannedSeconds: number | null): number | null {
  if (!plannedKm || plannedKm <= 0 || !plannedSeconds || plannedSeconds <= 0) return null;
  return Math.round(plannedSeconds / plannedKm);
}
