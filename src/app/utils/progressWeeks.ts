// Pure helpers for the Progress screen ("Weekly" tab): the like-for-like comparison ("at the same point of
// the week"), the one-sentence summary, the chart range and the week-by-week table rows. No React, so it
// runs under `node --test`.
import { t } from '../i18n/i18n.ts';
import type { WorkoutSummaryListItemDto } from '../api/contracts';
import { addDaysToKey, getRunDay, getWeekStartKey, type WeekHistoryPoint, type WeeklyBaselineMode } from './weeklySummary.ts';

export const PROGRESS_RANGES = [4, 12, 26] as const;
export type ProgressRange = (typeof PROGRESS_RANGES)[number];
export const DEFAULT_PROGRESS_RANGE: ProgressRange = 12;
export const TABLE_PREVIEW_ROWS = 6;

type RunLike = Pick<WorkoutSummaryListItemDto, 'activityId' | 'activityDate' | 'date' | 'totalDistanceKm' | 'totalTimeSeconds'> & { localDate?: string | null };

export type WeekTotals = { km: number; seconds: number; runs: number };

function finite(value: number | null | undefined) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
}

/** Totals of the runs of a week up to (and including) day offset `lastOffset` (0 = Sunday .. 6); 6 = the whole week. */
export function totalsThrough(runs: ReadonlyArray<RunLike>, weekStart: string, lastOffset = 6): WeekTotals {
  const end = addDaysToKey(weekStart, Math.max(0, Math.min(6, lastOffset)));
  let km = 0;
  let seconds = 0;
  let count = 0;
  for (const run of runs) {
    const day = getRunDay(run);
    if (!day || day < weekStart || day > end) continue;
    km += finite(run.totalDistanceKm);
    seconds += finite(run.totalTimeSeconds);
    count += 1;
  }
  return { km: Math.round(km * 10) / 10, seconds: Math.round(seconds), runs: count };
}

/** Day offset (0..6) of `today` inside the week that starts at `weekStart`; 6 for any other week (a closed week is compared whole). */
export function pointOffset(weekStart: string, today: Date = new Date()): number {
  const todayKey = getWeekStartKey(today);
  return todayKey === weekStart ? today.getDay() : 6;
}

/** The baseline for the shown week at the same point: last week, or the average of the 4 weeks before it. */
export function baselineThrough(runs: ReadonlyArray<RunLike>, weekStart: string, mode: WeeklyBaselineMode, lastOffset: number): WeekTotals | null {
  const count = mode === 'last-week' ? 1 : 4;
  const weeks = Array.from({ length: count }, (_, index) => addDaysToKey(weekStart, -7 * (index + 1)));
  // No history before the first run: nothing to compare with.
  const days = runs.map(getRunDay).filter(Boolean).sort();
  if (days.length === 0 || getWeekStartKey(days[0]) >= weekStart) return null;
  const used = weeks.filter((start) => start >= getWeekStartKey(days[0]));
  if (used.length === 0) return null;
  const totals = used.map((start) => totalsThrough(runs, start, lastOffset));
  const n = totals.length;
  return {
    km: Math.round((totals.reduce((sum, item) => sum + item.km, 0) / n) * 10) / 10,
    seconds: Math.round(totals.reduce((sum, item) => sum + item.seconds, 0) / n),
    runs: Math.round((totals.reduce((sum, item) => sum + item.runs, 0) / n) * 10) / 10,
  };
}

function km1(value: number) {
  return (Math.round(Math.abs(value) * 10) / 10).toFixed(1);
}

export type ProgressSentenceInput = {
  actualKm: number;
  /** Planned (or target) km of the shown week; 0 / null = nothing planned. */
  plannedKm: number | null;
  /** This week minus the baseline at the same point; null without a baseline. */
  deltaKm: number | null;
  baselineMode: WeeklyBaselineMode;
  isCurrentWeek: boolean;
};

/** "21 of 48 km this week." + "4 km more than last week at the same point." */
export function buildProgressSentence({ actualKm, plannedKm, deltaKm, baselineMode, isCurrentWeek }: ProgressSentenceInput): { lead: string; compare: string } {
  const km = km1(actualKm);
  const planned = plannedKm && plannedKm > 0 ? km1(plannedKm) : null;
  const lead = planned
    ? (isCurrentWeek ? t('{km} of {planned} km this week.', { km, planned }) : t('{km} of {planned} km in that week.', { km, planned }))
    : (isCurrentWeek ? t('{km} km this week.', { km }) : t('{km} km in that week.', { km }));
  if (deltaKm === null) return { lead, compare: '' };
  const base = baselineMode === 'last-week' ? t('than last week') : t('than the 4-week average');
  const same = baselineMode === 'last-week' ? t('Same as last week') : t('Same as the 4-week average');
  const point = isCurrentWeek ? ` ${t('at the same point')}` : '';
  if (Math.abs(deltaKm) < 0.05) return { lead, compare: `${same}${point}.` };
  const diff = km1(deltaKm);
  const text = deltaKm > 0 ? t('{diff} km more {base}', { diff, base }) : t('{diff} km less {base}', { diff, base });
  return { lead, compare: `${text}${point}.` };
}

export type BarTone = 'actual' | 'good' | 'partial' | 'current';

/** Colour of a done bar: the running week is neutral orchid, a closed week is judged against its plan. */
export function weekBarTone(actualKm: number, plannedKm: number | null, isCurrent: boolean): BarTone {
  if (isCurrent) return 'current';
  if (!plannedKm || plannedKm <= 0) return 'actual';
  return actualKm / plannedKm >= 0.85 ? 'good' : 'partial';
}

/** The last `range` weeks of a history built for 26 weeks, newest first (so the chart can put the newest at the left in RTL). */
export function lastWeeksNewestFirst(history: ReadonlyArray<WeekHistoryPoint>, range: number): WeekHistoryPoint[] {
  return history.slice(-range).reverse();
}

export type WeekTableRow = {
  weekStart: string;
  weekEnd: string;
  plannedKm: number;
  km: number;
  seconds: number;
  runs: number;
  kmChangePct: number | null;
  secondsChangePct: number | null;
};

function pct(current: number, previous: number | undefined): number | null {
  if (previous === undefined || previous <= 0) return null;
  return ((current - previous) / previous) * 100;
}

/** One row per week, newest first, with the % change against the week before it (null when that week had no volume). */
export function buildWeekTableRows(history: ReadonlyArray<WeekHistoryPoint>): WeekTableRow[] {
  return history.map((point, index) => {
    const before = history[index - 1];
    return {
      weekStart: point.weekStart,
      weekEnd: addDaysToKey(point.weekStart, 6),
      plannedKm: point.plannedKm,
      km: point.actualKm,
      seconds: point.actualSeconds,
      runs: point.runCount,
      kmChangePct: pct(point.actualKm, before?.actualKm),
      secondsChangePct: pct(point.actualSeconds, before?.actualSeconds),
    };
  }).reverse();
}
