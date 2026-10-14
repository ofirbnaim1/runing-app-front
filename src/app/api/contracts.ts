import type { ExecutionStatus } from './execution-status';

export type DashboardRange = 'this-week' | 'last-week' | 'this-month';

export interface ApiErrorResponse {
  success?: boolean;
  message?: string;
  errorType?: string;
  statusCode?: number;
}

export type GarminConnectionStatus =
  | 'never_connected'
  | 'disconnected'
  | 'syncing'
  | 'connected'
  | 'reconnect_required'
  | 'error'
  | string;

export interface GarminConnectionStatusDto {
  connected: boolean;
  athleteEmail: string | null;
  lastSyncAt: string | null;
  needsReconnect: boolean;
  status: GarminConnectionStatus;
  errorCode: string | null;
  errorMessage: string | null;
}

export interface GarminAuthorizationStartResponseDto {
  authorizationUrl: string;
}

export interface SessionBootstrapDto {
  authenticated: boolean;
  athleteEmail: string | null;
  garmin: GarminConnectionStatusDto | null;
}

export interface AuthUserDto {
  userId: string;
  email: string;
  firstName: string;
  lastName: string;
  fullName: string;
  displayName: string;
  profileImageUrl: string;
  phone: string;
  city: string;
  country: string;
}

export interface AuthClubMembershipDto {
  clubId: string;
  name: string;
  role: string;
}

export interface AuthClubDto {
  clubId: string;
  clubName: string;
}

export interface AuthActiveClubDto {
  clubId: string;
  clubName: string;
  role: string;
  permissions: string[];
}

export interface AuthMeDto {
  isAuthenticated: boolean;
  mustChangePassword: boolean;
  isGlobalOwner?: boolean;
  user: AuthUserDto;
  role: string;
  permissions: string[];
  club: AuthClubDto | null;
  coachEmail: string;
  athleteEmail: string;
  // Backward-compatibility fields (non-canonical)
  clubs?: AuthClubMembershipDto[];
  activeClub?: AuthActiveClubDto;
  activeClubId?: string;
  activeRole?: string;
}

export interface AuthLoginDto {
  accessToken: string;
  mustChangePassword: boolean;
  isGlobalOwner?: boolean;
  user: AuthUserDto;
  role: string;
  permissions: string[];
  club: AuthClubDto | null;
  coachEmail: string;
  athleteEmail: string;
}

export interface CreateOwnerClubRequestDto {
  clubName: string;
}

export interface CreateOwnerClubResponseDto {
  clubId: string;
  clubName: string;
  createdAt: string;
}

export interface OwnerClubListItemDto {
  clubId: string;
  clubName: string;
  createdAt: string;
  coachCount: number;
  athleteCount: number;
}

export interface OwnerClubMemberSummaryDto {
  userId: string;
  email: string;
  firstName: string;
  lastName: string;
  fullName: string;
  role: string;
  status: string;
}

export interface OwnerClubDetailDto {
  clubId: string;
  clubName: string;
  createdAt: string;
  coachCount: number;
  athleteCount: number;
  coaches: OwnerClubMemberSummaryDto[];
}

export interface AddOwnerClubCoachRequestDto {
  email: string;
  firstName: string;
  lastName: string;
}

export interface AddOwnerClubCoachResponseDto {
  userId: string;
  clubId: string;
  email: string;
  firstName: string;
  lastName: string;
  fullName: string;
  role: string;
  // Only set when this request created the coach's password; shown once.
  temporaryPassword?: string;
}

// Returned once by a password reset. The temporary password must be changed at the first sign-in.
export interface MemberPasswordResetResponseDto {
  userId: string;
  clubId: string;
  email: string;
  role: string;
  temporaryPassword: string;
  temporaryPasswordExpiresAtUtc: string;
}

export interface ChangePasswordRequestDto {
  currentPassword: string;
  newPassword: string;
}

