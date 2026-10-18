// URL state of the athlete Training Calendar, so Back (and links from other screens) land on the same
// week or month with the same day selected:
//
//   /workouts?date=2026-10-20            week view of that day, the day selected
//   /workouts?date=2026-10-20&view=month month view
//   /workouts?view=list&type=long        history list (its filters are the Workouts params)
//
// Old /calendar and /week links redirect here with their query.
// The selected day decides the visible range: its Sunday week, or its month. Pure, no React.
import { parseIsoDayParam } from '../../utils/urlState.ts';
import { addDays, addMonths, endOfMonth, endOfWeek, startOfMonth, startOfWeek, toDayKey } from './calendar-utils.ts';
import type { CalendarViewMode } from './types';

export const CALENDAR_VIEWS: readonly CalendarViewMode[] = ['week', 'month', 'list'];

/** Params of the history list: a link that carries them (an old /workouts?type=… link) opens the list. */
const LIST_PARAMS = ['q', 'type', 'range', 'from', 'to', 'status', 'dist', 'select'];

export type CalendarUrlState = {
  view: CalendarViewMode;
  /** Selected day, yyyy-MM-dd. */
  date: string;
};

export function parseCalendarView(value: string | null | undefined): CalendarViewMode {
  const normalized = (value || '').trim().toLowerCase();
  return (CALENDAR_VIEWS as readonly string[]).includes(normalized) ? (normalized as CalendarViewMode) : 'week';
}

/** Defaults: week view, today selected. A bad `date` falls back to today. */
export function readCalendarUrlState(params: URLSearchParams, todayKey: string): CalendarUrlState {
  return {
    view: params.get('view') === null && LIST_PARAMS.some((key) => params.has(key)) ? 'list' : parseCalendarView(params.get('view')),
    // `week=` is the old /week link ("My week"): any day of that week selects it.
    date: parseIsoDayParam(params.get('date')) || parseIsoDayParam(params.get('week')) || todayKey,
  };
}

/** Leaves the defaults (week, today) out, so the plain /calendar link stays clean. */
export function writeCalendarUrlState(current: URLSearchParams, state: CalendarUrlState, todayKey: string): URLSearchParams {
  const next = new URLSearchParams(current);
  next.delete('week');
  const date = parseIsoDayParam(state.date);
  if (date && date !== todayKey) next.set('date', date);
  else next.delete('date');
  if (state.view === 'week') next.delete('view');
  else next.set('view', state.view);
  // The list's filters belong to the list: leaving it drops them, so the week does not open as a list.
  if (state.view !== 'list') LIST_PARAMS.forEach((key) => next.delete(key));
  return next;
}

export function dayKeyToDate(dayKey: string): Date {
  const [year, month, day] = dayKey.split('-').map(Number);
  return new Date(year, month - 1, day);
}

/** The anchor buildCalendarRangeGrid expects: the Sunday of the week, or the 1st of the month. */
export function getCalendarAnchor(view: CalendarViewMode, dateKey: string): Date {
  const date = dayKeyToDate(dateKey);
  return view === 'week' ? startOfWeek(date) : startOfMonth(date);
}

/** The days the view is about: the Sunday week, or the calendar month (not the grid's spill-over days). */
export function getCalendarPeriod(view: CalendarViewMode, dateKey: string): { start: string; end: string } {
  const date = dayKeyToDate(dateKey);
  return view === 'week'
    ? { start: toDayKey(startOfWeek(date)), end: toDayKey(endOfWeek(date)) }
    : { start: toDayKey(startOfMonth(date)), end: toDayKey(endOfMonth(date)) };
}

/** Previous / next week or month: today when it falls inside, else the first day of the new period. */
export function stepCalendarDate(view: CalendarViewMode, dateKey: string, direction: -1 | 1, todayKey: string): string {
  const date = dayKeyToDate(dateKey);
  const start = view === 'week' ? addDays(startOfWeek(date), 7 * direction) : addMonths(startOfMonth(date), direction);
  const startKey = toDayKey(start);
  const { end } = getCalendarPeriod(view, startKey);
  return todayKey >= startKey && todayKey <= end ? todayKey : startKey;
}

/**
 * What to load for the visible grid: its first to last day, one day wider on each side because the run
 * search filters on the stored (UTC) day while the calendar places runs on the athlete's local day.
 */
export function getCalendarFetchWindow(rangeStart: Date, rangeEnd: Date): { dateFrom: string; dateTo: string } {
  return { dateFrom: toDayKey(addDays(rangeStart, -1)), dateTo: toDayKey(addDays(rangeEnd, 1)) };
}

export function getCalendarFetchKey(window: { dateFrom: string; dateTo: string }): string {
  return `${window.dateFrom}|${window.dateTo}`;
}
