import type { PlanVsActualWeekResponse } from '../api/planning-contracts';
import { t } from '../i18n/i18n.ts';
import { formatMonthDay } from './coachGlass.ts';

// The 13-week "planned vs done" chart of the athlete view (performance tab) and the phone peek. One bar pair per
// week, from GET /api/coach/athletes/{id}/plan-vs-actual (one call for the whole range).

export const PLANNED_VS_DONE_WEEKS = 13;

export type PlannedVsDoneWeek = {
  weekStart: string;
  plannedKm: number;
  doneKm: number;
  targetKm: number | null;
  isCurrentWeek: boolean;
  /** Bar heights as 0-100 of the tallest value in the chart. */
  plannedHeight: number;
  doneHeight: number;
  /** The week's target as 0-100 on the same scale; 0 when the week has no target. */
  targetHeight: number;
  /** Done of planned as a whole percent; null when nothing was planned. */
  percent: number | null;
  /** True when the week has no plan and no run. */
  empty: boolean;
};

function finite(value: number | null | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
}

/** Oldest first, as the endpoint returns them. */
export function buildPlannedVsDoneWeeks(weeks: ReadonlyArray<PlanVsActualWeekResponse> | null | undefined, options: { withTarget?: boolean } = {}): PlannedVsDoneWeek[] {
  const list = Array.isArray(weeks) ? weeks : [];
  const raw = list.map((week) => ({
    weekStart: week.weekStart,
    plannedKm: Math.round(finite(week.plannedKm) * 10) / 10,
    doneKm: Math.round(finite(week.doneKm) * 10) / 10,
    targetKm: typeof week.targetKm === 'number' && Number.isFinite(week.targetKm) ? week.targetKm : null,
    isCurrentWeek: Boolean(week.isCurrentWeek),
  }));
  const tallest = Math.max(0, ...raw.flatMap((week) => [week.plannedKm, week.doneKm, options.withTarget ? (week.targetKm ?? 0) : 0]));
  const height = (value: number) => (tallest > 0 && value > 0 ? Math.max(4, Math.round((value / tallest) * 100)) : 0);
  return raw.map((week) => ({
    ...week,
    plannedHeight: height(week.plannedKm),
    doneHeight: height(week.doneKm),
    targetHeight: week.targetKm !== null && week.targetKm > 0 ? height(week.targetKm) : 0,
    percent: week.plannedKm > 0 ? Math.round((week.doneKm / week.plannedKm) * 100) : null,
    empty: week.plannedKm === 0 && week.doneKm === 0,
  }));
}

/** Done over planned across the weeks that had a plan, as a whole percent; null when nothing was planned. */
export function summarizePlannedVsDone(weeks: ReadonlyArray<PlannedVsDoneWeek>): { plannedKm: number; doneKm: number; percent: number | null } {
  const planned = weeks.reduce((sum, week) => sum + week.plannedKm, 0);
  const done = weeks.reduce((sum, week) => sum + week.doneKm, 0);
  return { plannedKm: planned, doneKm: done, percent: planned > 0 ? Math.round((done / planned) * 100) : null };
}

/** Finished weeks that had a target: how many of them reached it. The running week is not counted. */
export function summarizeTargetHits(weeks: ReadonlyArray<PlannedVsDoneWeek>): { hit: number; of: number } {
  const counted = weeks.filter((week) => !week.isCurrentWeek && week.targetKm !== null && week.targetKm > 0);
  return { hit: counted.filter((week) => week.doneKm >= (week.targetKm ?? 0)).length, of: counted.length };
}

/** The tapped (or hovered) week in one line: "Week of Oct 4: planned 40, done 36 · 90%". */
export function describePlannedVsDoneWeek(week: PlannedVsDoneWeek): string {
  const values = { label: formatMonthDay(week.weekStart), planned: week.plannedKm, done: week.doneKm };
  const line = week.isCurrentWeek
    ? t('This week so far: planned {planned}, done {done}', values)
    : t('Week of {label}: planned {planned}, done {done}', values);
  return week.percent !== null ? `${line} · ${week.percent}%` : line;
}
