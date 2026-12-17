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

/** Where an athlete stands with the import of their past runs. */
export type HistoryImportStatus = {
  /** Athlete side only: false hides the Home card and the screen. Always true for a coach. */
  available: boolean;
  /** The athlete's watch is connected; without it the runs have nowhere to go. */
  connected: boolean;
  monthsBack: number;
  /** ISO UTC; null until the athlete said they asked Garmin for the file. */
  requestedAt?: string | null;
  /** ISO UTC; when the coach last asked the athlete for their past runs (push + Home card); null when never. */
  invitedAt?: string | null;
  /** The last finished import; all empty when none, or after it was undone. */
  importedAt?: string | null;
  importId?: string | null;
  runsAdded?: number | null;
  importedBy?: 'athlete' | 'coach' | string | null;
};

/** Whose runs: an athlete of the coach's club, or the signed-in athlete's own. */
export type HistoryImportTarget = { athleteId: string } | 'me';

function base(target: HistoryImportTarget): string {
  return target === 'me' ? '/api/me/history-import' : `/api/coach/athletes/${encodeURIComponent(target.athleteId)}/history-import`;
}

/** One batch of activity files from the athlete's Garmin export. apply=false only previews. */
export async function importHistoryFiles(target: HistoryImportTarget, importId: string, apply: boolean, files: HistoryImportFile[]) {
  const response = await apiClient.post<HistoryImportBatchResponse>(`${base(target)}/files`, { importId, apply, files });
  return response.data;
}

/** Called once after the last applied batch: marks the athlete as imported. */
export async function completeHistoryImport(target: HistoryImportTarget, importId: string) {
  const response = await apiClient.post<HistoryImportStatus>(`${base(target)}/${encodeURIComponent(importId)}/complete`);
  return response.data;
}

export async function fetchHistoryImportStatus(target: HistoryImportTarget) {
  const response = await apiClient.get<HistoryImportStatus>(base(target));
  return response.data;
}

/** Coach side: asks the athlete to bring in their past runs (one push and the Home card). 409 without a watch connection. */
export async function inviteHistoryImport(athleteId: string) {
  const response = await apiClient.post<HistoryImportStatus>(`${base({ athleteId })}/invite`);
  return response.data;
}

/** Athlete side: "I asked Garmin for the file". */
export async function markHistoryFileRequested() {
  const response = await apiClient.post<HistoryImportStatus>(`${base('me')}/requested`);
  return response.data;
}

/** Coach side: removes exactly the runs that import wrote. */
export async function undoHistoryImport(athleteId: string, importId: string) {
  const response = await apiClient.delete<{ importId: string; removed: number }>(
    `${base({ athleteId })}/${encodeURIComponent(importId)}`,
  );
  return response.data;
}
