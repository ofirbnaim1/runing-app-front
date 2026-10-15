// Roster week strip (B6): seven small marks, Sunday first, one per day of the athlete's week.
// Each status has its own shape (filled, half, ×, hollow, small dot, empty) as well as a colour,
// and a spoken label such as "Tue: missed". Pure, no React, so it runs under `node --test`.

export const WEEK_STRIP_STATUSES = ['done', 'partial', 'missed', 'planned', 'unplanned_run', 'rest'] as const;

export type WeekStripStatus = (typeof WEEK_STRIP_STATUSES)[number];

/** How a day is read aloud and in the tooltip. */
export const WEEK_STRIP_STATUS_WORDS: Readonly<Record<WeekStripStatus, string>> = {
  done: 'done',
  partial: 'partly done',
  missed: 'missed',
  planned: 'planned',
  unplanned_run: 'unplanned run',
  rest: 'rest',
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

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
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
    byDate.set(date, {
      date,
      weekday,
      initial: weekday.charAt(0),
      status,
      label: `${weekday}: ${WEEK_STRIP_STATUS_WORDS[status]}`,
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
    .map((status) => `${counts.get(status)} ${WEEK_STRIP_STATUS_WORDS[status]}`)
    .join(' · ');
}
