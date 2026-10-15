import { t } from '../../i18n/i18n.ts';
import { addDaysIso, describeBoardDay, formatWeekRange, toIsoDate } from './assignment-board.ts';

// Week maths for scheduling on yyyy-MM-dd strings. Weeks start on Sunday, like the coach hub and
// the copy-week endpoint; arithmetic runs in UTC so the browser time zone never shifts a day.
// Pure (no React): used by the day picker, Scheduled Workouts' week board and Copy week.

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})/;

function parseIsoDate(value: string | null | undefined): Date | null {
  const match = ISO_DATE.exec((value ?? '').trim());
  if (!match) return null;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  if (Number.isNaN(date.getTime())) return null;
  // Reject roll-overs such as 2026-02-31.
  if (date.getUTCMonth() !== Number(match[2]) - 1 || date.getUTCDate() !== Number(match[3])) return null;
  return date;
}

/** Sunday of the week that contains `value` (yyyy-MM-dd); the input unchanged when unparseable. */
export function startOfWeek(value: string): string {
  const date = parseIsoDate(value);
  if (!date) return value;
  date.setUTCDate(date.getUTCDate() - date.getUTCDay());
  return toIsoDate(date);
}

/** A real date that falls on a Sunday. */
export function isWeekStart(value: string): boolean {
  const date = parseIsoDate(value);
  return Boolean(date) && date!.getUTCDay() === 0 && (value ?? '').trim().length === 10;
}

export function shiftWeeks(weekStart: string, weeks: number): string {
  return addDaysIso(startOfWeek(weekStart), weeks * 7);
}

/** Whole weeks from one week start to another (negative when `to` is earlier). */
export function weeksBetween(fromWeekStart: string, toWeekStart: string): number | null {
  const from = parseIsoDate(startOfWeek(fromWeekStart));
  const to = parseIsoDate(startOfWeek(toWeekStart));
  if (!from || !to) return null;
  return Math.round((to.getTime() - from.getTime()) / (7 * 86_400_000));
}

/** "Thu, Oct 16"; '' when unparseable. */
export function formatDayLabel(value: string): string {
  if (!parseIsoDate(value)) return '';
  const info = describeBoardDay(value);
  return info ? t('{weekday}, {month} {day}', { weekday: info.weekday, month: info.month, day: info.day }) : '';
}

/** "Oct 11 – 17", "Sep 27 – Oct 3". */
export function formatWeekLabel(weekStart: string): string {
  return formatWeekRange(startOfWeek(weekStart));
}

export type PickerDay = {
  date: string;
  weekday: string;
  day: number;
  month: string;
  isToday: boolean;
  isSelected: boolean;
  isPast: boolean;
  /** "Thu, Oct 16", "Thu, Oct 16 (today)". */
  label: string;
};

/** The seven days (Sunday first) of the week starting `weekStart`, marked against today and the selection. */
export function buildPickerDays(weekStart: string, options: { today: string; selected?: string | null }): PickerDay[] {
  const start = startOfWeek(weekStart);
  const selected = (options.selected ?? '').slice(0, 10);
  return Array.from({ length: 7 }, (_, index) => {
    const date = addDaysIso(start, index);
    const info = describeBoardDay(date);
    const isToday = date === options.today;
    const base = formatDayLabel(date);
    return {
      date,
      weekday: info?.weekday ?? '',
      day: info?.day ?? 0,
      month: info?.month ?? '',
      isToday,
      isSelected: date === selected,
      isPast: date < options.today,
      label: isToday ? t('{day} (today)', { day: base }) : base,
    };
  });
}
