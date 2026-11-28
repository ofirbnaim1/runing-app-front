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
}

export async function getProposalReview(from: string, to?: string) {
  const response = await apiClient.get<ProposalReviewResponse>('/api/coach/proposal-review', {
    params: to ? { from, to } : { from },
  });
  return response.data;
}
