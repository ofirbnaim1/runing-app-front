import { apiClient } from './client';

// Training metrics that drive paces and heart-rate targets, with where each value came from, and
// the proposals that wait for the coach (backend docs/garmin-metrics.md). At this stage nothing
// from Garmin, the calculator or the athlete reaches the profile without the coach's approval.
// Values are whole numbers: bpm, or whole seconds per km for the threshold pace.

export type AthleteMetricKey = 'maxHr' | 'restingHr' | 'lthr' | 'thresholdPaceSeconds' | 'easyPaceSeconds';
export type AthleteMetricSource = 'coach' | 'garmin' | 'derived' | 'athlete';
export type MetricProposalStatus = 'pending' | 'approved' | 'rejected' | 'superseded';
export type MetricProposalReason = 'garmin_resting_hr' | 'garmin_vo2max' | 'activity_max_hr' | 'activity_max_hr_review' | 'athlete_edit' | 'race_result' | 'onboarding_result' | 'easy_runs';
export type AthleteMetricUnit = 'bpm' | 'sec_per_km';

// Numbers come from DynamoDB as whole numbers or doubles; utils/athleteMetrics reads them defensively.
export interface MetricProposalEvidenceDto {
  date?: string | null;
  restingHr7d?: number | null;
  days?: number | null;
  vo2Max?: number | null;
  previousVo2Max?: number | null;
  vdot?: number | null;
  activityId?: string | null;
  maxHr?: number | null;
  athleteEmail?: string | null;
  /** race_result: where the race came from. */
  origin?: 'activity' | 'personal_record' | 'onboarding' | null;
  /** race_result: the standard distance in km (5, 10, 21.0975, 42.195). */
  distanceKm?: number | null;
  timeSeconds?: number | null;
  raceName?: string | null;
  /** race_result: the athlete typed the record in their own profile. */
  athleteEntered?: boolean | null;
  /** athlete_edit from the onboarding without a result: the easy pace the threshold pace was derived from (via vdot). */
  easyPaceSeconds?: number | null;
  assignedWorkoutId?: string | null;
  /** easy_runs: the easy runs behind the suggestion. */
  runCount?: number | null;
  medianPaceSeconds?: number | null;
  rangeFastSeconds?: number | null;
  rangeSlowSeconds?: number | null;
  /** easy_runs: the runs were faster than the fast end of the range, so the VDOT looks too low. */
  vdotLow?: boolean | null;
  /** activity_max_hr_review: the max HR came from a run imported from the past. */
  imported?: boolean | null;
  /** race_result from an activity (coach list): approving writes it as the distance's new personal record. */
  newPersonalRecord?: boolean | null;
  /** race_result from an activity: the record went into the profile when the run synced; a wrong result puts the previous one back. */
  recordSaved?: boolean | null;
  /** Athlete-entered record: the record that sets the paces, when it is not the one typed. */
  bestDistanceKm?: number | null;
  bestTimeSeconds?: number | null;
  /** Athlete-entered record: a watch race on the same day (its activityId is set too). */
  sameDayRaceName?: string | null;
}

export interface MetricProposalDto {
  proposalId: string;
  athleteId: string;
  /** Coach lists only. */
  athleteName?: string | null;
  metric: AthleteMetricKey;
  unit: AthleteMetricUnit;
  proposedValue: number;
  currentValue: number | null;
  source: AthleteMetricSource;
  reason: MetricProposalReason;
  evidence?: MetricProposalEvidenceDto | null;
  status: MetricProposalStatus;
  createdAt: string;
  decidedAt: string | null;
  /** Hidden from the athlete. */
  decidedBy?: string | null;
  appliedValue: number | null;
  rejectReason: string | null;
}

export interface AthleteMetricValueDto {
  value: number;
  source: AthleteMetricSource;
  updatedAt: string | null;
  updatedBy: string | null;
}

export interface AthleteGarminMetricsDto {
  vo2Max: number | null;
  vo2MaxDate: string | null;
  fitnessAge: number | null;
  restingHr7d: number | null;
  restingHrDate: string | null;
  observedMaxHr: number | null;
  observedMaxHrDate: string | null;
  observedMaxHrActivityId: string | null;
  updatedAt: string | null;
}

export interface AthleteMetricHistoryEntryDto {
  at: string;
  metric: AthleteMetricKey;
  oldValue: number | null;
  /** null when the proposal was rejected. */
  newValue: number | null;
  source: AthleteMetricSource;
  actor: string | null;
  proposalId: string | null;
}

export interface AthleteMetricsDto {
  athleteId: string;
  current: Partial<Record<AthleteMetricKey, AthleteMetricValueDto | null>>;
  garmin: AthleteGarminMetricsDto | null;
  pending: MetricProposalDto[];
  /** Newest first, at most 50. */
  history: AthleteMetricHistoryEntryDto[];
  /** The newest race the coach approved as a personal record (last 30 days); Home celebrates it once. */
  newPersonalRecord?: NewPersonalRecordDto | null;
}

export interface NewPersonalRecordDto {
  proposalId: string;
  /** 5 / 10 / 21.0975 / 42.195. */
  distanceKm: number;
  timeSeconds: number;
  date: string;
  approvedAt: string;
}

export interface CoachMetricProposalsDto {
  items: MetricProposalDto[];
  pendingCount: number;
}

export interface ApproveMetricProposalResponseDto {
  proposal: MetricProposalDto;
  applied: { metric: AthleteMetricKey; value: number; previousValue: number | null };
  recomputeQueued: boolean;
}

// Coach (club-scoped). Reads are never cached: a decision elsewhere must show at once.

export async function fetchCoachMetricProposals(query: { status?: 'pending' | 'all'; athleteId?: string } = {}) {
  const response = await apiClient.get<CoachMetricProposalsDto>('/api/coach/metric-proposals', {
    params: { status: query.status ?? 'pending', ...(query.athleteId ? { athleteId: query.athleteId } : {}) },
  });
  return response.data;
}

export async function approveMetricProposal(proposalId: string, value?: number) {
  const response = await apiClient.post<ApproveMetricProposalResponseDto>(
    `/api/coach/metric-proposals/${encodeURIComponent(proposalId)}/approve`,
    value == null ? {} : { value },
  );
  return response.data;
}

/** `keepRecord`: only the paces are turned down, the race time is right, so a faster race still becomes the record. */
export async function rejectMetricProposal(proposalId: string, reason?: string, keepRecord?: boolean) {
  const response = await apiClient.post<{ proposal: MetricProposalDto }>(
    `/api/coach/metric-proposals/${encodeURIComponent(proposalId)}/reject`,
    { ...(reason ? { reason } : {}), ...(keepRecord ? { keepRecord } : {}) },
  );
  return response.data;
}

export async function fetchCoachAthleteMetrics(athleteId: string) {
  const response = await apiClient.get<AthleteMetricsDto>(`/api/coach/athletes/${encodeURIComponent(athleteId)}/metrics`);
  return response.data;
}

// Athlete

export async function fetchMyMetrics() {
  const response = await apiClient.get<AthleteMetricsDto>('/api/athlete/metrics');
  return response.data;
}

/** The athlete's own edit of a core metric becomes a proposal for the coach (202). */
export async function proposeMyMetric(metric: AthleteMetricKey, value: number) {
  const response = await apiClient.post<{ proposal: MetricProposalDto }>('/api/athlete/metric-proposals', { metric, value });
  return response.data;
}
