import { t } from '../i18n/i18n.ts';
import { formatWeekRange } from './athleteHistory.ts';

/** A run as the athlete page lists it: its day and the past-runs import that added it (if any). */
export type ImportedRunLike = { date: string; historyImportId?: string | null };

export type ImportedRunsSummary = { count: number; from: string; to: string };

/**
 * The runs a past-runs import added: how many and their first and last day (yyyy-MM-dd). Without an import id, every
 * imported run counts; null when there is none. The coach got "past runs imported" and could not tell which (2026-12-15).
 */
export function summarizeImportedRuns(runs: ReadonlyArray<ImportedRunLike>, importId?: string | null): ImportedRunsSummary | null {
  const days = runs
    .filter((run) => Boolean(run.historyImportId) && (!importId || run.historyImportId === importId))
    .map((run) => run.date.slice(0, 10))
    .filter((day) => /^\d{4}-\d{2}-\d{2}$/.test(day))
    .sort();
  return days.length ? { count: days.length, from: days[0], to: days[days.length - 1] } : null;
}

/** "14.9–14.10", or one day when the import added a single day's runs. */
export function formatImportedRange(summary: Pick<ImportedRunsSummary, 'from' | 'to'>): string {
  return summary.from === summary.to ? formatWeekRange(summary.from, summary.to).split('–')[0] : formatWeekRange(summary.from, summary.to);
}

/** "39 runs were imported" above the athlete page's imported runs; the range follows it, isolated LTR. */
export function describeImportedRuns(summary: Pick<ImportedRunsSummary, 'count'>): string {
  return summary.count === 1 ? t('One run was imported') : t('{count} runs were imported', { count: summary.count });
}