export interface PersonalRecordEntryDto {
  timeSeconds: number | null;
  date: string;
  eventLocation: string;
  notes: string;
}

export interface PersonalRecordSetDto {
  fiveKm: PersonalRecordEntryDto;
  tenKm: PersonalRecordEntryDto;
  halfMarathon: PersonalRecordEntryDto;
  marathon: PersonalRecordEntryDto;
}

export interface MyProfileDto {
  userId: string;
  clubId: string;
  email: string;
  role: string;
  firstName: string;
  lastName: string;
  fullName: string;
  profileImageUrl: string;
  dateOfBirth: string;
  age: number | null;
  phone: string;
  address: string;
  workplaceName: string;
  bio: string;
  preferredDistance: string;
  weeklyMileageKm: number | null;
  notes: string;
  goalName: string;
  goalDate: string;
  goalTargetTime: string;
  hasAthleteProfile: boolean;
  maxPaceSecondsPerKm: number | null;
  base10kPaceSeconds: number | null;
  maxHr: number | null;
  personalRecords: PersonalRecordSetDto;
  personalBests: {
    fiveKm: number | null;
    tenKm: number | null;
    halfMarathon: number | null;
    marathon: number | null;
  };
}

export interface UpdateMyProfileRequestDto {
  firstName: string;
  lastName: string;
  fullName: string;
  email: string;
  profileImageUrl: string;
  dateOfBirth: string;
  age: number | null;
  phone: string;
  address: string;
  workplaceName: string;
  bio: string;
  preferredDistance: string;
  weeklyMileageKm: number | null;
  notes: string;
  goalName: string;
  goalDate: string;
  goalTargetTime: string;
  maxPaceSecondsPerKm: number | null;
  base10kPaceSeconds: number | null;
  maxHr: number | null;
  personalRecords: PersonalRecordSetDto;
  personalBests: {
    fiveKm: number | null;
    tenKm: number | null;
    halfMarathon: number | null;
    marathon: number | null;
  };
}

export interface MyGoalDto {
  goalName: string;
  goalDate: string;
  goalTargetTime: string;
}

export interface UpdateMyGoalRequestDto {
  goalName: string;
  goalDate: string;
  goalTargetTime: string;
}

export interface CreateProfileImageUploadUrlRequestDto {
  fileName: string;
  contentType: string;
  fileSizeBytes: number;
}

export interface ProfileImageUploadUrlResponseDto {
  uploadUrl: string;
  objectKey: string;
  profileImageUrl: string;
}

export interface ClubMemberItemDto {
  userId: string;
  athleteId: string;
  firstName: string;
  lastName: string;
  fullName: string;
  email: string;
  role: string;
  status: string;
  dateOfBirth: string;
  age: number | null;
  profileImageUrl: string;
  createdAt: string;
}

export interface ClubMembersDto {
  clubId: string;
  clubName: string;
  owners: ClubMemberItemDto[];
  coaches: ClubMemberItemDto[];
  athletes: ClubMemberItemDto[];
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
  actualRunDistanceKm?: number | null;
  actualRunDurationSeconds?: number | null;
  actualRunAvgPaceSecondsPerKm?: number | null;
  source?: string;
  isPlanned?: boolean;
  plannedWorkoutKey?: string | null;
  assignedWorkoutId?: string | null;
  /** Backend-computed; read with readExecutionStatus(). */
  executionStatus?: ExecutionStatus | null;
  /** D1: the athlete's local calendar day of the run (yyyy-MM-dd). Prefer it over `date` for placing runs on days. */
  localDate?: string | null;
  /** D1: UTC start time (ISO). */
  startTimeUtc?: string | null;
  /** D2: compliance score 0–1 of the linked plan, null when not linked or not evaluated. */
  complianceScore?: number | null;
}

export interface WorkoutSearchResponseDto {
  items: WorkoutSummaryListItemDto[];
  pagination: PaginationDto;
}

export type AthleteWorkoutItemType = 'planned' | 'activity' | string;
export type AthleteWorkoutItemStatus = 'scheduled' | 'completed' | string;

