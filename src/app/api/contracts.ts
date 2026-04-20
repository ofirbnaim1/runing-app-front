export type DashboardRange = 'this-week' | 'last-week' | 'this-month';

export interface ApiErrorResponse {
  success?: boolean;
  message?: string;
  errorType?: string;
  statusCode?: number;
}

export interface PaginationDto {
  returnedCount: number;
  hasMore: boolean;
  nextCursor: string | null;
}

export interface WorkoutSummaryListItemDto {
  activityId: string;
  workoutName: string;
  sport: string;
  date: string;
  activityDate: string;
  totalTime: string;
  totalTimeSeconds: number;
  totalDistanceKm: number;
  avgHr: number;
  avgPace: string;
}

export interface WorkoutSearchResponseDto {
  items: WorkoutSummaryListItemDto[];
  pagination: PaginationDto;
}

export interface WorkoutSplitDto {
  stepIndex: number;
  intensity: string;
  durationType: string;
  plannedDistanceKm: number;
  plannedTimeSeconds: number;
  actualDistanceKm: number;
  actualTimeSeconds: number;
  actualTime: string;
  actualAvgPace: string;
  avgHr: number;
}

export interface WorkoutLapDto {
  lapIndex: number;
  distanceKm: number;
  time: string;
  timeSeconds: number;
  avgHr: number;
}

export interface WorkoutDetailsDto {
  activityId: string;
  workoutName: string;
  sport: string;
  date: string;
  activityDate: string;
  totalTime: string;
  totalTimeSeconds: number;
  totalDistanceKm: number;
  avgHr: number;
  avgPace: string;
  splits: WorkoutSplitDto[];
  laps: WorkoutLapDto[];
}

export interface DashboardSyncStateDto {
  connected: boolean;
  status: 'disconnected' | 'syncing' | 'ready' | string;
  initialBackfillCompleted: boolean;
  source: string;
}

export interface DashboardPeriodDto {
  label: string;
  startDate: string;
  endDate: string;
  totalDistanceKm: number;
  totalTimeSeconds: number;
  totalTimeMinutes: number;
  totalRuns: number;
  avgHr: number;
  avgPace: string;
}

export interface DashboardChangeSetDto {
  distancePct: number;
  durationPct: number;
  paceImprovementPct: number;
  avgHrDelta: number;
}

export interface DashboardMileagePointDto {
  label: string;
  currentDate: string;
  comparisonDate: string;
  currentDistanceKm: number;
  comparisonDistanceKm: number;
}

export interface DashboardInsightDto {
  headline: string;
  body: string;
}

export interface HomeDashboardDto {
  range: DashboardRange;
  sync: DashboardSyncStateDto;
  currentPeriod: DashboardPeriodDto;
  comparisonPeriod: DashboardPeriodDto;
  changes: DashboardChangeSetDto;
  weeklyMileage: DashboardMileagePointDto[];
  recentWorkouts: WorkoutSummaryListItemDto[];
  insight: DashboardInsightDto;
}

export interface WorkoutSearchParams {
  athleteEmail: string;
  activityId?: string;
  workoutName?: string;
  date?: string;
  dateFrom?: string;
  dateTo?: string;
}
