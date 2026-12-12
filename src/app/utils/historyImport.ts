import type { HistoryImportFileResult, HistoryImportOutcome } from '../api/history-import';

/** How far back an import reaches. The server enforces the same window on each run's own date. */
export const HISTORY_IMPORT_MONTHS = 3;
/** Files per request and raw bytes per request: the JSON body stays well under the API's 6 MB limit. */
export const HISTORY_IMPORT_BATCH_FILES = 6;
export const HISTORY_IMPORT_BATCH_BYTES = 2_500_000;
/** A single activity file above this cannot travel in one request and is reported as unreadable. */
export const HISTORY_IMPORT_MAX_FILE_BYTES = 4_000_000;

export type HistoryImportCounts = Record<HistoryImportOutcome, number>;

export const emptyHistoryImportCounts = (): HistoryImportCounts => ({ added: 0, duplicate: 0, not_run: 0, too_old: 0, invalid: 0 });

export function countHistoryImportOutcomes(results: ReadonlyArray<Pick<HistoryImportFileResult, 'outcome'>>): HistoryImportCounts {
  const counts = emptyHistoryImportCounts();
  for (const result of results) {
    if (result.outcome in counts) counts[result.outcome] += 1;
  }
  return counts;
}

/**
 * The first moment an activity file may have been created to be worth sending: the window, with two
 * days of slack for time zones. The server decides by the run's own local day.
 */
export function historyImportNotBefore(now: Date): Date {
  const start = new Date(now.getTime());
  start.setMonth(start.getMonth() - HISTORY_IMPORT_MONTHS);
  start.setDate(start.getDate() - 2);
  return start;
}

/**
 * The file probably belongs to another athlete: the app already holds runs in the window, the file adds
 * runs there, and not one of the file's runs is a run the app knows.
 */
export function looksLikeAnotherAthlete(counts: HistoryImportCounts, runsAlreadyInWindow: number): boolean {
  return runsAlreadyInWindow > 0 && counts.added > 0 && counts.duplicate === 0;
}

export function newHistoryImportId(): string {
  const random = typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  return `hi-${random}`.toLowerCase();
}
