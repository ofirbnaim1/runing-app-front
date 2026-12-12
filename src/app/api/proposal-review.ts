import { apiClient } from './client';

// GET /api/coach/proposal-review?from&to (backend CoachProposalReviewController): every scheduled workout of the
// range next to what the week proposal suggested for it when it was approved.

/** What the week proposal suggested (backend AssignmentProposal). `kind` "none" = the proposal had nothing there. */
export interface ProposalReviewSnapshot {
  date: string;
  kind: string;
  slot?: string | null;
  distanceKm?: number | null;
  name?: string | null;
  code?: string | null;
  templateId?: string | null;
  targetMode?: string | null;
  paceSeconds?: number | null;
  mode?: string | null;
  /** unchanged / minor / replaced / added */
  verdict: string;
  /** null = stored when the run was approved from the proposal; "week" = paired when read with the week's saved proposal (scheduled from another screen). */
  source?: string | null;
  /** What differs from the run as it is now: day / kind / workout / code / distance. */
  changes?: string[] | null;
  /** Why the engine proposed it (from the week's saved proposal). */
  why?: string | null;
}

export interface ProposalReviewRow {
  assignedWorkoutId: string;
  athleteId: string;
  scheduledDate: string;
  name: string;
  code: string;
  workoutType: string;
  distanceKm?: number | null;
  sourceTemplateId?: string | null;
  origin?: string | null;
  createdAt: string;
  /** null = scheduled outside the week proposal. */
  proposal?: ProposalReviewSnapshot | null;
}

export interface ProposalReviewResponse {
  from: string;
  to: string;
  rows: ProposalReviewRow[];
  /** The week proposal's key sessions nothing was scheduled for. */
  unscheduled?: Array<{ athleteId: string; weekStart: string; pick: WeekProposalPick }>;
  /** Athlete-weeks that have a saved proposal. */
  weeks?: Array<{ athleteId: string; weekStart: string; source: string; savedAt: string; frozen?: boolean; context?: WeekProposalContext | null }>;
  /** The coach's own notes on debrief entries. */
  notes?: ProposalReviewNote[];
}

/** The coach's free-text note on one debrief entry (backend ProposalReviewNote). */
export interface ProposalReviewNote {
  athleteId: string;
  weekStart: string;
  itemKey: string;
  text: string;
  updatedAt: string;
}

/** PUT /api/coach/proposal-review/notes: saves the coach's note on one debrief entry; empty text removes it. Returns the athlete-week's notes. */
export async function saveProposalReviewNote(request: { athleteId: string; weekStart: string; itemKey: string; text: string }) {
  const response = await apiClient.put<{ notes: ProposalReviewNote[] }>('/api/coach/proposal-review/notes', request);
  return response.data.notes ?? [];
}

/** Claude's daily reading of the coach's debrief notes (backend ProposalNotesReport, tools/proposal-notes-daily). */
export interface ProposalNotesReport {
  clubId: string;
  /** UTC, yyyy-MM-ddTHH:mm:ssZ */
  createdAt: string;
  notesUntil: string;
  noteCount: number;
  summary: string;
  notes: Array<{
    athleteId: string;
    athleteName: string;
    weekStart: string;
    itemKey: string;
    /** What the proposal suggested and what was scheduled. */
    session: string;
    /** The coach's own note, as written. */
    text: string;
    /** What the note means for the proposal engine. */
    reading: string;
  }>;
  suggestions: Array<{
    /** "s1", "s2"... */
    id: string;
    title: string;
    detail: string;
    /** null = not decided yet */
    decision?: NotesSuggestionDecision | null;
    decidedAt?: string | null;
  }>;
  handledAt?: string | null;
}

export type NotesSuggestionDecision = 'approved' | 'rejected';

/**
 * PUT /api/coach/proposal-review/notes-report/suggestions/{id}: "אישור" / "דחייה" on one suggestion (null = undecided
 * again). The decision is kept for good; once every suggestion is decided the report leaves Today.
 */
export async function decideNotesSuggestion(id: string, decision: NotesSuggestionDecision | null) {
  const response = await apiClient.put<ProposalNotesReportResponse>(
    `/api/coach/proposal-review/notes-report/suggestions/${encodeURIComponent(id)}`,
    { decision: decision ?? '' },
  );
  return response.data;
}

/** open = it waits on Today under "לטיפול" (not marked handled). report = null before the first one. */
export interface ProposalNotesReportResponse {
  report: ProposalNotesReport | null;
  open: boolean;
}

/** GET /api/coach/proposal-review/notes-report */
export async function getProposalNotesReport() {
  const response = await apiClient.get<ProposalNotesReportResponse>('/api/coach/proposal-review/notes-report');
  return response.data;
}