export interface AthleteWorkoutListItemDto {
  id: string;
  type: AthleteWorkoutItemType;
  status: AthleteWorkoutItemStatus;
  title: string;
  scheduledDate: string;
  completedAt: string | null;
  activityId: string | null;
  assignedWorkoutId: string | null;
  plannedWorkoutKey: string | null;
  distanceMeters: number | null;
  durationSeconds: number | null;
  targetSummary: string;
  source: string;
  comparisonAvailable: boolean;
  /** Backend-computed; read with readExecutionStatus(). */
  executionStatus?: ExecutionStatus | null;
  /** D2: stored compliance summary, null when not linked or not evaluated. */
  compliance?: WorkoutComplianceSummaryDto | null;
}

export interface AthleteWorkoutListResponseDto {
  items: AthleteWorkoutListItemDto[];
}

export interface WorkoutSplitDto {
  stepIndex: number;
  intensity: string;
  durationType: string;
  plannedNotes: string;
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
  avgPace: string;
  workoutStepIndex: number | null;
  lapTrigger: string;
  intensity: string;
}

export interface WorkoutStepActualSummaryDto {
  lapCount: number;
  distanceKm: number;
  timeSeconds: number;
  time: string;
  avgPace: string;
  avgHr: number;
}

export interface WorkoutStepDeltaDto {
  isReliable: boolean;
  metricType: string;
  plannedValue: number;
  actualValue: number;
  differenceValue: number;
  plannedDisplay: string;
  actualDisplay: string;
  differenceDisplay: string;
}

export interface WorkoutStepPaceCandidateDto {
  source: string;
  pace: number;
  paceMin: number;
  paceMax: number;
  display: string;
}

export interface WorkoutStepGroupDto {
  stepIndex: number;
  displayOrder?: number;
  originalPlannedStepIndex?: number;
  isInsideRepeat?: boolean;
  repeatParentStepIndex?: number | null;
  repeatCount?: number | null;
  repeatChildIndex?: number | null;
  repeatChildCount?: number | null;
  repeatIterationIndex?: number | null;
  intensity: string;
  durationType: string;
  plannedDistanceKm: number;
  plannedTimeSeconds: number;
  plannedNotes: string;
  hasActualData: boolean;
  hasReliableMapping: boolean;
  actualSummary: WorkoutStepActualSummaryDto;
  delta: WorkoutStepDeltaDto;
  primaryComparisonType: string;
  plannedPrimaryValue: number;
  actualPrimaryValue: number;
  primaryDelta: number;
  plannedPrimaryDisplay: string;
  actualPrimaryDisplay: string;
  primaryDeltaDisplay: string;
  primaryDeltaIsReliable: boolean;
  primaryDeltaUnavailableReason: string;
  plannedPace: number;
  plannedPaceMin: number;
  plannedPaceMax: number;
  plannedPaceDisplay: string;
  plannedPaceSource: string;
  actualPace: number;
  actualPaceDisplay: string;
  paceDelta: number;
  paceDeltaDisplay: string;
  paceDeltaIsReliable: boolean;
  paceDeltaUnavailableReason: string;
  availablePlannedPaceSources: string[];
  selectedPlannedPaceSource: string;
  plannedPaceCandidates: WorkoutStepPaceCandidateDto[];
  actualLaps: WorkoutLapDto[];
}

export interface WorkoutPlannedVsActualDto {
  mode: string;
  hasPlannedSteps: boolean;
  hasReliableMapping: boolean;
  fallbackReason: string;
  groups: WorkoutStepGroupDto[];
  unassignedActualLaps: WorkoutLapDto[];
}

export interface WorkoutDetailsDto {
  activityId: string;
  displayTitle: string;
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
  plannedVsActual: WorkoutPlannedVsActualDto;
  source?: string;
  isPlanned?: boolean;
  plannedWorkoutKey?: string | null;
  assignedWorkoutId?: string | null;
  /** Backend-computed; read with readExecutionStatus(). */
  executionStatus?: ExecutionStatus | null;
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
  avgHr: number | null;
  avgPace: string;
}

