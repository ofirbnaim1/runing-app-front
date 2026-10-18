import type { AthleteWeeklySummaryResponse } from '../api/planning-contracts';
import { getWeekStart, shiftWeek } from './coachGlass.ts';

// The 12-week "planned vs done" chart of the athlete view (performance tab). One bar pair per week,
// built from the weekly summaries the coach endpoint already serves (plannedDistanceKm, distanceKm, targetKm).

export const PLANNED_VS_DONE_WEEKS = 12;

export type PlannedVsDoneWeek = {
  weekStart: string;
  /** null while the week could not be loaded. */
  plannedKm: number | null;
  doneKm: number | null;
  targetKm: number | null;
  isCurrentWeek: boolean;
  /** Bar heights as 0-100 of the tallest value in the chart. */
  plannedHeight: number;
  doneHeight: number;
  /** True when the week has no plan and no run. */
  empty: boolean;
};

/** Week starts (Sunday) from the oldest to the current week, `count` of them. */
export function listWeekStarts(todayIso: string, count = PLANNED_VS_DONE_WEEKS): string[] {
  const current = getWeekStart(todayIso);
  return Array.from({ length: count }, (_, index) => shiftWeek(current, index - (count - 1)));
}

function finiteOrNull(value: number | null | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** Oldest first. `summaries` is keyed by week start; a missing entry is a week that failed to load. */
export function buildPlannedVsDoneWeeks(
  weekStarts: ReadonlyArray<string>,
  summaries: Readonly<Record<string, AthleteWeeklySummaryResponse | null | undefined>>,
  todayIso: string,
): PlannedVsDoneWeek[] {
  const currentWeek = getWeekStart(todayIso);
  const raw = weekStarts.map((weekStart) => {
    const summary = summaries[weekStart];
    return {
      weekStart,
      plannedKm: summary ? finiteOrNull(summary.plannedDistanceKm) ?? 0 : null,
      doneKm: summary ? finiteOrNull(summary.distanceKm) ?? 0 : null,
      targetKm: finiteOrNull(summary?.targetKm),
      isCurrentWeek: weekStart === currentWeek,
    };
  });
  const tallest = Math.max(0, ...raw.flatMap((week) => [week.plannedKm ?? 0, week.doneKm ?? 0]));
  const height = (value: number | null) => (tallest > 0 && value ? Math.max(4, Math.round((value / tallest) * 100)) : 0);
  return raw.map((week) => ({
    ...week,
    plannedHeight: height(week.plannedKm),
    doneHeight: height(week.doneKm),
    empty: (week.plannedKm ?? 0) === 0 && (week.doneKm ?? 0) === 0,
  }));
}

/** Done over planned across the weeks that had a plan, as a whole percent; null when nothing was planned. */
export function summarizePlannedVsDone(weeks: ReadonlyArray<PlannedVsDoneWeek>): { plannedKm: number; doneKm: number; percent: number | null } {
  const planned = weeks.reduce((sum, week) => sum + (week.plannedKm ?? 0), 0);
  const done = weeks.reduce((sum, week) => sum + (week.doneKm ?? 0), 0);
  return { plannedKm: planned, doneKm: done, percent: planned > 0 ? Math.round((done / planned) * 100) : null };
}