/** PUT /api/coach/proposal-review/notes-report/handled: "טופל" — the report leaves Today until the next one. */
export async function markProposalNotesReportHandled() {
  const response = await apiClient.put<ProposalNotesReportResponse>('/api/coach/proposal-review/notes-report/handled');
  return response.data;
}

export type ProposalBuildState = 'queued' | 'building' | 'review' | 'releasing' | 'released' | 'failed';

/** One built suggestion of a run, with its live check of the coming week (backend ProposalBuildChange). */
export interface ProposalBuildChange {
  /** "c1", "c2"... */
  id: string;
  title: string;
  summary: string;
  /** Why it was not built; then there is nothing to decide. */
  notBuilt?: string | null;
  frontPr?: number | null;
  backPr?: number | null;
  tests: string;
  changed: Array<{ name: string; lines: string[] }>;
  unchangedCount: number;
  watch: string[];
  decision?: NotesSuggestionDecision | null;
}

/**
 * The automatic build of the suggestions the coach approved (backend ProposalBuildRun): built on his own computer,
 * each change with tests and a live check, waiting for his decision and for "לייצור".
 */
export interface ProposalBuildRun {
  id: string;
  state: ProposalBuildState;
  requestedAt: string;
  updatedAt: string;
  /** One line from the computer: why it failed, or what went live. */
  message?: string | null;
  suggestions: Array<{ key: string; title: string; detail: string }>;
  changes: ProposalBuildChange[];
  liveCheckWeekStart?: string | null;
  liveCheckAthletes: number;
  releaseRequestedAt?: string | null;
  releasedAt?: string | null;
}

/** open = it shows on Today ("שינויים לאישור"). run = null before the first one. */
export interface ProposalBuildResponse {
  run: ProposalBuildRun | null;
  open: boolean;
}

/** GET /api/coach/proposal-review/build */
export async function getProposalBuild() {
  const response = await apiClient.get<ProposalBuildResponse>('/api/coach/proposal-review/build');
  return response.data;
}

/** PUT /api/coach/proposal-review/build/changes/{id}: "אישור" / "דחייה" on one built change (null = undecided again). */
export async function decideBuildChange(id: string, decision: NotesSuggestionDecision | null) {
  const response = await apiClient.put<ProposalBuildResponse>(
    `/api/coach/proposal-review/build/changes/${encodeURIComponent(id)}`,
    { decision: decision ?? '' },
  );
  return response.data;
}

/** POST /api/coach/proposal-review/build/release: "לייצור" — the approved changes go live, the rejected ones close. */
export async function releaseProposalBuild() {
  const response = await apiClient.post<ProposalBuildResponse>('/api/coach/proposal-review/build/release');
  return response.data;
}

/** POST /api/coach/proposal-review/build/retry: "ניסיון נוסף" on a failed run. */
export async function retryProposalBuild() {
  const response = await apiClient.post<ProposalBuildResponse>('/api/coach/proposal-review/build/retry');
  return response.data;
}

/** PUT /api/coach/proposal-review/build/handled: "טופל" — a released or failed run leaves Today. */
export async function markProposalBuildHandled() {
  const response = await apiClient.put<ProposalBuildResponse>('/api/coach/proposal-review/build/handled');
  return response.data;
}

export async function getProposalReview(from: string, to?: string) {
  const response = await apiClient.get<ProposalReviewResponse>('/api/coach/proposal-review', {
    params: to ? { from, to } : { from },
  });
  return response.data;
}

/** One of the week proposal's own quality sessions or long runs (backend WeekProposalPick). */
export interface WeekProposalPick {
  date: string;
  /** quality / long */
  kind: string;
  templateId?: string | null;
  code?: string | null;
  name?: string | null;
  distanceKm?: number | null;
  /** Why the engine picked it. */
  why?: string | null;
}

/** What the week proposal was built from, in the engine's own words (backend WeekProposalContext). */
export interface WeekProposalContext {
  phase?: string | null;
  reason?: string | null;
  whyLines?: string[] | null;
  notes?: string[] | null;
  proposedKm?: number | null;
  targetKm?: number | null;
  seasonWeek?: number | null;
  seasonWeeks?: number | null;
  goalName?: string | null;
  goalDate?: string | null;
  goalKm?: number | null;
}

export interface SaveWeekProposalSnapshotsRequest {
  weekStart: string;
  /** frozen = the coach already scheduled a key session that week: the saved proposal is kept for good. */
  athletes: Array<{ athleteId: string; frozen: boolean; picks: WeekProposalPick[]; context?: WeekProposalContext | null }>;
}

/** POST /api/coach/week-proposal-snapshots: every key session of the week, from any screen, is measured against it. */
export async function saveWeekProposalSnapshots(payload: SaveWeekProposalSnapshotsRequest) {
  const response = await apiClient.post<{ saved: number }>('/api/coach/week-proposal-snapshots', payload);
  return response.data;
}
