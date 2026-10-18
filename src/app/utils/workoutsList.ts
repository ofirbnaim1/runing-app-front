// Pure helpers for the Glass Workouts list: status tabs (backed by the D1 `executionStatus`
// filter), date-range presets and the range summary card. No React, no fetching.
import { getLocale, t, tk } from '../i18n/i18n.ts';
import { toExecutionStatusFilter, type ExecutionStatus } from '../api/execution-status.ts';

export type WorkoutsTab = 'all' | 'done' | 'partial' | 'planned' | 'missed' | 'unplanned';

export const WORKOUTS_TABS: ReadonlyArray<{ value: WorkoutsTab; label: string; statuses: readonly ExecutionStatus[] }> = [
  { value: 'all', label: tk('All'), statuses: [] },
  { value: 'done', label: tk('Done'), statuses: ['completed'] },
  { value: 'partial', label: tk('Partial'), statuses: ['partial'] },
  { value: 'missed', label: tk('Missed'), statuses: ['missed'] },
  { value: 'planned', label: tk('Planned'), statuses: ['planned'] },
  { value: 'unplanned', label: tk('Unplanned'), statuses: ['unplanned'] },
];

/** Reads the `?status=` query value; anything unknown is "all". */
export function parseWorkoutsTab(value: string | null | undefined): WorkoutsTab {
  const normalized = (value || '').trim().toLowerCase();
  return WORKOUTS_TABS.some((tab) => tab.value === normalized) ? (normalized as WorkoutsTab) : 'all';
}

/** The `executionStatus` query value for a tab, or undefined for "all" (no filter). */
export function getWorkoutsTabFilter(tab: WorkoutsTab): string | undefined {
  const statuses = WORKOUTS_TABS.find((item) => item.value === tab)?.statuses ?? [];
  const filter = toExecutionStatusFilter(statuses);
  return filter || undefined;
}

/**
 * Activity search (`GET /api/workouts`) can only return completed / partial / unplanned runs,
 * so the Planned and Missed tabs skip it; "Done" narrows it to linked runs.
 */
export function getActivitySearchFilter(tab: WorkoutsTab): { skip: boolean; executionStatus?: string } {
  if (tab === 'planned' || tab === 'missed') return { skip: true };
  return { skip: false, executionStatus: getWorkoutsTabFilter(tab) };
}

export type WorkoutsRangePreset = 'all' | 'week' | 'month' | 'last-month' | '90d' | 'custom';

export type DateRange = { start: string; end: string };

function toIsoDay(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/** Full month name (0-11) in the active language. */
function monthName(index: number): string {
  return new Date(2000, index, 1).toLocaleDateString(getLocale(), { month: 'long' });
}

/** Inclusive yyyy-MM-dd bounds for a preset; weeks start on Sunday (backend convention). */
export function resolveRangePreset(preset: WorkoutsRangePreset, today: Date): DateRange | null {
  const base = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  switch (preset) {
    case 'week': {
      const start = new Date(base);
      start.setDate(base.getDate() - base.getDay());
      const end = new Date(start);
      end.setDate(start.getDate() + 6);
      return { start: toIsoDay(start), end: toIsoDay(end) };
    }
    case 'month':
      return {
        start: toIsoDay(new Date(base.getFullYear(), base.getMonth(), 1)),
        end: toIsoDay(new Date(base.getFullYear(), base.getMonth() + 1, 0)),
      };
    case 'last-month':
      return {
        start: toIsoDay(new Date(base.getFullYear(), base.getMonth() - 1, 1)),
        end: toIsoDay(new Date(base.getFullYear(), base.getMonth(), 0)),
      };
    case '90d': {
      const start = new Date(base);
      start.setDate(base.getDate() - 89);
      return { start: toIsoDay(start), end: toIsoDay(base) };
    }
    default:
      return null;
  }
}

export function getRangePresetLabel(preset: WorkoutsRangePreset, today: Date): string {
  switch (preset) {
    case 'week':
      return t('This week');
    case 'month':
      return monthName(today.getMonth());
    case 'last-month':
      return monthName((today.getMonth() + 11) % 12);
    case '90d':
      return t('Last 90 days');
    case 'custom':
      return t('Custom');
    default:
      return t('All time');
  }
}

/** Title of the summary card, e.g. "October so far" or "Last 90 days". */
export function getRangeSummaryTitle(preset: WorkoutsRangePreset, today: Date): string {
  if (preset === 'month') return t('{month} so far', { month: monthName(today.getMonth()) });
  if (preset === 'week') return t('This week so far');
  if (preset === 'custom') return t('Selected range');
  return getRangePresetLabel(preset, today);
}

/** Day key used for filtering and display: the athlete's local day when the API sends it. */
export function getWorkoutDayKey(item: { localDate?: string | null; date: string }): string {
  const local = (item.localDate || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(local)) return local;
  return (item.date || '').trim().slice(0, 10);
}

export function isWithinRange(dayKey: string, start: string, end: string): boolean {
  if (!dayKey) return !start && !end;
  return (!start || dayKey >= start) && (!end || dayKey <= end);
}

export type WorkoutsSummaryRow = {
  activityId: string | null;
  assignedWorkoutId: string | null;
  distanceMeters: number | null;
  durationSeconds: number | null;
  executionStatus: ExecutionStatus | null;
  hasActualMetrics: boolean;
};

export type WorkoutsRangeSummary = {
  runs: number;
  distanceKm: number;
  durationSeconds: number;
  /** Total time / total distance of the counted runs, null without distance. */
  avgPaceSecondsPerKm: number | null;
  /** Done (completed + partial) planned workouts over planned workouts that are done or missed. */
  planDonePercent: number | null;
  /** The two counts behind planDonePercent, e.g. "3/4 on plan". */
  planDone: number;
  planDue: number;
};

function positive(value: number | null | undefined) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
}

export function summarizeWorkoutsRange(rows: readonly WorkoutsSummaryRow[]): WorkoutsRangeSummary {
  const counted = new Set<string>();
  let distanceMeters = 0;
  let durationSeconds = 0;
  let pacedMeters = 0;
  let pacedSeconds = 0;
  let planDone = 0;
  let planDue = 0;

  rows.forEach((row) => {
    if (row.assignedWorkoutId) {
      if (row.executionStatus === 'completed' || row.executionStatus === 'partial') {
        planDone += 1;
        planDue += 1;
      } else if (row.executionStatus === 'missed') {
        planDue += 1;
      }
    }

    if (!row.hasActualMetrics || !row.activityId || counted.has(row.activityId)) return;
    counted.add(row.activityId);
    const meters = positive(row.distanceMeters);
    const seconds = positive(row.durationSeconds);
    distanceMeters += meters;
    durationSeconds += seconds;
    if (meters > 0 && seconds > 0) {
      pacedMeters += meters;
      pacedSeconds += seconds;
    }
  });

  return {
    runs: counted.size,
    distanceKm: distanceMeters / 1000,
    durationSeconds,
    avgPaceSecondsPerKm: pacedMeters > 0 ? pacedSeconds / (pacedMeters / 1000) : null,
    planDonePercent: planDue > 0 ? Math.round((planDone / planDue) * 100) : null,
    planDone,
    planDue,
  };
}
