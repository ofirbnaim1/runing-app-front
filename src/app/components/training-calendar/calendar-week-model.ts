// Pure helpers of the merged Calendar ("לוח": week + month). One model for both views: the athlete's
// week (`buildAthleteWeek`) gives each day its entries (planned workouts with their run, and unplanned
// runs) and the week totals. No React, no clock: callers pass `todayKey`.
import type { AthleteWorkoutListItemDto, WorkoutSummaryListItemDto } from '../../api/contracts';
import type { ExecutionStatus } from '../../api/execution-status';
import { t, tn } from '../../i18n/i18n.ts';
import { addDaysToKey, buildAthleteWeek, weekStartKey, type AthleteWeek, type WeekDay, type WeekEntry, type WeekTotals } from '../../utils/athleteWeek.ts';

/** The five statuses of the app for a week entry. A past plan with no run and no score reads "Missed". */
export function getEntryStatus(entry: Pick<WeekEntry, 'state' | 'assignedWorkoutId'>): ExecutionStatus {
  switch (entry.state) {
    case 'done': return 'completed';
    case 'partial': return 'completed';
    case 'missed':
    case 'open': return 'missed';
    case 'cancelled': return 'cancelled';
    case 'extra': return 'unplanned';
    default: return 'planned';
  }
}

export type DayDot = { key: string; status: ExecutionStatus; filled: boolean };

/** One dot per workout of the day: outline = still planned (or cancelled), filled = something happened. */
export function getDayDots(day: Pick<WeekDay, 'entries'>): DayDot[] {
  return day.entries.map((entry) => {
    const status = getEntryStatus(entry);
    return { key: entry.id, status, filled: status !== 'planned' && status !== 'cancelled' };
  });
}

/** Whole weeks (Sunday first) of the range [rangeStart, rangeEnd], each built from the loaded plan and runs. */
export function buildRangeWeeks(input: {
  rangeStart: string;
  rangeEnd: string;
  todayKey: string;
  planned: ReadonlyArray<AthleteWorkoutListItemDto>;
  runs: ReadonlyArray<WorkoutSummaryListItemDto>;
}): AthleteWeek[] {
  const weeks: AthleteWeek[] = [];
  let cursor = weekStartKey(input.rangeStart);
  while (cursor && cursor <= input.rangeEnd) {
    weeks.push(buildAthleteWeek({ weekStart: cursor, todayKey: input.todayKey, planned: input.planned, runs: input.runs }));
    cursor = addDaysToKey(cursor, 7);
  }
  return weeks;
}

/** 21 -> "21", 21.46 -> "21.5": whole numbers stay clean, no trailing ".0". */
export function kmText(km: number): string {
  const rounded = Math.round(km * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

/** "21 מתוך 48 ק"מ" with a plan, "21 ק"מ" without, '' for a week with neither plan nor run. */
export function formatWeekKm(totals: Pick<WeekTotals, 'doneKm' | 'plannedKm'>): string {
  // Over plan: "72 ק"מ · תוכננו 29" — "72 מתוך 29" reads as a typo.
  if (totals.plannedKm > 0 && totals.doneKm > totals.plannedKm) {
    return t('{done} km · {planned} planned', { done: kmText(totals.doneKm), planned: kmText(totals.plannedKm) });
  }
  if (totals.plannedKm > 0) return t('{done} of {planned} km', { done: kmText(totals.doneKm), planned: kmText(totals.plannedKm) });
  if (totals.doneKm > 0) return t('{km} km total', { km: kmText(totals.doneKm) });
  return '';
}

/** Header count of a day with several workouts ("2 אימונים"); '' for one workout or none. */
export function formatDayCount(count: number): string {
  return count > 1 ? tn(count, '{count} workouts on the day', '{count} workouts on the day') : '';
}

/** Share of the planned km already run, 0..1, for the thin bar of the week summary. */
export function weekProgressFraction(totals: Pick<WeekTotals, 'doneKm' | 'plannedKm'>): number {
  if (!(totals.plannedKm > 0)) return 0;
  return Math.min(Math.max(totals.doneKm / totals.plannedKm, 0), 1);
}

/** Week of the day inside a list of weeks; undefined when the day is outside the loaded range. */
export function findWeekOfDay(weeks: readonly AthleteWeek[], dayKey: string): AthleteWeek | undefined {
  return weeks.find((week) => dayKey >= week.weekStart && dayKey <= week.weekEnd);
}

export function findDay(weeks: readonly AthleteWeek[], dayKey: string): WeekDay | undefined {
  return findWeekOfDay(weeks, dayKey)?.days.find((day) => day.dayKey === dayKey);
}
