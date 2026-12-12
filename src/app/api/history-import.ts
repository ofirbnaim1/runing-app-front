import { apiClient } from './client';

/** What happened (apply) or would happen (preview) to one activity file. */
export type HistoryImportOutcome = 'added' | 'duplicate' | 'not_run' | 'too_old' | 'invalid';

export type HistoryImportFileResult = {
  name: string;
  outcome: HistoryImportOutcome;
  activityId?: string | null;
  /** Athlete-local day of the run, yyyy-MM-dd. */
  date?: string | null;
  startTimeUtc?: string | null;
  distanceKm?: number | null;
  durationSeconds?: number | null;
};

export type HistoryImportBatchResponse = {
  importId: string;
  applied: boolean;
  /** The import window, athlete-local days. */
  fromDate: string;
  toDate: string;
  /** Runs the app held inside the window before the request. */
  runsAlreadyInWindow: number;
  files: HistoryImportFileResult[];
};

export type HistoryImportFile = { name: string; contentBase64: string };

/** One batch of activity files from the athlete's Garmin export. apply=false only previews. */
export async function importHistoryFiles(athleteId: string, importId: string, apply: boolean, files: HistoryImportFile[]) {
  const response = await apiClient.post<HistoryImportBatchResponse>(
    `/api/coach/athletes/${encodeURIComponent(athleteId)}/history-import/files`,
    { importId, apply, files },
  );
  return response.data;
}

/** Removes exactly the runs that import wrote. */
export async function undoHistoryImport(athleteId: string, importId: string) {
  const response = await apiClient.delete<{ importId: string; removed: number }>(
    `/api/coach/athletes/${encodeURIComponent(athleteId)}/history-import/${encodeURIComponent(importId)}`,
  );
  return response.data;
}
