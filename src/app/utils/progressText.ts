// Wording of the Progress screen: period names, "compared with the same point" text, number formats and the
// athlete's gendered phrasing. Pure (no React), so it runs under `node --test`.
import { getLang, getLocale, ltr, t, tk } from '../i18n/i18n.ts';
import { formatDurationUnits } from './formatters.ts';
import { normalizeGender } from './me.ts';
import type { PaceKind, PeriodWindow, ProgressPeriod } from './progressPeriods.ts';

export const PERIOD_OPTIONS: ReadonlyArray<{ value: ProgressPeriod; label: string }> = [
  { value: 'week', label: tk('Week') },
  { value: 'month', label: tk('Month') },
  { value: 'quarter', label: tk('3 months') },
  { value: 'half', label: tk('Half year') },
  { value: 'year', label: tk('Year') },
];

export const PACE_KIND_OPTIONS: ReadonlyArray<{ value: PaceKind; label: string; runs: string }> = [
  { value: 'easy', label: tk('Easy runs'), runs: tk('The easy runs') },
  { value: 'long', label: tk('Long runs'), runs: tk('The long runs') },
  { value: 'threshold', label: tk('Threshold'), runs: tk('The threshold runs') },
];

export type GenderForms = { male: string; female: string; neutral: string };

/** The athlete's own phrasing: male / female in Hebrew, the neutral "/ת" form when the gender is unknown. */
export function byGender(gender: unknown, forms: GenderForms): string {
  if (getLang() !== 'he') return t(forms.neutral);
  const normalized = normalizeGender(gender);
  return t(normalized === 'male' ? forms.male : normalized === 'female' ? forms.female : forms.neutral);
}

// ---- dates ----

function dateOf(key: string): Date {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day);
}

/** "October" (in the UI language). */
export function monthName(key: string): string {
  return new Intl.DateTimeFormat(getLocale(), { month: 'long' }).format(dateOf(key));
}

/** "Oct" for narrow axis labels. */
export function shortMonthName(key: string): string {
  return new Intl.DateTimeFormat(getLocale(), { month: 'short' }).format(dateOf(key));
}

/** One-letter weekday for the week axis ("S", "M" / "א׳", "ב׳"). */
export function narrowWeekday(key: string): string {
  return new Intl.DateTimeFormat(getLocale(), { weekday: 'narrow' }).format(dateOf(key));
}

/** "Monday" / "יום שני". */
export function weekdayName(key: string): string {
  return new Intl.DateTimeFormat(getLocale(), { weekday: 'long' }).format(dateOf(key));
}

/** "19.10": how a runner dates a day. */
export function dayMonth(key: string): string {
  const date = dateOf(key);
  return `${date.getDate()}.${date.getMonth() + 1}`;
}

/** "4.10–10.10": the seven days of the week starting on `key`, kept left to right. */
export function weekRange(key: string): string {
  const end = dateOf(key);
  end.setDate(end.getDate() + 6);
  return ltr(`${dayMonth(key)}–${end.getDate()}.${end.getMonth() + 1}`);
}

function yearOf(key: string) {
  return key.slice(0, 4);
}

// ---- period names ----

/** Hero caption: "October to date", "Last 3 months". */
export function heroLabel(window: PeriodWindow): string {
  switch (window.period) {
    case 'week':
      return t('This week to date');
    case 'month':
      return t('{month} to date', { month: monthName(window.start) });
    case 'quarter':
      return t('Last 3 months');
    case 'half':
      return t('Last half year');
    default:
      return t('{year} to date', { year: yearOf(window.start) });
  }
}

/** The period now, as a short name: "This week", "October", "2026". */
export function currentPeriodName(window: PeriodWindow): string {
  switch (window.period) {
    case 'week':
      return t('This week');
    case 'month':
      return monthName(window.start);
    case 'quarter':
      return t('Last 3 months');
    case 'half':
      return t('Last half year');
    default:
      return yearOf(window.start);
  }
}

/** The period before, as a short name: "Last week", "September", "2025". */
export function previousPeriodName(window: PeriodWindow): string {
  switch (window.period) {
    case 'week':
      return t('Last week');
    case 'month':
      return monthName(window.prevStart);
    case 'quarter':
      return t('The 3 months before');
    case 'half':
      return t('The half year before');
    default:
      return yearOf(window.prevStart);
  }
}

/** The end of the hero delta: "than the same day last week". */
export function sameTimeText(window: PeriodWindow): string {
  switch (window.period) {
    case 'week':
      return t('than the same day last week');
    case 'month':
      return t('than the same date in {month}', { month: monthName(window.prevStart) });
    case 'quarter':
      return t('than the 3 months before');
    case 'half':
      return t('than the half year before');
    default:
      return t('than the same date of {year}', { year: yearOf(window.prevStart) });
  }
}

// ---- numbers ----

/** Km with at most one decimal and thousands separators ("91.7", "1,240"). */
export function formatKm(km: number): string {
  const value = Math.round(km * 10) / 10;
  return new Intl.NumberFormat(getLocale(), { maximumFractionDigits: Math.abs(value) >= 100 ? 0 : 1 }).format(value);
}

/** Running time as hours and minutes ("12:05"). */
export function formatHoursMinutes(seconds: number): string {
  const minutes = Math.max(0, Math.round(seconds / 60));
  return ltr(`${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`);
}

/** A pace difference: "12s" under two minutes, else "2m5s". */
export function formatPaceGap(seconds: number): string {
  const gap = Math.abs(Math.round(seconds));
  return ltr(formatDurationUnits(gap));
}

/** A "nice" axis top and three ticks (0, half, top) for a km chart. */
export function kmAxis(maxValue: number): { max: number; ticks: number[] } {
  const raw = Math.max(1, maxValue * 1.08);
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 7.5, 8, 10].map((factor) => factor * magnitude).find((candidate) => candidate * 2 >= raw) ?? 10 * magnitude;
  const max = step * 2;
  return { max, ticks: [0, step, max] };
}

/**
 * A pace axis (seconds per km) with a little room around the values: round 10-second ends and an even
 * span, so the middle tick is round too (5:30 / 5:50 / 6:10, never 5:55).
 */
export function paceAxis(paces: ReadonlyArray<number>): { min: number; max: number; ticks: number[] } {
  const min = Math.floor((Math.min(...paces) - 6) / 10) * 10;
  let max = Math.ceil((Math.max(...paces) + 6) / 10) * 10;
  if (((max - min) / 10) % 2 === 1) max += 10;
  return { min, max, ticks: [min, (min + max) / 2, max] };
}

/**
 * A planned title carries its day at the end ("FRTK·8K - Fri 27", "EASY·4K - Tue 17/11"); a table that shows the date
 * in its own place drops it, so the day is not said twice. The name itself is never cut.
 */
export function withoutDaySuffix(name: string): string {
  return name.replace(/\s+-\s+(Sun|Mon|Tue|Wed|Thu|Fri|Sat)\s+\d{1,2}(\/\d{1,2})?\s*$/, '').trim();
}
