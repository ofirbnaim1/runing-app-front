import { getLocale } from '../../i18n/i18n.ts';
import { dayKeyToDate } from './calendar-url-state.ts';
import { addDays, startOfWeek, toDayKey } from './calendar-utils.ts';

/** The Sunday-first weeks that touch a month (0-based): [start, end] day keys. */
export function weeksOfMonth(year: number, month: number): Array<{ start: string; end: string }> {
  const weeks: Array<{ start: string; end: string }> = [];
  const last = new Date(year, month + 1, 0);
  for (let cursor = startOfWeek(new Date(year, month, 1)); cursor <= last; cursor = addDays(cursor, 7)) {
    weeks.push({ start: toDayKey(cursor), end: toDayKey(addDays(cursor, 6)) });
  }
  return weeks;
}

/** Where a picked period lands: today when it holds today, otherwise its first day. */
export function landingDay(start: string, end: string, todayKey: string): string {
  return todayKey >= start && todayKey <= end ? todayKey : start;
}

/** A week as one short range, "25–31 באוק׳"; the year shows only outside the current year. */
export function formatWeekLabel(start: string, end: string, todayKey: string): string {
  const withYear = start.slice(0, 4) !== todayKey.slice(0, 4) || end.slice(0, 4) !== todayKey.slice(0, 4);
  const format = new Intl.DateTimeFormat(getLocale(), { day: 'numeric', month: 'short', ...(withYear ? { year: 'numeric' } : {}) });
  return format.formatRange(dayKeyToDate(start), dayKeyToDate(end));
}
