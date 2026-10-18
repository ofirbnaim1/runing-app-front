import type { CoachDayReportResponse, CoachDayUnplannedRun } from '../../api/day-report-contracts.ts';
import { addDaysIso } from './assignment-board.ts';

// S7-08: the "לא מתוכנן" filter on the scheduled-workouts list. Unplanned runs are not assignments,
// so they come from the coach day report (one request per day), flattened to rows here.

/** Longest span the filter loads (one request per day). */
export const UNPLANNED_MAX_DAYS = 31;
/** Span when the coach has not picked dates. */
export const UNPLANNED_DEFAULT_DAYS = 14;

export type UnplannedRunRow = {
  key: string;
  date: string;
  athleteId: string;
  athleteName: string;
  athleteEmail: string;
  run: CoachDayUnplannedRun;
};

/** Days to load, newest first: the picked range (clamped to today and to 31 days), else the last 14. */
export function unplannedDays(dateFrom: string, dateTo: string, today: string): { days: string[]; clamped: boolean } {
  const end = dateTo && dateTo < today ? dateTo : today;
  let start = dateFrom || addDaysIso(end, -(UNPLANNED_DEFAULT_DAYS - 1));
  if (start > end) return { days: [], clamped: false };
  let clamped = false;
  const earliest = addDaysIso(end, -(UNPLANNED_MAX_DAYS - 1));
  if (start < earliest) {
    start = earliest;
    clamped = true;
  }
  const days: string[] = [];
  for (let day = end; day >= start; day = addDaysIso(day, -1)) days.push(day);
  return { days, clamped };
}

/** Unplanned runs of all the loaded days, newest day first, then by athlete name. */
export function flattenUnplannedRuns(
  reports: ReadonlyArray<Pick<CoachDayReportResponse, 'date' | 'athletes'>>,
  filter: { athleteId?: string; groupId?: string } = {},
): UnplannedRunRow[] {
  const rows: UnplannedRunRow[] = [];
  reports.forEach((report) => {
    (report.athletes ?? []).forEach((athlete) => {
      if (filter.athleteId && athlete.athleteId !== filter.athleteId) return;
      if (filter.groupId && !(athlete.groupIds ?? []).includes(filter.groupId) && athlete.groupId !== filter.groupId) return;
      (athlete.unplannedRuns ?? []).forEach((run) => {
        rows.push({
          key: `${report.date}:${athlete.athleteId}:${run.activityId}`,
          date: report.date,
          athleteId: athlete.athleteId,
          athleteName: athlete.displayName || athlete.email,
          athleteEmail: athlete.email,
          run,
        });
      });
    });
  });
  return rows.sort((a, b) => b.date.localeCompare(a.date) || a.athleteName.localeCompare(b.athleteName));
}
