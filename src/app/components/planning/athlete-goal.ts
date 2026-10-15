import { t, tn } from '../../i18n/i18n.ts';

export type CalendarDuration = {
  months: number;
  days: number;
};

type DateOnly = {
  year: number;
  month: number;
  day: number;
};

export type AthleteGoalSummaryModel = {
  configured: boolean;
  name: string;
  targetTime: string;
  dateLabel: string;
  countdownLabel: string;
};

function daysInMonth(year: number, month: number) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function parseDateOnly(value: string): DateOnly | null {
  const match = value.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) return null;
  return { year, month, day };
}

function ordinal(date: DateOnly) {
  return Math.floor(Date.UTC(date.year, date.month - 1, date.day) / 86_400_000);
}

function addCalendarMonths(date: DateOnly, months: number): DateOnly {
  const monthIndex = date.year * 12 + date.month - 1 + months;
  const year = Math.floor(monthIndex / 12);
  const month = monthIndex - year * 12 + 1;
  return { year, month, day: Math.min(date.day, daysInMonth(year, month)) };
}

export function calendarMonthsAndDays(startValue: string, endValue: string): CalendarDuration | null {
  const start = parseDateOnly(startValue);
  const end = parseDateOnly(endValue);
  if (!start || !end || ordinal(start) > ordinal(end)) return null;

  let months = (end.year - start.year) * 12 + end.month - start.month;
  let anchor = addCalendarMonths(start, months);
  if (ordinal(anchor) > ordinal(end)) {
    months -= 1;
    anchor = addCalendarMonths(start, months);
  }

  return { months, days: ordinal(end) - ordinal(anchor) };
}

function durationText(duration: CalendarDuration) {
  const months = duration.months > 0 ? tn(duration.months, '{count} month', '{count} months') : '';
  const days = duration.days > 0 ? tn(duration.days, '{count} day', '{count} days') : '';
  if (months && days) return t('{months} {days}', { months, days });
  return months || days;
}

export function formatGoalCountdown(targetDate: string, today: string) {
  const target = parseDateOnly(targetDate);
  const current = parseDateOnly(today);
  if (!target || !current) return t('Target date not set');

  const comparison = ordinal(target) - ordinal(current);
  if (comparison === 0) return t('Goal is today');

  const duration = comparison > 0
    ? calendarMonthsAndDays(today, targetDate)
    : calendarMonthsAndDays(targetDate, today);
  if (!duration) return t('Target date not set');

  const label = durationText(duration);
  return comparison > 0 ? t('{label} remaining', { label }) : t('Goal passed {label} ago', { label });
}

export function localTodayDateOnly(now = new Date()) {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatDateOnly(value: string) {
  const parsed = parseDateOnly(value);
  if (!parsed) return '';
  return `${String(parsed.day).padStart(2, '0')}/${String(parsed.month).padStart(2, '0')}/${parsed.year}`;
}

export function buildAthleteGoalSummary(
  goal: { goalName?: string | null; goalDate?: string | null; goalTargetTime?: string | null },
  today: string,
): AthleteGoalSummaryModel {
  const name = goal.goalName?.trim() ?? '';
  if (!name) {
    return { configured: false, name: '', targetTime: '', dateLabel: '', countdownLabel: t('No goal configured') };
  }

  const goalDate = goal.goalDate?.trim() ?? '';
  const dateLabel = formatDateOnly(goalDate);
  return {
    configured: true,
    name,
    targetTime: goal.goalTargetTime?.trim() ?? '',
    dateLabel,
    countdownLabel: dateLabel ? formatGoalCountdown(goalDate, today) : t('Target date not set'),
  };
}
