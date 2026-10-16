// Roster week strip (B6): seven small marks, Sunday first, one per day of the athlete's week.
// Each status has its own shape (filled, half, ×, hollow, small dot, empty) as well as a colour,
// and a spoken label such as "Tue: missed". Pure, no React, so it runs under `node --test`.

import { t, tk, tn } from '../i18n/i18n.ts';

export const WEEK_STRIP_STATUSES = ['done', 'partial', 'missed', 'planned', 'unplanned_run', 'rest'] as const;

export type WeekStripStatus = (typeof WEEK_STRIP_STATUSES)[number];

/** How a day is read aloud and in the tooltip (English keys: render with t()). */
export const WEEK_STRIP_STATUS_WORDS: Readonly<Record<WeekStripStatus, string>> = {
  done: tk('done'),
  partial: tk('partly done'),
  missed: tk('missed'),
  planned: tk('planned'),
  unplanned_run: tk('unplanned run'),
  rest: tk('rest'),
};

export type WeekStripDay = {
  date: string;
  /** "Tue" */
  weekday: string;
  /** "T", shown under the mark. */
  initial: string;
  status: WeekStripStatus;
  /** "Tue: missed" */
  label: string;
  isToday: boolean;
};

const WEEKDAYS = [tk('Sun'), tk('Mon'), tk('Tue'), tk('Wed'), tk('Thu'), tk('Fri'), tk('Sat')] as const;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** A backend status as one of the six strip statuses; anything unknown reads as rest. */
export function normalizeWeekDayStatus(status: string | null | undefined): WeekStripStatus {
  const key = (status ?? '').trim().toLowerCase();
  return (WEEK_STRIP_STATUSES as readonly string[]).includes(key) ? (key as WeekStripStatus) : 'rest';
}

function weekdayOf(iso: string): string | null {
  const match = ISO_DATE.exec(iso);
  if (!match) return null;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return Number.isNaN(date.getTime()) ? null : WEEKDAYS[date.getUTCDay()];
}

/**
 * The strip for one athlete: valid days only, one per date, in date order, at most seven. Empty
 * when the roster sent no days (an older backend), so the caller can hide the strip.
 */
export function buildWeekStrip(
  weekDays: ReadonlyArray<{ date?: string | null; status?: string | null }> | null | undefined,
  todayIso = '',
): WeekStripDay[] {
  const byDate = new Map<string, WeekStripDay>();
  (Array.isArray(weekDays) ? weekDays : []).forEach((day) => {
    const date = (day?.date ?? '').trim().slice(0, 10);
    const weekday = weekdayOf(date);
    if (!weekday || byDate.has(date)) return;
    const status = normalizeWeekDayStatus(day?.status);
    const weekdayLabel = t(weekday);
    byDate.set(date, {
      date,
      weekday: weekdayLabel,
      initial: weekdayLabel.charAt(0),
      status,
      label: t('{weekday}: {status}', { weekday: weekdayLabel, status: t(WEEK_STRIP_STATUS_WORDS[status]) }),
      isToday: date === todayIso,
    });
  });
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date)).slice(0, 7);
}

/** "2 done · 1 missed · 3 planned": the week in one line, statuses in strip order, rest left out. */
export function summarizeWeekStrip(days: ReadonlyArray<Pick<WeekStripDay, 'status'>>): string {
  const counts = new Map<WeekStripStatus, number>();
  days.forEach((day) => counts.set(day.status, (counts.get(day.status) ?? 0) + 1));
  return WEEK_STRIP_STATUSES
    .filter((status) => status !== 'rest' && counts.get(status))
    .map((status) => {
      const count = counts.get(status) ?? 0;
      switch (status) {
        case 'done': return tn(count, '{count} done', '{count} done');
        case 'partial': return tn(count, '{count} partly done', '{count} partly done');
        case 'missed': return t('{count} missed', { count });
        case 'planned': return t('{count} planned', { count });
        default: return t('{count} unplanned run', { count });
      }
    })
    .join(' · ');
}
