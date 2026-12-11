import { apiClient } from './client';

// GET /api/coach/proposal-readiness and POST /api/coach/athletes/{id}/threshold-pace/confirm
// (backend CoachProposalReadinessController): the data gaps that weaken an athlete's week proposal.

export type ReadinessGapCode =
  | 'no_level'
  | 'threshold_no_date'
  | 'threshold_old'
  /** The paces hold on a personal record older than six months (nothing newer replaced it); date = the race. */
  | 'record_old'
  | 'record_no_date'
  | 'race_no_season_plan'
  | 'no_season_plan'
  | 'season_week_no_km'
  | 'race_no_priority'
  | 'no_rest_days'
  | 'no_weekly_target';

export interface ReadinessGap {
  /** A code this client does not know is skipped, so an older bundle never prints a raw code. */
  code: ReadinessGapCode | string;
  count?: number | null;
  date?: string | null;
}

export interface ReadinessAthlete {
  athleteId: string;
  /** established / provisional / none */
  level: string;
  vdot?: number | null;
  thresholdPaceSetOn?: string | null;
  /** approved / draft / none */
  seasonPlan: string;
  gaps: ReadinessGap[];
}

export interface ProposalReadinessResponse {
  today: string;
  athletes: ReadinessAthlete[];
}

export async function getProposalReadiness() {
  const response = await apiClient.get<ProposalReadinessResponse>('/api/coach/proposal-readiness');
  return response.data;
}

export async function confirmThresholdPace(athleteId: string) {
  const response = await apiClient.post<ReadinessAthlete>(`/api/coach/athletes/${encodeURIComponent(athleteId)}/threshold-pace/confirm`);
  return response.data;
}
