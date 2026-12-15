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
  // Whether the athlete kept Garmin's "Workout import" permission on. Without it, workouts from the
  // coach can't be sent to the watch. null/absent = unknown (not connected, or an older server).
  workoutImportAllowed?: boolean | null;
  // Whether Garmin shares daily health data (resting HR, VO2max) with the app. Without it the
  // training metrics can't follow Garmin. null/absent = unknown (not connected, or an older server).
  healthExportAllowed?: boolean | null;
  // Whether Garmin shares "Historical data" (the 90-day export). false = the athlete turned it off.
  historicalExportAllowed?: boolean | null;
  // Server-computed Home notice, already without the notices the athlete dismissed for good.
  historyNotice?: GarminHistoryNotice | null;
  // True while a connected athlete still has to log in to Garmin once more so the connection moves to
  // the club's own Garmin app. Absent on an older server.
  appMoveNeeded?: boolean;
}

export type GarminHistoryNotice = 'missing' | 'syncing';

export interface GarminHistoryReminderResponseDto {
  sentAt: string;
  // false = the athlete has no active push subscription, so only the copied link can reach them.
  delivered: boolean;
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

/** S10-02: the health-declaration gate, athletes only (null for everyone else). */
export interface HealthDeclarationGateDto {
  required: boolean;
  reason: 'missing' | 'expired' | 'new_version' | 'certificate_rejected' | null;
  currentVersion: string;
  status: 'valid' | 'pending_review' | 'rejected' | 'expired' | 'missing';
  /** yyyy-MM-dd or an ISO time; the athlete's reminder counts down to it. */
  validUntil?: string | null;
}

/** First-run onboarding of a new athlete (Garmin, latest result, notifications); athletes only. */
export interface OnboardingGateDto {
  required: boolean;
}

export type OnboardingDistance = '5k' | '10k' | '15k' | 'half' | 'marathon';
/** "unknown": no result and no pace the athlete knows; nothing is proposed, the coach sets the paces. */
export type OnboardingNoResultChoice = 'threshold' | 'easy' | 'unknown';
export type OnboardingPaceSource = 'recent_result' | 'old_result' | OnboardingNoResultChoice;

export interface CompleteOnboardingRequestDto {
  result?: { distance: OnboardingDistance; timeSeconds: number; date: string } | null;
  noResultChoice?: OnboardingNoResultChoice | null;
  thresholdPaceSeconds?: number | null;
  /** With noResultChoice "easy": the athlete's conversational pace, seconds per km (240-720). */
  easyPaceSeconds?: number | null;
}

export interface CompleteOnboardingResponseDto {
  completed: boolean;
  paceSource: OnboardingPaceSource | '';
}

/** The intake questionnaire ("היכרות") in auth/me: needed = never submitted, requested = the coach asked for an update. */
export interface IntakeAuthStatusDto {
  needed: boolean;
  requested: boolean;
}

export type IntakeDistance = OnboardingDistance;

export interface IntakeResultDto {
  distance: IntakeDistance;
  timeSeconds: number;
  /** yyyy-MM-dd */
  date: string;
  /** Optional: where it was run. */
  route?: 'flat' | 'hills' | 'track' | 'other' | null;
}

/**
 * Every answer of the six intake screens. Choice answers are stable keys (never display text); every field is
 * optional on the server, the screens decide what is required. Days are 0 = Sunday ... 6 = Saturday.
 */
export interface IntakeAnswersDto {
  city?: string | null;
  occupation?: string | null;
  heightCm?: number | null;
  weightKg?: number | null;
  /** yyyy-MM-dd. Fills the profile date of birth when it is empty (never replaces it). Older answers lack it. */
  birthDate?: string | null;
  /** Follows birthDate; older answers hold the year only. */
  birthYear?: number | null;
  /** male / female fill an empty profile gender; "other" stays in the answers. */
  sex?: 'male' | 'female' | 'other' | null;
  sleepHours?: 'lt6' | '6-7' | '7-8' | 'gt8' | null;
  weeklySportHours?: 'lt3' | '3-5' | '5-7' | '7-10' | 'gt10' | null;
  /** The days the athlete can run; the days left out become the profile's rest days when it has none. */
  runDays?: number[];
  /** One of runDays; Friday / Saturday fills an empty profile long-run day. */
  longRunDay?: number | null;
  noLongRunPreference?: boolean;
  /** Older drafts only (before runDays). */
  restDays?: number[];
  noRestPreference?: boolean;
  gymAccess?: boolean | null;
  commitments?: string | null;
  sports?: string[];
  sportsOther?: string | null;
  mainSport?: string | null;
  mainSportYears?: 'lt1' | '1-3' | '3-5' | '5-10' | 'gt10' | null;
  noSport?: boolean;
  ranBefore?: boolean | null;
  runningBackground?: string | null;
  ranLast3Months?: boolean | null;
  /** With ranLast3Months false. */
  lastRan?: '3-6m' | '6-12m' | '1-3y' | 'gt3y' | 'never' | null;
  runsPerWeek?: '1' | '2' | '3' | '4' | '5' | '6+' | null;
  /** Km per week in the last month. */
  weeklyKm?: number | null;
  peakWeeklyKm?: number | null;
  longestRunKm?: number | null;
  consecutiveWeeks?: 'lt4' | '4-8' | '8-12' | 'gt12' | null;
  results?: IntakeResultDto[];
  /** Without a result: seconds per km, or "I don't know". Kept for the coach, never applied by itself. */
  easyPaceSeconds?: number | null;
  easyPaceUnknown?: boolean;
  thresholdKnown?: boolean | null;
  /** A self-estimate the coach checks. */
  thresholdPaceSeconds?: number | null;
  maxHrKnown?: boolean | null;
  maxHr?: number | null;
  painNow?: 'none' | 'mild' | 'limits' | null;
  painText?: string | null;
  injured?: boolean | null;
  /** Body-map region codes (the same codes as the pain report). */
  injuryPoints?: string[];
  injurySince?: 'lt3m' | '3-12m' | 'gt1y' | null;
  injuryText?: string | null;
  strength?: boolean | null;
  strengthFrequency?: '1' | '2' | '3+' | null;
  strengthText?: string | null;
  shoesAge?: 'lt3m' | '3-6m' | '6-12m' | 'gt1y' | 'none' | null;
  goalKind?: 'race' | 'improve' | 'start' | 'comeback' | 'health' | 'other' | null;
  goalOther?: string | null;
  raceName?: string | null;
  raceDistance?: '5k' | '10k' | '15k' | 'half' | 'marathon' | 'other' | null;
  raceDistanceOther?: string | null;
  /** yyyy-MM-dd */
  raceDate?: string | null;
  raceTargetSeconds?: number | null;
  /** "improve": the distance, today's result and the time to reach. */
  improveDistance?: '5k' | '10k' | '15k' | 'half' | 'marathon' | null;
  improveCurrentSeconds?: number | null;
  improveTargetSeconds?: number | null;
  difficulties?: string | null;
  notes?: string | null;
}

/** GET/PUT /api/me/intake, POST /api/me/intake/submit. */
export interface AthleteIntakeResponseDto {
  status: 'draft' | 'submitted';
  /** The last saved screen (1-6), 0 before the first save. */
  step: number;
  submittedAt?: string | null;
  requestedAt?: string | null;
  answers: IntakeAnswersDto;
  /** The coach's welcome line on the intro screen; empty when none. */
  welcomeText: string;
  coachName: string;
  /** yyyy-MM-dd: when the first week arrives (finish screen). */
  firstWeekBy: string;
  /** A workout of the coming week was already sent. */
  weekSent: boolean;
  onboardingPending: boolean;
}

export interface SaveIntakeRequestDto {
  step: number;
  answers: IntakeAnswersDto;
}

export interface AuthMeDto {
  isAuthenticated: boolean;
  mustChangePassword: boolean;
  /** Absent or null: no onboarding (coaches, athletes who joined before it existed, or already done). */
  onboarding?: OnboardingGateDto | null;
  /** Athletes only; absent on an older backend. */
  intake?: IntakeAuthStatusDto | null;
  /** S10-02. Absent or null: no gate (coaches, or enforcement is off). */
  healthDeclaration?: HealthDeclarationGateDto | null;
  isGlobalOwner?: boolean;
  /** The saved-accounts switcher is on for this user (the global owner, or an athlete the owner turned it on for). */
  canSwitchAccounts?: boolean;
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
  /** Only on auth/me?include=boot: the profile and the Garmin status the first screen needs. Absent or null: not read. */
  profile?: MyProfileDto | null;
  garmin?: AuthBootGarminDto | null;
}

export interface AuthBootGarminDto {
  /** The email the status was read for, as the client derives it from the same answer. */
  email: string;
  status: GarminConnectionStatusDto;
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

/** Redesign API-1: athlete gender; "" = unset. */
export type Gender = 'male' | 'female' | '';

export interface PersonalRecordEntryDto {
  timeSeconds: number | null;
  date: string;
  eventLocation: string;
  notes: string;
  /** '' or missing = confirmed, 'pending' = waiting for the coach (not counted yet), 'rejected' = saved but not counted. */
  approvalStatus?: '' | 'pending' | 'rejected' | null;
}

export interface PersonalRecordSetDto {
  fiveKm: PersonalRecordEntryDto;
  tenKm: PersonalRecordEntryDto;
  fifteenKm: PersonalRecordEntryDto;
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
  /** Redesign API-1: `male` | `female` | `""` (unset). Absent on an older backend. */
  gender?: Gender;
  /** D5: resting heart rate (bpm). Absent before the D5 deploy. */
  restingHr?: number | null;
  /** D5: lactate-threshold heart rate (bpm). Absent before the D5 deploy. */
  lthr?: number | null;
  personalRecords: PersonalRecordSetDto;
  personalBests: {
    fiveKm: number | null;
    tenKm: number | null;
    fifteenKm: number | null;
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
  /** Redesign API-1: omitted keeps the stored value, "" or null clears it; anything but male / female is a 400. */
  gender?: Gender | null;
  /** D5: omitted keeps the stored value, null clears it. Valid range 25-120. */
  restingHr?: number | null;
  /** D5: omitted keeps the stored value, null clears it. Valid range 80-230. */
  lthr?: number | null;
  personalRecords: PersonalRecordSetDto;
  personalBests: {
    fiveKm: number | null;
    tenKm: number | null;
    fifteenKm: number | null;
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

/** GET /api/club/branding. The logo URL is presigned (about 10 minutes): refetch, never cache it long. All null without a club. */
export interface ClubBrandingDto {
  clubId: string | null;
  clubName: string | null;
  clubLogoUrl: string | null;
  /** The app name the club owner chose; null = the default name. */
  appName?: string | null;
}

export interface ClubLogoUploadUrlResponseDto {
  uploadUrl: string;
  objectKey: string;
  contentType: string;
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
  /** B11: seconds in Z1..Z5, or null/absent without HR or zones. */
  hrZoneSeconds?: number[] | null;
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
  /** When the coach marked this run reviewed (ISO 8601 UTC), null when not reviewed. */
  coachReviewedAtUtc?: string | null;
  /** D1: the athlete's local calendar day (yyyy-MM-dd). `date` stays the UTC day. */
  localDate?: string | null;
  /** D1: activity start in UTC (ISO 8601). */
  startTimeUtc?: string | null;
  /** D2: stored compliance score 0–1, null when not linked or not evaluated. */
  complianceScore?: number | null;
  /** B14-lite: the athlete's post-run feedback, null until they give it. */
  athleteFeedback?: AthleteFeedbackDto | null;
  /** A treadmill / indoor / virtual run. Older servers omit it. */
  isTreadmill?: boolean;
  /** The athlete already typed the treadmill's paces for this run. */
  treadmillPacesTyped?: boolean;
  /** The past-runs import that added this run; null / absent for a run synced from the watch (and on older servers). */
  historyImportId?: string | null;
}

/** B14-lite: post-run feedback stored on the run (planned or not). */
export interface AthleteFeedbackDto {
  /** Session RPE 1 (very easy) – 10 (max). */
  rpe: number;
  note: string | null;
  pain: boolean;
  /** Only set when `pain` is true. */
  painNote: string | null;
  /** S10-03: marked body regions (max 5). The API sends [] to coaches who may not see pain details. */
  painPoints?: AthletePainPointDto[];
  /** ISO 8601 UTC of the first save. */
  submittedAt: string;
  /** ISO 8601 UTC of the latest save. */
  updatedAt: string;
}

/** S10-03: one marked body region. `region` is a closed-list code (left/right = the athlete's own side). */
export interface AthletePainPointDto {
  region: string;
  level?: 1 | 2 | 3 | null;
}

/** Body of PUT /api/workouts/{activityId}/feedback (athlete, own run). Replaces the whole feedback. */
export interface SaveAthleteFeedbackRequestDto {
  rpe: number;
  note: string | null;
  pain: boolean;
  painNote: string | null;
  painPoints: AthletePainPointDto[];
}

/** GET /api/workouts/{id}/similar: past runs grouped against one run, newest first (each group capped at 20). */
export interface SimilarWorkoutsResponseDto {
  activityId: string;
  /** All the runs of the same planned workout, before the cap. */
  sameWorkoutCount: number;
  sameWorkout: WorkoutSummaryListItemDto[];
  /** Planned runs of the same type, or (for an unplanned run) unplanned runs within ±15% of its distance. */
  similar: WorkoutSummaryListItemDto[];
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
  /** The coach marked this planned workout as a key session (absent from older servers). */
  isKeySession?: boolean;
  distanceMeters: number | null;
  durationSeconds: number | null;
  targetSummary: string;
  source: string;
  comparisonAvailable: boolean;
  /** Backend-computed; read with readExecutionStatus(). */
  executionStatus?: ExecutionStatus | null;
  /** D2: stored compliance summary, null when not linked or not evaluated. */
  compliance?: ComplianceSummaryDto | null;
  /** B14-lite: feedback on the run of a completed item, null otherwise. */
  athleteFeedback?: AthleteFeedbackDto | null;
  coachReviewedAtUtc?: string | null;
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
  /** The FIT lap timer time with its fraction (Garmin Connect's lap time); null on laps stored before it. */
  exactTimeSeconds?: number | null;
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
  /** The step's laps added up from their exact times; null when none has one. */
  exactTimeSeconds?: number | null;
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
  /** D1: how the activity was linked to its plan, null when not linked. */
  activityMatchSource?: ActivityMatchSource | null;
  /** D1: the athlete's local calendar day (yyyy-MM-dd). */
  localDate?: string | null;
  /** D1: activity start in UTC (ISO 8601). */
  startTimeUtc?: string | null;
  /** D2: computed compliance, null when not linked to a plan or not comparable. */
  compliance?: WorkoutComplianceDto | null;
  /** B14-lite: the athlete's post-run feedback, null until they give it. */
  athleteFeedback?: AthleteFeedbackDto | null;
  /** B14-lite: session-RPE load (RPE × moving minutes), null without feedback. Not shown yet. */
  sessionLoad?: number | null;
  /** When a coach marked the run as reviewed (ISO 8601 UTC), null until then. Older servers omit it. */
  coachReviewedAtUtc?: string | null;
  /** A treadmill / indoor / virtual run (Garmin activity type): the athlete may type the treadmill's paces. */
  isTreadmill?: boolean;
  /** The paces the athlete typed from the treadmill; null when none. The score never uses them. */
  manualSplits?: ManualSplitsDto | null;
}

export interface ManualLapSplitDto {
  lapIndex: number;
  /** The distance the athlete typed (from the treadmill's speed). */
  distanceKm: number;
  /** What the watch measured for the same lap. */
  watchDistanceKm: number;
}

export interface ManualSplitsDto {
  savedAt: string;
  /** True when the laps, rows and totals of this response show the typed paces (false with ?splits=watch). */
  applied: boolean;
  watchTotalDistanceKm: number;
  laps: ManualLapSplitDto[];
}

export interface SaveManualSplitsRequestDto {
  laps: Array<{ lapIndex: number; distanceKm: number }>;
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

/** GET /api/dashboard/home -> today.runs[]: one run of the athlete local day. */
export interface DashboardTodayRunDto {
  activityId: string;
  name: string;
  /** Local wall-clock start, "HH:mm"; null when unknown. */
  startTime: string | null;
  startTimeUtc: string | null;
  distanceKm: number;
  durationSeconds: number;
  /** "mm:ss" per km, empty without distance. */
  avgPace: string;
  avgHr: number | null;
  isLinked: boolean;
  plannedWorkoutKey: string | null;
  executionStatus: ExecutionStatus | null;
  /** 0-1, null when not linked or not evaluated. */
  complianceScore: number | null;
}

export interface DashboardTodayTotalsDto {
  runCount: number;
  distanceKm: number;
  movingTimeSeconds: number;
  avgPace: string;
  avgPaceSecondsPerKm: number | null;
  avgHr: number | null;
}

/** The athlete local day: all runs (oldest first) and the day totals. Planned items stay on the athlete workout list. */
export interface DashboardTodayDto {
  /** yyyy-MM-dd */
  date: string;
  runs: DashboardTodayRunDto[];
  totals: DashboardTodayTotalsDto;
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
  /** Absent on an older backend; the Today card then falls back to recentWorkouts. */
  today?: DashboardTodayDto;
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
  /** D1 filter: one status or a comma list, e.g. "completed,partial" (see toExecutionStatusFilter). */
  executionStatus?: string;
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
  /** Average cadence in steps per minute; absent until the backend sends it (frontend shows the row only when present). */
  avgCadence?: number | null;
  splitCount: number;
  lapCount: number;
  /** The work reps only (no warm-up, recovery, cool-down or strides); null when the run has no planned work steps. */
  mainSet?: WorkoutComparisonMainSetDto | null;
  /** The athlete's effort 1-10 from their run feedback; null when they gave none. */
  athleteRpe?: number | null;
}

export interface WorkoutComparisonMainSetDto {
  repCount: number;
  distanceKm: number;
  timeSeconds: number;
  /** Time-weighted pace of the reps, s/km. */
  paceSeconds: number;
  /** 0 without heart rate. */
  avgHr: number;
  /** Slowest minus fastest rep pace, s/km; null with fewer than two reps. */
  spreadSeconds?: number | null;
  /** The reps run by planned extent, without rests: "10×1K", "5×(1K›600) · 4×30s"; null when unknown. */
  structure?: string | null;
  /** Only when every rep has its own easy part after it (a 3m/2m fartlek): "6×(3m/2m)". */
  alternatingStructure?: string | null;
}

/** POST /api/comparisons/main-parts: only runs that have work reps are listed. */
export interface RunMainPartsResponseDto {
  items: Array<{ activityId: string; mainSet: WorkoutComparisonMainSetDto }>;
}

export type WorkoutComparisonStepRole = 'warmup' | 'work' | 'recovery' | 'cooldown' | 'strides' | '';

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
  /** Absent from older backends; the frontend then treats every step as work. */
  role?: WorkoutComparisonStepRole;
  /** 1-based among the work steps; null for any other role. */
  repIndex?: number | null;
  /** Planned length; 0 when unknown. */
  plannedMeters?: number;
  plannedSeconds?: number;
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

// ---------------------------------------------------------------------------------------------
// Glass redesign data phases (backend docs/api-contract.md: D1, D2, D5). Every field is optional:
// older responses omit them and the screens hide the matching section.

/** D1: `fit_workout` (watch ran the sent workout) or `manual` (coach / athlete linked it). */
export type ActivityMatchSource = 'fit_workout' | 'manual' | string;

/** D1 query for `GET /api/athlete/workouts`. */
export interface AthleteWorkoutsQuery {
  /** Comma-separated, build it with toExecutionStatusFilter(). */
  executionStatus?: string;
  /** Inclusive yyyy-MM-dd bounds, so screens can load a date window instead of everything. */
  dateFrom?: string;
  dateTo?: string;
}

/** D1 body for `PUT /api/athlete/planned-workouts/{assignedWorkoutId}/activity`. */
export interface LinkPlannedWorkoutActivityRequestDto {
  activityId: string;
}

export type ComplianceMethod = 'steps' | 'distance_only' | 'totals' | string;

/** D2: compliance summary on list items (assignments, athlete workouts). */
export interface ComplianceSummaryDto {
  status?: string | null;
  score?: number | null;
  scorePercent?: number | null;
  method?: ComplianceMethod | null;
  stepsHit?: number | null;
  stepsTotal?: number | null;
  paceAccuracy?: number | null;
  distanceAccuracy?: number | null;
}

/** Same shape as ComplianceSummaryDto (name used by the calendar / scheduled screens). */
export type WorkoutComplianceSummaryDto = ComplianceSummaryDto;

export type ComplianceStepResult =
  | 'in_range'
  | 'fast'
  | 'slow'
  | 'above_range'
  | 'below_range'
  | 'no_target'
  | 'completion_only'
  | 'no_data'
  | 'missed'
  | string;

/** D2: per-step compliance; join to plannedVsActual.groups[] on stepIndex. */
export interface WorkoutComplianceStepDto {
  stepIndex: number;
  stepType?: string | null;
  isActive?: boolean | null;
  repeatIteration?: number | null;
  targetType?: 'pace' | 'heart_rate' | 'none' | string | null;
  targetLow?: number | null;
  targetHigh?: number | null;
  /**
   * Easy steps (rules v2): targetLow..targetHigh is the easy range and only running faster than
   * targetLow - tolerance counts against the step. Slower is never a problem.
   */
  oneSided?: boolean | null;
  tolerance?: number | null;
  /**
   * Rules v3: signed distance outside targetLow..targetHigh in the target's unit (s/km or bpm).
   * Negative = faster / lower, positive = slower / higher, 0 inside the range. Compared with `tolerance`.
   */
  deviationSeconds?: number | null;
  /** Rules v3: graded pace score of a pace-target step (1 within tolerance, 0 at twice the tolerance). */
  paceAccuracy?: number | null;
  actualValue?: number | null;
  result?: ComplianceStepResult | null;
  plannedDistanceKm?: number | null;
  plannedTimeSeconds?: number | null;
  actualDistanceKm?: number | null;
  actualTimeSeconds?: number | null;
  completion?: number | null;
  paceScore?: number | null;
  score?: number | null;
  weight?: number | null;
  hit?: boolean | null;
  missed?: boolean | null;
  tooFast?: boolean | null;
}

/** D2: full compliance on workout details. */
export interface WorkoutComplianceDto extends ComplianceSummaryDto {
  stepsCompleted?: number | null;
  stepsCount?: number | null;
  plannedDistanceKm?: number | null;
  actualDistanceKm?: number | null;
  /** Rules v3: the laps tied to planned steps vs the planned distance of those steps (behind distanceAccuracy). */
  accuracyPlannedDistanceKm?: number | null;
  accuracyActualDistanceKm?: number | null;
  mappingReliable?: boolean | null;
  rulesVersion?: number | null;
  /** Score parts (0-100); ScorePercent = 0.625 pace + 0.375 completion (rules v13). Null when a part does not apply. */
  paceScore?: number | null;
  completionScore?: number | null;
  steps?: WorkoutComplianceStepDto[] | null;
}

// D5: GET /api/athlete/training-profile (athlete, own data). Every field is optional so a
// partial or older response never breaks the screen.
export type HrZoneMethod = 'custom' | 'lthr' | 'hrr' | 'max_hr' | 'estimated' | 'none';

export interface HrZoneDto {
  zone: number;
  name?: string | null;
  label?: string | null;
  /** Inclusive bpm; null = open end (Z1 lower bound / Z5 upper bound for the LTHR method). */
  lowBpm: number | null;
  highBpm: number | null;
}

export interface HrZoneSetDto {
  method?: HrZoneMethod | string | null;
  available?: boolean;
  maxHrUsed?: number | null;
  zones?: HrZoneDto[] | null;
  customUpdatedAt?: string | null;
  customUpdatedBy?: string | null;
}

/** Same shape as HrZoneSetDto (name used by the weekly screen). */
export type AthleteHrZonesDto = HrZoneSetDto;

export interface CustomHrZonesDto {
  zones?: HrZoneDto[] | null;
  updatedAt?: string | null;
  updatedBy?: string | null;
}

export interface VdotSummaryDto {
  value: number;
  source?: 'recent_race' | 'threshold_pace' | 'base_pace' | string | null;
  isProvisional?: boolean;
  sourceDate?: string | null;
  /** The personal record the VDOT comes from: its distance and time. */
  sourceDistance?: '5k' | '10k' | '15k' | 'half' | 'marathon' | null;
  sourceTimeSeconds?: number | null;
  updatedAt?: string | null;
}

/** Same shape as VdotSummaryDto (name used by the weekly screen). */
export type AthleteVdotDto = VdotSummaryDto;

export interface VdotPaceRowDto {
  code: string;
  name?: string | null;
  targetIdentifier?: string | null;
  zone?: number | null;
  zoneName?: string | null;
  paceSecondsPerKm?: number | null;
  paceLowSecondsPerKm?: number | null;
  paceHighSecondsPerKm?: number | null;
  display?: string | null;
  /** E only: paceSecondsPerKm is the coach-approved pace from the athlete's easy runs, not the slow end of the range. */
  fromRuns?: boolean | null;
}

export interface AthleteTrainingProfileDto {
  athleteId?: string;
  displayName?: string | null;
  maxHr?: number | null;
  restingHr?: number | null;
  lthr?: number | null;
  age?: number | null;
  estimatedMaxHr?: number | null;
  zones?: HrZoneSetDto | null;
  customZones?: CustomHrZonesDto | null;
  vdot?: VdotSummaryDto | null;
  paceTable?: VdotPaceRowDto[] | null;
}

/** D5: one week of training load (TRIMP), oldest first; the last entry is the current week. */
export interface TrainingLoadWeekDto {
  weekStart: string;
  weekEnd: string;
  isCurrentWeek: boolean;
  trimp: number;
  runCount: number;
  activitiesWithoutHr: number;
}

/** D5: GET /api/athlete/training-load. */
export interface TrainingLoadResponseDto {
  athleteId?: string;
  method?: string;
  restingHr?: number | null;
  maxHr?: number | null;
  hrInputsAvailable?: boolean;
  garminConnected?: boolean;
  weeks?: TrainingLoadWeekDto[];
}

/** B16: one local day of the fitness series. All numbers are TRIMP points, one decimal. */
export interface FitnessDayDto {
  date: string;
  load: number;
  fitness: number;
  fatigue: number;
  /** fitness − fatigue. */
  form: number;
}

/** B16: fresh (form > 5) | neutral (−10 to 5) | tired (−30 to below −10) | overreaching (below −30). */
export type FormLabel = 'fresh' | 'neutral' | 'tired' | 'overreaching';

/** B16: GET /api/athlete/fitness and GET /api/coach/athletes/{athleteId}/fitness. */
export interface FitnessResponseDto {
  athleteId?: string;
  method?: string;
  fitnessDays?: number;
  fatigueDays?: number;
  hrInputsAvailable?: boolean;
  garminConnected?: boolean;
  runCount?: number;
  runsWithoutHr?: number;
  /** Oldest first; the last entry is today. */
  days?: FitnessDayDto[];
  current?: { fitness: number; fatigue: number; form: number; formLabel: FormLabel | string } | null;
  /** Fitness today minus fitness 7 days ago. */
  rampRate7d?: number;
}

/** B11: one sample of GET /api/workouts/{activityId}/streams. A field without data is absent. */
export interface WorkoutStreamPointDto {
  /** Elapsed seconds. */
  t: number;
  /** Distance in meters. */
  d?: number | null;
  hr?: number | null;
  /** Seconds per km (absent when standing). */
  pace?: number | null;
  /** Altitude in meters. */
  alt?: number | null;
  /** Steps per minute. */
  cad?: number | null;
  lat?: number | null;
  lon?: number | null;
}

/** B11: one kilometre of moving time; the last split is the remainder (distanceMeters below 1000). */
export interface WorkoutKmSplitDto {
  km: number;
  distanceMeters: number;
  timeSeconds: number;
  paceSecondsPerKm?: number | null;
  avgHr?: number | null;
  elevationGainMeters?: number | null;
}

export interface WorkoutStreamZoneBoundDto {
  zone: number;
  lowBpm?: number | null;
  highBpm?: number | null;
}

/** B11: GET /api/workouts/{activityId}/streams?athleteEmail=... (hasStream false = empty lists). */
export interface WorkoutStreamDto {
  activityId: string;
  hasStream: boolean;
  hasGps: boolean;
  sampleIntervalSeconds: number;
  points: WorkoutStreamPointDto[];
  splits: WorkoutKmSplitDto[];
  /** Seconds in Z1..Z5, or null without HR or zones. */
  zoneSeconds?: number[] | null;
  zoneMethod?: string | null;
  zones?: WorkoutStreamZoneBoundDto[] | null;
}

// ---- feat/web-push: coach phone notifications (see backend docs/api-contract.md "Web Push for coaches") ----

/** GET /api/notifications/push/config: enabled is false (and publicKey empty) when the server has no VAPID keys. */
export interface PushConfigDto {
  enabled: boolean;
  publicKey: string;
}

/** POST /api/notifications/push/subscriptions body: PushSubscription.toJSON() plus an optional device label. */
export interface SavePushSubscriptionRequestDto {
  endpoint: string;
  keys: { p256dh: string; auth: string };
  deviceLabel?: string;
  /** The endpoint this device saved before; the server removes it. */
  replacesEndpoint?: string;
}

export interface PushSubscriptionStatusDto {
  subscriptionCount: number;
}

export interface PushTestResultDto {
  enabled: boolean;
  sent: number;
  subscriptionCount: number;
}

/** GET /api/coach/athletes/push-status: does each athlete get phone notifications. */
export type AthletePushStatus = 'on' | 'partial' | 'off';

export interface CoachAthletePushStatusDto {
  athleteId: string;
  status: AthletePushStatus;
  /** Registered devices, newest first; empty when off. */
  devices: Array<{ label: string; updatedAt: string }>;
  /** Athlete switches turned off: workoutChanges, tomorrowReminder, workoutComments. */
  disabledPreferences: string[];
}

/**
 * GET/PUT /api/notifications/preferences. Every toggle defaults to on. Coaches use workoutCompleted;
 * athletes use workoutChanges and tomorrowReminder. PUT takes any subset.
 */
export interface NotificationPreferencesDto {
  workoutCompleted: boolean;
  workoutChanges: boolean;
  tomorrowReminder: boolean;
  /** New comment on a workout thread. On by default; omitted by older backends. */
  workoutComments?: boolean;
  /** The coach's 07:30 birthday alert. On by default; omitted by older backends. The athlete's 08:00 push has no switch. */
  birthdays?: boolean;
}

/** Coach <-> athlete conversation on a workout. */
export type WorkoutThreadKind = 'assignment' | 'activity';

export interface WorkoutCommentDto {
  id: string;
  authorRole: 'coach' | 'athlete' | string;
  authorName: string;
  authorImageUrl?: string | null;
  text: string;
  /** ISO 8601 UTC. */
  createdAt: string;
  editedAt?: string | null;
  /** True for the signed-in user's own comments. */
  isMine: boolean;
  /** Own comments can be edited or deleted until this time (15 minutes after sending). */
  canEditUntil?: string | null;
  /** Coach screenshot attached to the message; the image is shown for 24 hours, the text stays. */
  image?: WorkoutCommentImageDto | null;
  /** The message this one answers (a snapshot taken when it was sent). */
  replyTo?: WorkoutCommentReplyDto | null;
  /** Emoji reactions with counts, in the fixed reaction order; only the ones in use. */
  reactions?: WorkoutCommentReactionDto[] | null;
  /** Set on the athlete's run feedback card (id "feedback"): the note is `text`, never edited or deleted from the chat. */
  feedback?: WorkoutCommentFeedbackDto | null;
}

export interface WorkoutCommentFeedbackDto {
  activityId: string;
  /** The run's name and local yyyy-MM-dd; null when unknown. */
  runTitle?: string | null;
  runDate?: string | null;
  rpe: number;
  pain: boolean;
  /** Null and empty for a coach without access to the athlete's sensitive data. */
  painNote?: string | null;
  painPoints?: AthletePainPointDto[] | null;
}

export interface WorkoutCommentReplyDto {
  id: string;
  authorRole: 'coach' | 'athlete' | string;
  authorName: string;
  text: string;
  hasImage: boolean;
  isMine: boolean;
  /** Quoting the feedback card: its RPE. */
  feedbackRpe?: number | null;
}

export interface WorkoutCommentReactionDto {
  emoji: string;
  count: number;
  /** The signed-in user reacted with this emoji. */
  mine: boolean;
}

export interface WorkoutCommentImageDto {
  /** Short-lived read URL; null once expired. */
  url?: string | null;
  /** ISO 8601 UTC. */
  expiresAt: string;
  expired: boolean;
}

/** POST /api/workout-threads/{kind}/{id}/images/upload-url (coach side only). */
export interface WorkoutCommentImageUploadUrlDto {
  uploadUrl: string;
  objectKey: string;
  contentType: string;
}

/** GET /api/workout-threads/{kind}/{id}?athleteEmail= */
export interface WorkoutThreadDto {
  threadKey: string;
  comments: WorkoutCommentDto[];
  /** Comments by the other side newer than the signed-in user's last read. */
  unreadCount: number;
  lastReadAt?: string | null;
  /** When the other side last read the thread: own messages up to it show ✓✓ read. */
  otherSideLastReadAt?: string | null;
  /** The emoji a reaction may use, in display order. */
  reactions?: string[] | null;
  maxComments: number;
  maxTextLength: number;
}

export interface WorkoutThreadUnreadItemDto {
  threadKey: string;
  kind: WorkoutThreadKind;
  /** assignedWorkoutId for `assignment`, activityId for `activity`. */
  id: string;
  lastCommentAt: string;
  /** Unread messages in the thread (at least 1); filled for the athlete only. */
  unreadCount?: number;
}

/** GET /api/workout-threads/unread?athleteEmail= */
export interface WorkoutThreadUnreadDto {
  items: WorkoutThreadUnreadItemDto[];
}

// ---- Redesign API-2: coach conversations ("שיחות"); see the backend docs/api-contract.md ----

export interface CoachConversationLastMessageDto {
  /** At most 120 characters. */
  preview: string;
  authorRole: 'athlete' | 'coach' | string;
  authorName: string;
  createdAt: string;
  /** The last message is the athlete's run feedback card. */
  feedbackRpe?: number | null;
  feedbackPain?: boolean | null;
}

/** One workout comment thread of one of the coach's athletes. Open it with /api/workout-threads/{kind}/{workoutId}. */
export interface CoachConversationDto {
  threadKey: string;
  kind: WorkoutThreadKind;
  workoutId: string;
  athleteId: string;
  athleteEmail: string;
  athleteName: string;
  /** null for an unnamed run (an unscheduled Garmin run): show the "Unplanned" label. */
  workoutTitle: string | null;
  /** yyyy-MM-dd or null. */
  workoutDate: string | null;
  /** The executed run: the linked run of a done planned workout, the run itself for an activity thread; null/absent before it is run. */
  activityId?: string | null;
  lastMessage: CoachConversationLastMessageDto;
  lastActivityAt: string;
  commentCount: number;
  unreadCount: number;
}

/** GET /api/coach/conversations?limit=30 (newest activity first); the same shape for the athlete's own list,
 *  GET /api/workout-threads/conversations?athleteEmail=&limit= (athleteName is the athlete's own name there). */
export interface CoachConversationsResponseDto {
  items: CoachConversationDto[];
  unreadConversations: number;
}

/** GET /api/coach/conversations/unread-count */
export interface CoachConversationsUnreadCountDto {
  unreadConversations: number;
}

/** GET /api/athlete/birthday: the Home banner. isBirthday false = no banner. greeting "" = the default line. */
export interface AthleteBirthdayDto {
  isBirthday: boolean;
  date: string;
  firstName: string;
  greeting: string;
  coachName: string;
  /** Running km and confirmed personal records in the last 365 days. */
  yearKm: number;
  prCount: number;
  thanked: boolean;
}

/** GET /api/coach/birthdays: today's birthdays and the next 7 days. */
export interface CoachBirthdaysDto {
  date: string;
  today: CoachBirthdayTodayDto[];
  upcoming: CoachBirthdayUpcomingDto[];
}

export interface CoachBirthdayTodayDto {
  athleteId: string;
  athleteEmail: string;
  name: string;
  firstName: string;
  age: number;
  phone: string;
  greeting: string;
  /** The greeting already reached the athlete as a push. */
  greetingSent: boolean;
  thanked: boolean;
}

export interface CoachBirthdayUpcomingDto {
  athleteId: string;
  name: string;
  date: string;
  daysAway: number;
  age: number;
}