export interface DashboardChangeSetDto {
  distancePct: number | null;
  durationPct: number | null;
  paceImprovementPct: number | null;
  avgHrDelta: number | null;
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

export interface WeeklyRunningTargetDto {
  weekStart: string;
  weekEnd: string;
  hasTarget: boolean;
  targetKm: number | null;
  completedKm: number;
  remainingKm: number | null;
}

export interface WorkoutSearchParams {
  athleteEmail: string;
  activityId?: string;
  workoutName?: string;
  date?: string;
  dateFrom?: string;
  dateTo?: string;
}

export interface WorkoutComparisonRequestDto {
  athleteEmail: string;
  activityIds: string[];
}

export interface WeeklyComparisonPeriodRequestDto {
  label: string;
  dateFrom: string;
  dateTo: string;
}

export interface WeeklyComparisonRequestDto {
  athleteEmail: string;
  periods: WeeklyComparisonPeriodRequestDto[];
}

export interface ComparisonMetricValueDto {
  activityId: string;
  label: string;
  numericValue: number;
  displayValue: string;
}

export interface WorkoutComparisonItemDto extends WorkoutSummaryListItemDto {
  splitCount: number;
  lapCount: number;
}

export interface WorkoutComparisonMetricSetDto {
  distance: ComparisonMetricValueDto[];
  duration: ComparisonMetricValueDto[];
  avgPace: ComparisonMetricValueDto[];
  avgHr: ComparisonMetricValueDto[];
}

export interface WorkoutComparisonSplitValueDto {
  activityId: string;
  label: string;
  displayPace: string;
  paceSeconds: number;
  avgHr: number;
  actualDistanceKm: number;
  actualTimeSeconds: number;
}

export interface WorkoutComparisonSplitPointDto {
  splitIndex: number;
  label: string;
  durationType: string;
  values: WorkoutComparisonSplitValueDto[];
}

export interface WorkoutComparisonStepValueDto {
  activityId: string;
  label: string;
  hasStep: boolean;
  hasActualData: boolean;
  hasReliableMapping: boolean;
  intensity: string;
  durationType: string;
  primaryComparisonType: string;
  plannedPrimaryDisplay: string;
  actualPrimaryDisplay: string;
  primaryDeltaDisplay: string;
  primaryDeltaIsReliable: boolean;
  primaryDeltaUnavailableReason: string;
  plannedPaceDisplay: string;
  actualPaceDisplay: string;
  actualDistanceKm: number;
  actualTimeSeconds: number;
  actualTime: string;
  actualAvgHr: number;
  paceDeltaDisplay: string;
  paceDeltaIsReliable: boolean;
  paceDeltaUnavailableReason: string;
  selectedPlannedPaceSource: string;
  lapCount: number;
}

export interface WorkoutComparisonStepPointDto {
  stepPosition: number;
  label: string;
  durationType: string;
  primaryComparisonType: string;
  values: WorkoutComparisonStepValueDto[];
}

export interface WorkoutComparisonLapValueDto {
  activityId: string;
  label: string;
  distanceKm: number;
  timeSeconds: number;
  displayTime: string;
  avgHr: number;
}

export interface WorkoutComparisonLapPointDto {
  lapIndex: number;
  values: WorkoutComparisonLapValueDto[];
}

export interface ComparisonInsightDto {
  text: string;
  isPositive: boolean;
}

export interface WorkoutComparisonResponseDto {
  comparisonMode: string;
  comparisonModeReason: string;
  items: WorkoutComparisonItemDto[];
  metrics: WorkoutComparisonMetricSetDto;
  stepSeries: WorkoutComparisonStepPointDto[];
  splitSeries: WorkoutComparisonSplitPointDto[];
  lapSeries: WorkoutComparisonLapPointDto[];
  insights: ComparisonInsightDto[];
}

export interface WeeklyComparisonPeriodSummaryDto {
  label: string;
  dateFrom: string;
  dateTo: string;
  totalDistanceKm: number;
  totalTimeSeconds: number;
  totalTimeMinutes: number;
  workoutCount: number;
  avgHr: number;
  avgPace: string;
  distanceDeltaPct: number;
  durationDeltaPct: number;
  paceImprovementPct: number;
}

export interface WeeklyComparisonTrendPointDto {
  id: string;
  label: string;
  distanceKm: number;
  paceSeconds: number;
}

export interface WeeklyComparisonResponseDto {
  periods: WeeklyComparisonPeriodSummaryDto[];
  trend: WeeklyComparisonTrendPointDto[];
  insights: ComparisonInsightDto[];
}

// ---------------------------------------------------------------------------
// Glass redesign additions (backend docs/api-contract.md, D1/D2/D5). All optional / additive.
// ---------------------------------------------------------------------------

/** D2 compliance summary on list items (`compliance`). Fields may be null on older links. */
export interface WorkoutComplianceSummaryDto {
  status?: string | null;
  score?: number | null;
  scorePercent?: number | null;
  method?: 'steps' | 'distance_only' | 'totals' | string | null;
  stepsHit?: number | null;
  stepsTotal?: number | null;
  paceAccuracy?: number | null;
  distanceAccuracy?: number | null;
}

/** D1 query for `GET /api/athlete/workouts`. */
export interface AthleteWorkoutsQuery {
  /** Comma-separated, build it with toExecutionStatusFilter(). */
  executionStatus?: string;
}

/** D1 body for `PUT /api/athlete/planned-workouts/{assignedWorkoutId}/activity`. */
export interface LinkPlannedWorkoutActivityRequestDto {
  activityId: string;
}

/** D5 `GET /api/athlete/training-load` week entry. */
export interface TrainingLoadWeekDto {
  weekStart: string;
  weekEnd: string;
  isCurrentWeek: boolean;
  trimp: number;
  runCount: number;
  activitiesWithoutHr: number;
}

/** D5 `GET /api/athlete/training-load`. */
export interface TrainingLoadResponseDto {
  athleteId: string;
  method: string;
  restingHr: number | null;
  maxHr: number | null;
  hrInputsAvailable: boolean;
  garminConnected: boolean;
  weeks: TrainingLoadWeekDto[];
}

/** D5 heart-rate zone; null bounds are open ends. */
export interface HrZoneDto {
  zone: number;
  name?: string;
  label?: string;
  lowBpm: number | null;
  highBpm: number | null;
}

export interface AthleteHrZonesDto {
  method: 'custom' | 'lthr' | 'hrr' | 'max_hr' | 'estimated' | 'none' | string;
  available: boolean;
  maxHrUsed: number | null;
  zones: HrZoneDto[];
  customUpdatedAt?: string | null;
  customUpdatedBy?: string | null;
}

export interface AthleteVdotDto {
  value: number;
  source: string;
  isProvisional: boolean;
  sourceDate?: string | null;
  updatedAt?: string | null;
}

export interface VdotPaceRowDto {
  code: string;
  name: string;
  targetIdentifier: string;
  zone: number | null;
  zoneName: string | null;
  paceSecondsPerKm: number | null;
  paceLowSecondsPerKm: number | null;
  paceHighSecondsPerKm: number | null;
  display: string | null;
}

/** D5 `GET /api/athlete/training-profile`. */
export interface AthleteTrainingProfileDto {
  athleteId: string;
  displayName?: string;
  maxHr: number | null;
  restingHr: number | null;
  lthr: number | null;
  age?: number | null;
  estimatedMaxHr?: number | null;
  zones: AthleteHrZonesDto;
  customZones?: { zones: HrZoneDto[] } | null;
  vdot: AthleteVdotDto | null;
  paceTable: VdotPaceRowDto[];
}
