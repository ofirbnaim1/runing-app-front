import type { AthleteFeedbackDto } from '../api/contracts';

/** How far back the coach's pain card looks, in local days (today included): the inbox's pain_reported window (TrainingRules.PainReportedDays). */
export const PAIN_REPORT_DAYS = 7;

export type PainReportRow = { date: string; athleteFeedback?: AthleteFeedbackDto | null };

function addDays(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + days));
  return date.toISOString().slice(0, 10);
}

/**
 * The athlete's runs with a pain report in the last PAIN_REPORT_DAYS days, newest first.
 * Every run counts, planned or not, so a pain report on an unplanned run is never hidden.
 */
export function recentPainReports<T extends PainReportRow>(rows: readonly T[], todayIso: string, days = PAIN_REPORT_DAYS): T[] {
  const from = addDays(todayIso, -(days - 1));
  const seen = new Set<T>();
  return rows
    .filter((row) => {
      const day = (row.date || '').slice(0, 10);
      if (!row.athleteFeedback?.pain || day < from || day > todayIso || seen.has(row)) return false;
      seen.add(row);
      return true;
    })
    .sort((left, right) => {
      const byDate = right.date.slice(0, 10).localeCompare(left.date.slice(0, 10));
      if (byDate) return byDate;
      const at = (row: T) => row.athleteFeedback?.updatedAt || row.athleteFeedback?.submittedAt || '';
      return at(right).localeCompare(at(left));
    });
}
