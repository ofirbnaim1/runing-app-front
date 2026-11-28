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
