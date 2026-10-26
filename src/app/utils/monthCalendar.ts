import { getLocale } from '../i18n/i18n.ts';

/** "2026-10-25" for a local date. */
export function toDayKey(year: number, monthIndex: number, day: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function parseDayKey(value: string): { year: number; monthIndex: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  return { year: Number(match[1]), monthIndex: Number(match[2]) - 1, day: Number(match[3]) };
}

export function todayKey(now = new Date()): string {
  return toDayKey(now.getFullYear(), now.getMonth(), now.getDate());
}

/** The month as Sunday-first weeks: leading/trailing cells are null, the rest are day keys. */
export function monthWeeks(year: number, monthIndex: number): Array<Array<string | null>> {
  const first = new Date(year, monthIndex, 1).getDay();
  const days = new Date(year, monthIndex + 1, 0).getDate();
  const cells: Array<string | null> = Array.from({ length: first }, () => null);
  for (let day = 1; day <= days; day += 1) cells.push(toDayKey(year, monthIndex, day));
  while (cells.length % 7) cells.push(null);
  const weeks: Array<Array<string | null>> = [];
  for (let index = 0; index < cells.length; index += 7) weeks.push(cells.slice(index, index + 7));
  return weeks;
}

/** The month a step away, as { year, monthIndex }. */
export function shiftMonth(year: number, monthIndex: number, step: number): { year: number; monthIndex: number } {
  const date = new Date(year, monthIndex + step, 1);
  return { year: date.getFullYear(), monthIndex: date.getMonth() };
}

/** "יום א׳, 21 בפבר׳ 2027"; empty for a missing or malformed date. */
export function formatLongDate(value: string): string {
  const parts = parseDayKey(value);
  if (!parts) return '';
  return new Intl.DateTimeFormat(getLocale(), { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
    .format(new Date(parts.year, parts.monthIndex, parts.day));
}

/** "פברואר 2027" */
export function formatMonthTitle(year: number, monthIndex: number): string {
  return new Intl.DateTimeFormat(getLocale(), { month: 'long', year: 'numeric' }).format(new Date(year, monthIndex, 1));
}

/** Short month names in order ("ינו׳" … "דצמ׳"). */
export function shortMonthNames(): string[] {
  const format = new Intl.DateTimeFormat(getLocale(), { month: 'short' });
  return Array.from({ length: 12 }, (_, index) => format.format(new Date(2026, index, 1)));
}

/** Narrow weekday names, Sunday first ("א׳" … "ש׳"). */
export function weekdayNames(): string[] {
  const format = new Intl.DateTimeFormat(getLocale(), { weekday: 'narrow' });
  // 2026-10-25 is a Sunday.
  return Array.from({ length: 7 }, (_, index) => format.format(new Date(2026, 9, 25 + index)));
}
