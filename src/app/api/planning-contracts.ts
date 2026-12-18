import type { ExecutionStatus } from './execution-status';
import type { AthleteFeedbackDto, WorkoutComplianceSummaryDto } from './contracts';
import type { GoalItemDto } from './goals';

export interface ListResponse<TItem> {
  items: TItem[];
}

export type AthleteProfileStatus = 'active' | 'archived' | string;
export type AthleteGroupStatus = 'active' | 'archived' | string;
export type WorkoutTemplateStatus = 'active' | 'archived' | string;
export type PlannedWorkoutStatus = 'draft' | 'active' | 'archived' | string;
export type AssignedWorkoutStatus = 'assigned' | 'completed' | 'cancelled' | string;
export type AssignmentDeliveryStatus = 'not_sent' | 'sending' | 'sent' | 'failed' | 'completed' | string;
/** Why the last Garmin delivery failed; null without an error and for failures recorded before codes existed. */
export type AssignmentDeliveryErrorCode =
  | 'GARMIN_NOT_CONNECTED'
  | 'GARMIN_PERMISSION_MISSING'
  | 'GARMIN_RECONNECT_REQUIRED'
  | 'GARMIN_REJECTED'
  | 'GARMIN_UNAVAILABLE'
  | 'UNKNOWN'
  | string;

export interface AthletePersonalBests {
  fiveKm: number | null;
  tenKm: number | null;
  fifteenKm: number | null;
  halfMarathon: number | null;
  marathon: number | null;
}

export interface PersonalRecordEntry {
  timeSeconds: number | null;
  date: string;
  eventLocation: string;
  notes: string;
  /** '' or missing = confirmed, 'pending' = waiting for the coach (not counted yet), 'rejected' = saved but not counted. */
  approvalStatus?: '' | 'pending' | 'rejected' | null;
}

export interface PersonalRecordSet {
  fiveKm: PersonalRecordEntry;
  tenKm: PersonalRecordEntry;
  fifteenKm: PersonalRecordEntry;
  halfMarathon: PersonalRecordEntry;
  marathon: PersonalRecordEntry;
}

export interface AuditMetadata {
  clubId: string;
  coachEmail: string;
  createdByCoachEmail: string;
  updatedByCoachEmail: string;
  createdAt: string;
  updatedAt: string;
  status: string;
}

export interface WorkoutStep {
  stepKey: string;
  stepType: string;
  advancementType: string;
  durationKind: string;
  durationValue: number | null;
  durationUnit: string;
  plannedNotes: string;
  repeatCount: number | null;
  children: WorkoutStep[];
}

export interface PlannedStepEstimate {
  estimatedDurationSeconds: number | null;
  estimatedDistanceMeters: number | null;
  estimatedPaceSecondsPerKm: number | null;
  targetHeartRateBpm?: number | null;
  targetHeartRateLowBpm?: number | null;
  targetHeartRateHighBpm?: number | null;
  targetType?: string;
  targetValue?: string;
  notes?: string;
  estimateStatus?: string;
  estimateSource?: string;
  estimateNote?: string;
}

export interface ResolvedWorkoutStep extends WorkoutStep {
  targetKind: string;
  resolvedDisplayText: string;
  resolvedPaceSecondsPerKm: number | null;
  resolvedHeartRateBpm: number | null;
  effortLabel: string;
  isNumericComparable: boolean;
  stepEstimate?: PlannedStepEstimate | null;
  children: ResolvedWorkoutStep[];
}

/** Seconds per km from the Daniels table row of the athlete's VDOT (`GET /api/coach/athletes`). */
export interface AthletePaceAnchors {
  vdot: number;
  /** The VDOT comes from the threshold pace, not a recent race. */
  isProvisional: boolean;
  /** The slow end of the easy range; `easyFast` is its fast end. */
  easy: number | null;
  easyFast: number | null;
  marathon: number;
  half: number | null;
  tenK: number | null;
  fiveK: number | null;
  threshold: number;
  interval: number;
  repetition: number;
}

export interface Athlete extends AuditMetadata {
  athleteId: string;
  firstName: string;
  lastName: string;
  displayName: string;
  email: string;
  dateOfBirth: string;
  age: number | null;
  phone: string;
  address: string;
  workplaceName: string;
  profileImageUrl: string;
  /** The old single profile goal: an editor field only. Never display it; show nearestGoal. */
  goalName: string;
  goalDate: string;
  goalTargetTime: string;
  /** The nearest goal still ahead from the goals timeline (calendar races + the profile goal); null when none. */
  nearestGoal?: GoalItemDto | null;
  personalBests: AthletePersonalBests;
  personalRecords: PersonalRecordSet;
  maxPaceSecondsPerKm: number | null;
  base10kPaceSeconds: number | null;
  /** The profile's threshold pace (s/km); `pace +Ns` targets are relative to it. */
  thresholdPaceSeconds?: number | null;
  maxHr: number | null;
  /** Redesign API-1: `male` | `female` | `""` (unset); read-only on the coach routes. */
  gender?: 'male' | 'female' | '' | string;
  status: AthleteProfileStatus;
  garminConnected?: boolean;
  /** Garmin is connected but the 90-day history was not shared. */
  garminHistoryMissing?: boolean;
  /** When the coach last sent the "reconnect Garmin" reminder (ISO), or null. */
  garminHistoryReminderSentAt?: string | null;
  /** Daniels paces of the athlete's current VDOT (coach athletes list only; null without a VDOT). */
  paceAnchors?: AthletePaceAnchors | null;
  temporaryPassword?: string;
  userCreated?: boolean;
  membershipCreated?: boolean;
  credentialExists?: boolean;
}

export interface AthleteGroup extends AuditMetadata {
  groupId: string;
  name: string;
  notes: string;
  memberAthleteIds: string[];
  memberCount: number;
  status: AthleteGroupStatus;
}

/** `easy | threshold | intervals | progression | long | tempo | hills | race | other`; empty on templates made before types existed. */
export type WorkoutType = string;

export interface WorkoutTemplate extends AuditMetadata {
  templateId: string;
  name: string;
  /** Coach notes / instructions (shown to the athlete as "Coach notes"). */
  notes: string;
  /** What the workout is for, written for the athlete. Absent on older backends. */
  description?: string;
  workoutType?: WorkoutType;
  /** Short display code such as `INT · 6×800 · 5K`. */
  code?: string;
  /** A coach folder id, or empty (unfiled). Older rows may still hold a retired `sys:<type>` id; the UI files those as unfiled. */
  folderId?: string;
  steps: WorkoutStep[];
  /** Coach-only professional tips (never copied to athletes' workouts). Absent on older backends. */
  coachTips?: WorkoutTemplateCoachTip[];
  version: number;
  status: WorkoutTemplateStatus;
}

/** One coach-only tip on a library workout; `warn` marks a caution (cap, risk). */
export interface WorkoutTemplateCoachTip {
  title: string;
  body: string;
  warn?: boolean;
}

export interface PlannedWorkout extends AuditMetadata {
  plannedWorkoutId: string;
  sourceTemplateId: string | null;
  name: string;
  notes: string;
  description?: string;
  workoutType?: WorkoutType;
  code?: string;
  steps: WorkoutStep[];
  status: PlannedWorkoutStatus;
  /**
   * The server's own snapshot behind a Library schedule (POST workout-templates/{id}/assignments).
   * GET /api/coach/planned-workouts leaves these out unless `includeHidden=true`.
   */
  hiddenFromLibrary?: boolean;
}

export interface MoveToTodayWarning {
  kind: 'sameDay' | 'tomorrow' | 'yesterday';
  /** The other hard session's code (or name) as displayed. */
  name: string;
}

export type MoveToTodayWatchDelivery = 'sent' | 'failed' | 'notConnected';

export interface MoveToTodayResponse {
  workout: AssignedWorkout;
  watchDelivery: MoveToTodayWatchDelivery;
}

export interface AssignedWorkout extends AuditMetadata {
  assignedWorkoutId: string;
  assignmentBatchId: string;
  batchSize?: number;
  isMultiAthleteBatch?: boolean;
  athleteId: string;
  athleteEmail: string;
  groupId: string | null;
  plannedWorkoutId: string;
  sourceTemplateId: string | null;
  scheduledDate: string;
  name: string;
  notes: string;
  description?: string;
  workoutType?: WorkoutType;
  code?: string;
  /** The coach edited this athlete's copy (PUT assignments/{id}/content); the library workout is unchanged. */
  isCustomized?: boolean;
  customizedAt?: string | null;
  /** When an approved profile change recalculated this workout's paces or heart-rate targets. */
  targetsRefreshedAt?: string | null;
  resolvedSteps: ResolvedWorkoutStep[];
  estimatedDurationSeconds?: number | null;
  estimatedDistanceMeters?: number | null;
  estimatedAvgPaceSecondsPerKm?: number | null;
  estimateStatus?: 'complete' | 'partial' | 'unavailable' | string;
  estimateBasePaceSeconds?: number | null;
  estimateCalculatedAt?: string;
  estimateWarnings?: string[];
  plannedWorkoutKey: string;
  status: AssignedWorkoutStatus;
  deliveryStatus: AssignmentDeliveryStatus;
  garminWorkoutId?: string | null;
  garminScheduleId?: string | null;
  garminActivityId?: string | null;
  sentAt?: string | null;
  completedAt?: string | null;
  /** The athlete-local day of the linked run (yyyy-MM-dd); null while nothing is linked or on an older backend. */
  completedOnDate?: string | null;
  /** Developer text from the delivery attempt: coach-only secondary detail, never shown to athletes. */
  lastDeliveryError?: string;
  /** Machine-readable reason for a failed delivery; map it to copy with utils/garminDelivery. */
  lastDeliveryErrorCode?: AssignmentDeliveryErrorCode | null;
  /** Backend-computed; read with readExecutionStatus(). */
  executionStatus?: ExecutionStatus | null;
  /** D1: how `garminActivityId` was linked (`fit_workout` | `manual`), null when nothing is linked. */
  activityMatchSource?: 'fit_workout' | 'manual' | string | null;
  activityMatchedAt?: string | null;
  /** Coach list only: when the coach marked the linked run as reviewed (null while it waits for review). */
  coachReviewedAtUtc?: string | null;
  activityMatchedBy?: string | null;
  /** D2: stored compliance summary, null when not linked or not evaluated. */
  compliance?: WorkoutComplianceSummaryDto | null;
  /** The athlete moved it to today: when (UTC ISO) and from which day (yyyy-MM-dd). Cleared by a coach reschedule. */
  movedByAthleteAt?: string | null;
  movedByAthleteFromDate?: string | null;
  /** Athlete reads only: the athlete may move this workout to today (this week, not run, not a race, not today). */
  canMoveToToday?: boolean;
  /** Moving it would put it next to another hard session; informs, never blocks. */
  moveToTodayWarning?: MoveToTodayWarning | null;
  /** The athlete receives workouts on a Garmin watch, so a move is also sent there. */
  moveToTodaySendsToWatch?: boolean;
  /** B5: a session the coach marked as key; missing one raises `missed_key_session`. Absent on older backends. */
  isKeySession?: boolean;
  /** Where the assignment came from, e.g. "week_autofill" for an approved autofill run; null/absent otherwise. */
  origin?: string | null;
}

export interface AssignmentGarminSendResponse {
  assignedWorkoutId: string;
  deliveryStatus: AssignmentDeliveryStatus;
  message: string;
  error: string;
  lastDeliveryErrorCode?: AssignmentDeliveryErrorCode | null;
  garminWorkoutId?: string | null;
  garminScheduleId?: string | null;
  garminActivityId?: string | null;
  updatedAt: string;
}

/** Body of the bulk "send pending workouts to Garmin" calls; the server defaults to today..today+28d. */
export interface GarminSendPendingRequest {
  fromDate?: string;
  toDate?: string;
  athleteEmails?: string[];
}

/** Why a pending workout is not sent (server codes; map them with describeGarminSkipReason). */
export type GarminSendSkipReason =
  | 'garmin_not_connected'
  | 'garmin_reconnect_required'
  | 'no_training_permission'
  | 'past_date'
  | 'athlete_archived'
  | string;

export interface GarminPendingItem {
  assignedWorkoutId: string;
  athleteEmail: string;
  athleteName: string;
  date: string;
  title?: string;
}

export interface GarminPendingSkippedItem extends GarminPendingItem {
  reason: GarminSendSkipReason;
}

export interface GarminSendPendingPreview {
  from?: string;
  to?: string;
  total: number;
  sendable: number;
  skipped: GarminPendingSkippedItem[];
  items: GarminPendingItem[];
}

export interface GarminSendPendingResultItem {
  assignedWorkoutId: string;
  athleteEmail: string;
  athleteName: string;
  date: string;
  ok: boolean;
  errorCode?: AssignmentDeliveryErrorCode | null;
  message?: string;
}

export interface GarminSendPendingResponse {
  sent: number;
  failed: number;
  /** Count of skipped workouts; the details are in `skippedItems`. */
  skipped: number;
  /** Not processed because of the per-call cap; call again to continue. */
  remaining: number;
  skippedItems?: GarminPendingSkippedItem[];
  results: GarminSendPendingResultItem[];
}

export interface WorkoutAssignmentPreviewItem {
  athleteId: string;
  resolvedSteps: ResolvedWorkoutStep[];
  estimatedDurationSeconds: number | null;
  estimatedDistanceMeters: number | null;
  estimatedAvgPaceSecondsPerKm: number | null;
  estimateStatus: 'complete' | 'partial' | 'unavailable' | string;
  estimateWarnings: string[];
}

export interface WorkoutAssignmentPreviewListResponse {
  items: WorkoutAssignmentPreviewItem[];
}

/** POST /api/coach/workout-templates/{templateId}/assignments: the planned-workout response plus the hidden snapshot id. */
export interface WorkoutTemplateAssignmentResponse extends ListResponse<AssignedWorkout> {
  plannedWorkoutId: string;
}

/** POST /api/coach/assignments/copy-week. Weeks start on Sunday; copies are not sent to Garmin. */
export interface CopyAssignmentWeekRequest extends PlanningOwnershipInput {
  sourceWeekStart: string;
  targetWeekStart: string;
  athleteIds?: string[];
  groupId?: string;
}

export interface CopyAssignmentWeekSkippedItem {
  assignedWorkoutId: string;
  athleteId: string;
  scheduledDate: string;
  reason: 'duplicate' | string;
}

export interface CopyAssignmentWeekResponse {
  /** Batch of the new copies (undo with the batch cancel endpoint); null when nothing was created. */
  assignmentBatchId: string | null;
  createdCount: number;
  skippedCount: number;
  items: AssignedWorkout[];
  skipped: CopyAssignmentWeekSkippedItem[];
}

export interface PlannedWorkoutListOptions {
  /** Also list the hidden snapshots made by Library scheduling. */
  includeHidden?: boolean;
}

export interface AssignmentBatchCancelResponse {
  assignmentBatchId: string;
  totalCount: number;
  cancelledCount: number;
  garminDeletedCount: number;
  failedCount: number;
  cancelledAssignmentIds: string[];
  failures: AssignmentBatchFailure[];
}

export interface AssignmentBatchFailure {
  assignedWorkoutId: string;
  athleteId: string;
  athleteName: string;
  message: string;
}

export interface RescheduleAssignmentBatchResponse {
  assignmentBatchId: string;
  scheduledDate: string;
  totalCount: number;
  rescheduledCount: number;
  garminUpdatedCount: number;
  failedCount: number;
  rescheduledAssignmentIds: string[];
  failures: AssignmentBatchFailure[];
}

export interface CreateCoachRequest {
  clubId?: string;
  coachEmail?: string;
  email: string;
  firstName?: string;
  lastName?: string;
  fullName?: string;
  displayName?: string;
}

export interface CoachMembershipResponse {
  userId: string;
  email: string;
  clubId: string;
  role: string;
  temporaryPassword: string;
  userCreated: boolean;
  membershipCreated: boolean;
  credentialExists: boolean;
}

export interface PlanningOwnershipInput {
  clubId: string;
  coachEmail: string;
}

export interface AthleteUpsertRequest extends PlanningOwnershipInput {
  firstName: string;
  lastName: string;
  displayName: string;
  email: string;
  phone: string;
  address: string;
  workplaceName: string;
  profileImageUrl: string;
  removeProfileImage?: boolean;
  personalBests: AthletePersonalBests;
  personalRecords: PersonalRecordSet;
  base10kPaceSeconds: number | null;
  maxHr: number | null;
  /** Optional; sent when a coach creates an athlete (same field as the athlete's own profile). Backend support unverified. */
  gender?: 'male' | 'female' | '';
}

export type CreatePlanningAthleteRequest = Omit<AthleteUpsertRequest, 'clubId' | 'coachEmail'> & Partial<PlanningOwnershipInput>;
export type UpdatePlanningAthleteRequest = Omit<AthleteUpsertRequest, 'clubId' | 'coachEmail'> & Partial<PlanningOwnershipInput>;

export interface CreateAthleteProfileImageUploadUrlRequest extends PlanningOwnershipInput {
  athleteId?: string;
  athleteEmail?: string;
  fileName: string;
  contentType: 'image/jpeg' | 'image/png' | 'image/webp';
  fileSizeBytes: number;
}

export interface AthleteProfileImageUploadUrlResponse {
  uploadUrl: string;
  objectKey: string;
  profileImageUrl: string;
}

export interface AthleteGroupUpsertRequest extends PlanningOwnershipInput {
  name: string;
  notes: string;
  memberAthleteIds: string[];
}

export type CreatePlanningGroupRequest = AthleteGroupUpsertRequest;
export type UpdatePlanningGroupRequest = AthleteGroupUpsertRequest;

export interface WorkoutTemplateUpsertRequest extends PlanningOwnershipInput {
  name: string;
  notes: string;
  description?: string;
  workoutType?: WorkoutType;
  code?: string;
  folderId?: string;
  steps: WorkoutStep[];
  /** Omit to keep the stored tips on update; an empty list clears them. Max 12, title 80, body 600. */
  coachTips?: WorkoutTemplateCoachTip[];
}

/** A coach-created library folder; there are no built-in folders. */
/** A club's own fartlek shape: the pattern only (duration and pace are chosen per assignment). */
export interface FartlekShapeDto {
  shapeId: string;
  name: string;
  /** In order; floatSeconds 0 = straight into the next fast part. */
  segments: Array<{ fastSeconds: number; floatSeconds: number }>;
  createdByCoachEmail: string;
  createdAt: string;
  updatedAt: string;
}

/** GET/POST/PUT /api/club/fartlek-shapes: always the club's whole set. */
export interface FartlekShapesResponse {
  shapes: FartlekShapeDto[];
  /** Catalog form ids ("frt-60-60") or the club's shape ids hidden from the Library list. */
  hiddenShapeIds: string[];
}

export interface SaveFartlekShapeRequest {
  name: string;
  segments: Array<{ fastSeconds: number; floatSeconds: number }>;
}

export interface WorkoutTemplateFolder {
  folderId: string;
  name: string;
  /** A folder inside another custom folder; '' or missing = top level. */
  parentFolderId?: string;
  createdByCoachEmail?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface WorkoutTemplateFolderListResponse {
  items: WorkoutTemplateFolder[];
  workoutTypes: string[];
}

export interface WorkoutTemplateFolderUpsertRequest extends PlanningOwnershipInput {
  name: string;
  /** Create only: put the new folder inside this custom folder. */
  parentFolderId?: string | null;
}

export interface WorkoutTemplateFolderDeleteResponse {
  folderId: string;
  movedTemplateCount: number;
}

/** PUT /api/coach/assignments/{assignedWorkoutId}/content: edits one athlete's copy only. */
export interface UpdateAssignmentContentRequest extends PlanningOwnershipInput {
  name: string;
  code: string;
  workoutType: WorkoutType;
  description: string;
  notes: string;
  steps: WorkoutStep[];
}

export interface CreateWorkoutTemplateRequest extends WorkoutTemplateUpsertRequest {
  clientRequestId: string;
}
export type UpdateWorkoutTemplateRequest = WorkoutTemplateUpsertRequest;

export interface DuplicateWorkoutTemplateRequest extends PlanningOwnershipInput {}

export interface PlannedWorkoutCreateRequest extends PlanningOwnershipInput {
  clientRequestId: string;
  sourceTemplateId?: string | null;
  name: string;
  notes: string;
  status: PlannedWorkoutStatus;
  steps: WorkoutStep[];
}

export interface PlannedWorkoutUpdateRequest extends PlanningOwnershipInput {
  name: string;
  notes: string;
  status: PlannedWorkoutStatus;
  steps: WorkoutStep[];
}

export interface DuplicatePlannedWorkoutRequest extends PlanningOwnershipInput {}

/** Same body for planned-workout and Library (workout-template) scheduling and their previews. */
export interface CreateWorkoutAssignmentRequest extends PlanningOwnershipInput {
  scheduledDate: string;
  athleteId?: string | null;
  athleteIds?: string[];
  groupId?: string | null;
  /** B5: schedule it as a key session (defaults to false). */
  isKeySession?: boolean;
  /** Assign flow: an athlete's own version (6×800 instead of 8×800, +5″); the Library workout is unchanged. */
  adjustments?: AssignmentAthleteAdjustment[];
  /** Assign flow: the coach's notes for this assign only (omitted keeps the Library workout's notes). */
  notes?: string;
  /** Assign flow: the coach's own workout description for this assign (omitted keeps the workout's own). */
  description?: string;
  /** Week proposal pick (one athlete): the suggestion it came from, kept for the proposed-vs-approved comparison. */
  proposal?: AssignmentProposalSnapshot;
}

export interface AssignmentAthleteAdjustment {
  athleteId: string;
  name?: string;
  code?: string;
  steps: WorkoutStep[];
  /** The description of this athlete's version (what the athlete and the watch read); omitted keeps the assign's. */
  description?: string;
}

/** POST /api/coach/plan-ready: "the plan for the week is ready" to the chosen athletes. */
export interface SendPlanReadyRequest {
  weekStart: string;
  /** The message for everyone: every chosen athlete gets it, in the push and on the Home card. */
  note: string;
  /** A personal line per athlete, added under the message for everyone (never instead of it). */
  personalNotes: PlanReadyAthleteMessage[];
  athleteIds: string[];
  push: boolean;
  homeCard: boolean;
}

export interface PlanReadyAthleteMessage {
  athleteId: string;
  message: string;
}

/** GET /api/coach/plan-ready/preview?weekStart&note: the text every active athlete would get, from their own week. */
export interface PlanReadyPreview {
  weekStart: string;
  coachName: string;
  note: string;
  athletes: PlanReadyAthletePreview[];
}

export interface PlanReadyAthletePreview {
  athleteId: string;
  name: string;
  message: string;
  runs: number;
  km: number;
  qualityCount: number;
  onWatch: boolean;
}

/** GET/POST /api/coach/plan-ready: sentAt is null before the week's first send. */
export interface PlanReadyStatus {
  weekStart: string;
  sentAt: string | null;
  message: string;
  athleteIds: string[];
  push: boolean;
  homeCard: boolean;
  pushedDevices: number;
}

/** GET /api/athlete/plan-ready: the Home card; null when the coach did not send one to this athlete. */
export interface AthletePlanReadyResponse {
  card: PlanReadyCard | null;
}

/** The athlete's own text, frozen at the send; coachName is empty on broadcasts from before 2026-11-01. */
export interface PlanReadyCard {
  weekStart: string;
  /** The message for everyone (on cards sent before 2026-11-14: the athlete's whole text). */
  message: string;
  /** The coach's personal line to this athlete, shown under the message; empty when none. */
  personalNote?: string;
  coachName?: string;
  sentAt: string;
  /** The weekly km target of the card's own week (the one the coach sees on the board); null when none. */
  targetKm?: number | null;
}

/** B5: PUT /api/coach/assignments/{assignedWorkoutId}/key-session; returns the updated AssignedWorkout. */
export interface SetKeySessionRequest extends PlanningOwnershipInput {
  isKeySession: boolean;
}

export interface CoachAssignmentsQuery {
  clubId: string;
  athleteId?: string;
  groupId?: string;
  dateFrom?: string;
  dateTo?: string;
  status?: string;
}

export interface CancelAssignmentRequest extends PlanningOwnershipInput {}

export interface RescheduleAssignmentRequest extends PlanningOwnershipInput {
  scheduledDate: string;
}

export interface CancelAssignmentBatchRequest extends PlanningOwnershipInput {
  assignmentBatchId: string;
}

export interface RescheduleAssignmentBatchRequest extends PlanningOwnershipInput {
  scheduledDate: string;
}

export interface AthletePlannedWorkoutsQuery {
  clubId: string;
  athleteEmail: string;
  dateFrom?: string;
  dateTo?: string;
  status?: string;
}

export interface AthletePlannedWorkoutDetailQuery {
  clubId: string;
  athleteEmail: string;
}

// Backward-compatible aliases used by existing Coach Athletes UI.
export type PersonalBestsDto = AthletePersonalBests;
export type AthleteProfileDto = Athlete;
export type AthleteProfileListResponseDto = ListResponse<Athlete>;
export type AthleteProfileUpsertRequestDto = AthleteUpsertRequest;
export type CreateAthleteProfileRequestDto = CreatePlanningAthleteRequest;
export type UpdateAthleteProfileRequestDto = UpdatePlanningAthleteRequest;
export type CreateAthleteProfileImageUploadUrlRequestDto = CreateAthleteProfileImageUploadUrlRequest;
export type AthleteProfileImageUploadUrlResponseDto = AthleteProfileImageUploadUrlResponse;

// ---------------------------------------------------------------------------------------------
// Glass redesign, coach side (backend docs/api-contract.md D3/D5). Every field the backend may
// omit is optional, so an older response (or a 404 / 501 before the deploy) never breaks a screen.
// Compliance, HR zone, VDOT and training-load shapes are reused from contracts.ts.

/** D3: one planned workout of a weekly-summary day. */
export interface WeeklySummaryPlannedItem {
  assignedWorkoutId: string;
  name: string;
  scheduledDate: string;
  executionStatus?: ExecutionStatus | null;
  activityId?: string | null;
  /** The athlete-local day of the linked run (yyyy-MM-dd); null while nothing is linked or on an older backend. */
  completedOnDate?: string | null;
  plannedDistanceKm?: number | null;
  plannedDurationSeconds?: number | null;
  compliance?: WorkoutComplianceSummaryDto | null;
}

/** D3: one synced run of a weekly-summary day. */
export interface WeeklySummaryActivityItem {
  activityId: string;
  name?: string | null;
  localDate?: string | null;
  distanceKm?: number | null;
  durationSeconds?: number | null;
  executionStatus?: ExecutionStatus | null;
  assignedWorkoutId?: string | null;
  complianceScore?: number | null;
  /** B14-lite: the athlete's post-run feedback, null until they give it. */
  athleteFeedback?: AthleteFeedbackDto | null;
}

export interface WeeklySummaryDay {
  date: string;
  planned: WeeklySummaryPlannedItem[];
  activities: WeeklySummaryActivityItem[];
  distanceKm?: number | null;
}

/** GET /api/coach/athletes/{athleteId}/plan-vs-actual?weeks=13: one row per week, oldest first. */
export interface PlanVsActualWeekResponse {
  weekStart: string;
  isCurrentWeek: boolean;
  plannedKm: number;
  doneKm: number;
  plannedMinutes: number;
  doneMinutes: number;
  plannedCount: number;
  doneCount: number;
  targetKm?: number | null;
}

export interface AthletePlanVsActualResponse {
  athleteId: string;
  weeks: PlanVsActualWeekResponse[];
}

/** D3: GET /api/coach/athletes/{athleteId}/weekly-summary (same shape as the athlete endpoint). */
export interface AthleteWeeklySummaryResponse {
  athleteId?: string;
  displayName?: string | null;
  weekStart: string;
  weekEnd?: string;
  isCurrentWeek?: boolean;
  /** B11: minutes in Z1..Z5 over the week's runs (one decimal), or null. */
  zoneMinutes?: number[] | null;
  days: WeeklySummaryDay[];
  plannedCount?: number;
  doneCount?: number;
  completedCount?: number;
  partialCount?: number;
  missedCount?: number;
  upcomingCount?: number;
  unplannedRunCount?: number;
  runCount?: number;
  distanceKm?: number;
  plannedDistanceKm?: number | null;
  durationSeconds?: number;
  targetKm?: number | null;
  targetProgress?: number | null;
  /** Due workouts: doneCount + missedCount (upcoming ones are not due). */
  dueCount?: number;
  /** Adherence: doneCount / dueCount (0-1), null while nothing is due. */
  adherenceRate?: number | null;
  /** Workouts with a compliance score: the base of avgComplianceScore. */
  scoredCount?: number;
  /** Execution: mean score of the executed workouts (0-1), null when none has one. Name kept for compatibility. */
  avgComplianceScore?: number | null;
}

export type CoachGarminStatus = 'connected' | 'needs_reconnect' | 'not_connected' | string;
/** Needs-attention reasons, most urgent first (the backend sends them in this order). */
export type CoachAttentionReason =
  | 'delivery_failed'
  | 'unsent_workouts'
  | 'pain_reported'
  | 'health_review'
  | 'feedback_note'
  | 'new_comment'
  | 'workout_to_review'
  | 'race_to_approve'
  | 'goal_removed'
  | 'intake_submitted'
  | 'missed_key_session'
  | 'missed_workouts'
  | 'no_upcoming_plan'
  | 'load_spike'
  | 'low_adherence'
  | 'low_compliance'
  | 'garmin_reconnect'
  | 'no_recent_run'
  | 'app_moved'
  | 'garmin_move_pending'
  | 'app_not_moved'
  | 'app_not_installed'
  | 'push_off'
  | 'app_installed'
  | 'garmin_moved'
  | 'history_file_pending'
  | 'history_missing'
  | 'history_imported'
  | 'away_conflict'
  | 'race_soon'
  | string;

/** B5: one reason of one athlete, with when it happened and whether the coach handled it. */
export interface CoachAttentionItem {
  reason: CoachAttentionReason;
  /** When it happened (ISO date or date-time); null for standing reasons such as `no_upcoming_plan`. */
  occurredAt: string | null;
  /** Short human text, e.g. the pain note or the missed workout name. */
  detail: string | null;
  handled: boolean;
  /** workout_to_review: the latest workout waiting for the coach's review (assignment id), its linked run and how many wait. */
  workoutId?: string | null;
  activityId?: string | null;
  count?: number | null;
  /** workout_to_review: the day (yyyy-MM-dd) the latest waiting workout was run; null on runs saved before it existed. */
  runDate?: string | null;
  /** new_comment: the thread of the latest unread comment ("w:{assignedWorkoutId}" or "a:{activityId}"). */
  threadKey?: string | null;
  /** The workouts behind the reason, by date (yyyy-MM-dd), so the app writes its own line; null when not about workouts. */
  workouts?: ReadonlyArray<CoachAttentionWorkout> | null;
  /** pain_reported: the athlete's own pain note. feedback_note: the run note itself. */
  note?: string | null;
  /** race_soon: the race's day (yyyy-MM-dd), so the link opens its race-day plan on the board. */
  date?: string | null;
  /** race_to_approve: every race waiting for the coach, soonest first. goal_removed: the deleted upcoming races. Absent on older backends. */
  races?: ReadonlyArray<CoachAttentionRace> | null;
}

/** added: a new race; updated: an edit of a race the coach confirmed; removed: the athlete deleted it. */
export type CoachAttentionRaceChange = 'added' | 'updated' | 'removed';

/** One field the athlete changed, raw: dates yyyy-MM-dd, distance in km ("21.1"), priority "A"/"B"/"C". */
export interface CoachAttentionRaceFieldChange {
  field: 'title' | 'date' | 'distance' | 'goalTime' | 'priority' | 'notes' | string;
  from?: string | null;
  to?: string | null;
}

export interface CoachAttentionRace {
  eventId: string;
  title: string;
  /** The race's day (yyyy-MM-dd). */
  date: string;
  distanceKm?: number | null;
  goalTime?: string | null;
  /** Absent on older backends (read as "added"). */
  change?: CoachAttentionRaceChange | null;
  /** updated: what changed since the coach confirmed it; empty when nothing the coach sees changed. */
  changes?: ReadonlyArray<CoachAttentionRaceFieldChange> | null;
  /** removed: when the athlete deleted it (ISO date-time). */
  removedAt?: string | null;
}

export interface CoachAttentionWorkout {
  date?: string | null;
  name: string;
}

/** B5: POST /api/coach/attention/handled. `handled: false` reopens it. */
export interface MarkAttentionHandledRequest extends PlanningOwnershipInput {
  athleteId: string;
  reason: CoachAttentionReason;
  handled: boolean;
}

export interface MarkAttentionHandledResponse {
  athleteId: string;
  reason: CoachAttentionReason;
  /** Null once reopened. */
  handledAt: string | null;
}

/** B6: one day of the roster week strip. */
export type CoachRosterWeekDayStatus = 'done' | 'partial' | 'missed' | 'planned' | 'unplanned_run' | 'rest' | string;

export interface CoachRosterWeekDay {
  /** yyyy-MM-dd */
  date: string;
  status: CoachRosterWeekDayStatus;
}

export interface CoachDashboardDevices {
  connected?: number;
  needsReconnect?: number;
  notConnected?: number;
}

export interface CoachNeedsAttentionItem {
  athleteId: string;
  displayName?: string | null;
  /** The athlete's sign-in email (opens a workout of the row). */
  email?: string | null;
  /** Unhandled reasons only (B5). */
  reasons: CoachAttentionReason[];
  /** B5: every reason (handled or not) in urgency order. Absent on older backends. */
  attentionItems?: CoachAttentionItem[] | null;
  /** B5: reasons the coach already handled. */
  handledReasons?: CoachAttentionReason[] | null;
  missedCount?: number | null;
  /** The athlete's weekly execution (avgComplianceScore). */
  complianceScore?: number | null;
  /** The athlete's weekly adherence (done / due), null while nothing is due. */
  adherenceRate?: number | null;
  lastRunDate?: string | null;
  garminStatus?: CoachGarminStatus | null;
}

export interface CoachUpcomingItem {
  assignedWorkoutId: string;
  athleteId: string;
  athleteName?: string | null;
  name: string;
  scheduledDate: string;
  executionStatus?: ExecutionStatus | null;
  plannedDistanceKm?: number | null;
}

export interface CoachUpcomingRace {
  eventId: string;
  athleteId?: string | null;
  athleteName?: string | null;
  title: string;
  distanceKm?: number | null;
}

export interface CoachUpcomingDay {
  date: string;
  items: CoachUpcomingItem[];
  /** Confirmed races of the club's athletes on this day. */
  races?: CoachUpcomingRace[] | null;
  /** Athletes marked unavailable on this day. */
  awayAthleteIds?: string[] | null;
  /** Athletes not away that day with no workout in that day's week. */
  athletesWithoutPlan?: number | null;
}

/** One key session (a library workout) of the pulse week; reps are null without a step-by-step result. */
export interface CoachPulseWorkout {
  assignedWorkoutId: string;
  activityId?: string | null;
  name: string;
  code: string;
  scheduledDate: string;
  executionStatus: ExecutionStatus | string;
  repsHit?: number | null;
  repsTotal?: number | null;
  repsFast?: number | null;
}

export interface CoachPulseAthlete {
  athleteId: string;
  displayName: string;
  email?: string | null;
  repsHit: number;
  repsTotal: number;
  repsFast: number;
  mainPartCompliance?: number | null;
  keyDone: number;
  keyDue: number;
  keyMissed: number;
  onTrack: boolean;
  workouts: CoachPulseWorkout[];
}

/** Coach pulse: how well the team runs the main part of its key sessions this week. */
export interface CoachPulse {
  repsHit: number;
  repsTotal: number;
  repsFast: number;
  /** repsHit / repsTotal (0-1), null while no key session has a step result. */
  mainPartCompliance?: number | null;
  /** The same share over the 4 weeks before. */
  mainPartComplianceBaseline?: number | null;
  fastRate?: number | null;
  fastAthleteCount: number;
  keyDone: number;
  keyDue: number;
  keyPlanned: number;
  trackedCount: number;
  onTrackCount: number;
  /** The main-part target (0.8). */
  target: number;
  /** Weakest main part first. */
  athletes: CoachPulseAthlete[];
}

/** D3: GET /api/coach/dashboard */
/** GET /api/coach/planning-summary: counts for the coach hub cards. */
export interface CoachPlanningSummaryResponse {
  athletes: number;
  groups: number;
  templates: number;
  /** Workouts scheduled this local week (Sunday–Saturday), cancelled ones excluded. */
  scheduledThisWeek: number;
  weekStart?: string;
  weekEnd?: string;
}

export interface CoachDashboardResponse {
  weekStart: string;
  weekEnd?: string;
  isCurrentWeek?: boolean;
  athleteCount?: number;
  plannedCount?: number;
  doneCount?: number;
  completedCount?: number;
  partialCount?: number;
  missedCount?: number;
  upcomingCount?: number;
  /** Team due workouts: doneCount + missedCount. */
  dueCount?: number;
  distanceKm?: number;
  /** Team execution: mean of every stored compliance score of the week (0-1). */
  teamCompliance?: number | null;
  /** Team adherence: doneCount / dueCount (0-1), null while nothing is due. */
  teamAdherence?: number | null;
  devices?: CoachDashboardDevices | null;
  needsAttention?: CoachNeedsAttentionItem[] | null;
  upcoming?: CoachUpcomingDay[] | null;
  pulse?: CoachPulse | null;
  /** Next week's workouts still waiting to be sent to Garmin-connected athletes. */
  draftsNextWeek?: { workoutCount: number; athleteCount: number } | null;
  /** The week before weekStart, same rules, for the trend sentence. */
  previousWeek?: CoachPreviousWeek | null;
}

export interface CoachPreviousWeek {
  weekStart: string;
  doneCount: number;
  dueCount: number;
  distanceKm: number;
  teamCompliance?: number | null;
  teamAdherence?: number | null;
}

export interface CoachRosterAthlete {
  athleteId: string;
  displayName?: string | null;
  email?: string | null;
  groupId?: string | null;
  groupName?: string | null;
  groupIds?: string[] | null;
  vdot?: number | null;
  /** Threshold and easy pace (s/km) from the same pace set the workouts resolve against. */
  thresholdPaceSeconds?: number | null;
  easyPaceSeconds?: number | null;
  /** Easy HR band at 70% of max HR (ceiling − 5 .. ceiling); null without a real max HR. */
  easyHrLow?: number | null;
  easyHrHigh?: number | null;
  weekDistanceKm?: number | null;
  weekTargetKm?: number | null;
  weekTargetProgress?: number | null;
  /** Weekly execution (avgComplianceScore). */
  weekCompliance?: number | null;
  /** Weekly adherence (adherenceRate), null while nothing is due. */
  weekAdherence?: number | null;
  doneCount?: number | null;
  plannedCount?: number | null;
  missedCount?: number | null;
  dueCount?: number | null;
  lastRunDate?: string | null;
  garminStatus?: CoachGarminStatus | null;
  /** Unhandled reasons only (B5). */
  flags?: CoachAttentionReason[] | null;
  /** B5: every reason (handled or not) in urgency order. Absent on older backends. */
  attentionItems?: CoachAttentionItem[] | null;
  /** B5: reasons the coach already handled. */
  handledReasons?: CoachAttentionReason[] | null;
  /** B6: 7 days, Sunday first. Absent on older backends. */
  weekDays?: CoachRosterWeekDay[] | null;
  /** Athletes screen (mobile tiles and peek). Planned = the workouts on the board this week. */
  plannedWeekKm?: number | null;
  plannedToDateKm?: number | null;
  /** Last week, Sunday through the same weekday as asOfDate. */
  prevWeekToDateKm?: number | null;
  weekDurationMinutes?: number | null;
  plannedWeekMinutes?: number | null;
  plannedToDateMinutes?: number | null;
  prevWeekToDateMinutes?: number | null;
  /** The 4 weeks before the selected one, oldest first. */
  recentWeeks?: CoachRosterHistoryWeek[] | null;
  /** Set by the coach, or `away` from the athlete's unavailable days; null = active. */
  coachStatus?: CoachAthleteStatus | null;
  coachStatusUntil?: string | null;
  coachStatusSource?: 'coach' | 'athlete' | null;
  /** `minutes` for beginners and run-walk: the ring reads weekDurationMinutes / weeklyTargetMinutes. */
  targetUnit?: WeeklyTargetUnit | null;
  weeklyTargetMinutes?: number | null;
  nextRace?: CoachRosterNextRace | null;
  /** The first workout from today on that is still to run; null = nothing planned. */
  nextWorkout?: CoachRosterNextWorkout | null;
}

export interface CoachRosterNextWorkout {
  assignedWorkoutId: string;
  name: string;
  code?: string | null;
  date: string;
  plannedDistanceKm?: number | null;
}

export type CoachAthleteStatus = 'injured' | 'limited' | 'sick' | 'vacation' | 'away';
export type CoachSettableStatus = Exclude<CoachAthleteStatus, 'away'>;
export type WeeklyTargetUnit = 'km' | 'minutes';

export interface CoachRosterHistoryWeek {
  weekStart: string;
  distanceKm: number;
  durationMinutes: number;
}

export interface CoachRosterNextRace {
  title: string;
  date: string;
  distanceKm?: number | null;
}

/** PUT /api/coach/athletes/{athleteId}/roster-settings: the whole state (an empty status clears it). */
export interface SetRosterSettingsRequest {
  coachStatus?: CoachSettableStatus | '' | null;
  coachStatusUntil?: string | null;
  targetUnit?: WeeklyTargetUnit | null;
  weeklyTargetMinutes?: number | null;
}

export interface RosterSettingsResponse {
  athleteId: string;
  coachStatus?: CoachSettableStatus | null;
  coachStatusUntil?: string | null;
  targetUnit: WeeklyTargetUnit;
  weeklyTargetMinutes?: number | null;
}

export interface CoachRosterGroup {
  groupId: string;
  name: string;
  athleteCount?: number;
  plannedCount?: number;
  doneCount?: number;
  missedCount?: number;
  dueCount?: number;
  distanceKm?: number;
  /** Execution: plain mean of the members' weekCompliance. */
  compliance?: number | null;
  /** Adherence: summed doneCount / summed dueCount, null while nothing is due. */
  adherence?: number | null;
  needsAttentionCount?: number;
}

/** D3: GET /api/coach/roster */
export interface CoachRosterResponse {
  weekStart: string;
  weekEnd?: string;
  groupId?: string | null;
  /** The last day the "to date" numbers count (today, or the week's last day once it is over). */
  asOfDate?: string | null;
  athletes: CoachRosterAthlete[];
  groups?: CoachRosterGroup[] | null;
}

export interface CoachRosterQuery {
  weekStart?: string;
  groupId?: string;
}

/** D5: PUT /api/coach/athletes/{athleteId}/hr-zones (exactly 5 contiguous zones, Z1 first). */
export interface UpdateAthleteHrZonesRequest {
  zones: Array<{ zone: number; lowBpm: number; highBpm: number }>;
}

// ---- Training plans (multi-week plans; stored by the backend beside library workouts) ----

export type TrainingPlanPhase = 'base' | 'build' | 'peak' | 'taper' | 'recovery' | 'race';
export type TrainingPlanLevel = 'beginner' | 'intermediate' | 'advanced';
export type TrainingPlanAnchor = 'start' | 'end';

/** A workout kept inside the plan itself (not in the library). */
export interface TrainingPlanInlineWorkout {
  name: string;
  description?: string;
  notes?: string;
  workoutType?: WorkoutType;
  code?: string;
  steps: WorkoutStep[];
}

export interface TrainingPlanItem {
  itemId: string;
  /** 1-based week. */
  week: number;
  /** 0 = Sunday ... 6 = Saturday. */
  dayOfWeek: number;
  /** Library workout; the live template is used when the plan is applied. */
  templateId?: string | null;
  inline?: TrainingPlanInlineWorkout | null;
  notes: string;
  isKeySession: boolean;
}

export interface TrainingPlanWeek {
  week: number;
  phase: TrainingPlanPhase | '';
  notes: string;
}

export interface TrainingPlan {
  planId: string;
  clubId: string;
  name: string;
  description: string;
  goal: string;
  raceDistanceMeters?: number | null;
  level: TrainingPlanLevel | '';
  weeks: number;
  sessionCount: number;
  keySessionCount: number;
  items: TrainingPlanItem[];
  weekDetails: TrainingPlanWeek[];
  createdByCoachEmail: string;
  updatedByCoachEmail: string;
  createdAt: string;
  updatedAt: string;
  version: number;
  /** from-calendar only: workouts that could not be copied. */
  skippedCount?: number;
}

export interface SaveTrainingPlanRequest extends PlanningOwnershipInput {
  name: string;
  description: string;
  goal: string;
  raceDistanceMeters?: number | null;
  level: TrainingPlanLevel | '';
  weeks: number;
  items: Array<{
    itemId?: string;
    week: number;
    dayOfWeek: number;
    templateId?: string | null;
    inline?: TrainingPlanInlineWorkout | null;
    notes: string;
    isKeySession: boolean;
  }>;
  weekDetails: TrainingPlanWeek[];
  /** Update only: a different stored version is a 409. */
  expectedVersion?: number;
}

export interface CreateTrainingPlanFromCalendarRequest extends PlanningOwnershipInput {
  name: string;
  athleteId: string;
  dateFrom: string;
  dateTo: string;
}

export interface ApplyTrainingPlanRequest extends PlanningOwnershipInput {
  athleteIds?: string[];
  groupId?: string;
  anchor: TrainingPlanAnchor;
  /** yyyy-MM-dd: a day of week 1, or the race date. */
  date: string;
  skipPast: boolean;
  dryRun: boolean;
}

export interface TrainingPlanConflict {
  athleteId: string;
  athleteName: string;
  date: string;
  existingWorkoutName: string;
  existingAssignedWorkoutId: string;
  planWorkoutName: string;
}

export interface TrainingPlanProblem {
  code: string;
  message: string;
  athleteId?: string | null;
  date?: string | null;
  week?: number | null;
  dayOfWeek?: number | null;
}

export interface TrainingPlanApplyResponse {
  planId: string;
  dryRun: boolean;
  anchor: TrainingPlanAnchor;
  planStartDate: string;
  firstDate?: string | null;
  lastDate?: string | null;
  weekdaysShifted: boolean;
  athleteCount: number;
  sessionsPerAthlete: number;
  skippedPastCount: number;
  skippedDuplicateCount: number;
  totalAssignments: number;
  createdCount: number;
  assignmentBatchId?: string | null;
  conflicts: TrainingPlanConflict[];
  problems: TrainingPlanProblem[];
}

// ---- Week autofill (A: context, B: settings, C: apply) -------------------------------------------------

/** 'none' (default): autofill easy and long runs carry no target. */
export type AutofillEasyMode = 'none' | 'pace' | 'hr';
export type AutofillBlockReason = 'unavailable' | 'race';

export interface WeekAutofillEasyTarget {
  mode: AutofillEasyMode;
  /** Slow end of the Easy zone (sec/km); null when it cannot be resolved. */
  easySlowPaceSeconds: number | null;
  vdot: number | null;
  hrLow: number;
  hrHigh: number;
  maxHr: number | null;
}

export interface WeekAutofillBlockedDate {
  date: string;
  reason: AutofillBlockReason;
  /** Race only (omitted by older backends): the race-day plan is built from these. */
  eventId?: string | null;
  title?: string | null;
  distanceKm?: number | null;
  goalTime?: string | null;
  goalTimeSeconds?: number | null;
  /** The coach-approved goal; race splits come only from it ("ממתין לאישור יעד" without it). */
  approvedGoalTime?: string | null;
  approvedGoalSeconds?: number | null;
  racePriority?: string | null;
}

export interface WeekAutofillAthleteContext {
  athleteId: string;
  targetKm: number | null;
  /** True when no history entry exists exactly for this week (the target continues from an earlier week). */
  targetIsCarried: boolean;
  /** True when the goal is the week's volume in the approved season plan (the plan drives the weekly goal). */
  targetFromSeason?: boolean;
  /** The week's volume in the season plan when the plan drives the goal; also set under a goal typed for this week
   * (targetFromSeason false): clearing the typed goal returns the week to this number. */
  seasonTargetKm?: number | null;
  /** What the week returns to without a one-week exception; also the season's peak volume. */
  standingTargetKm: number | null;
  previousWeekTargetKm: number | null;
  previousWeekCompletedKm: number | null;
  completedKm: number;
  unplannedRuns: Array<{ date: string; distanceKm: number }>;
  /** Standing default rest days, 0 = Sunday .. 6 = Saturday. */
  restDays: number[];
  /** Per-week override; null = use restDays. */
  restDaysThisWeek: number[] | null;
  /** 6 = Saturday (default) or 5 = Friday. */
  longRunDay: number;
  easyTarget: WeekAutofillEasyTarget;
  blockedDates: WeekAutofillBlockedDate[];
  /** The coach rejected every suggestion of this week (suggestions panel). Omitted by older backends. */
  /** The coach marked the run/walk ladder as finished: proposed as a runner. Omitted by older backends. */
  runwalkDone?: boolean;
  /** The coach marked the athlete as training by feel: quality sessions are proposed with no pace. Omitted by older backends. */
  qualityByFeel?: boolean;
  rejectedAllThisWeek?: boolean;
  /** Days of this week whose suggested run the coach rejected; nothing is suggested there. */
  rejectedDatesThisWeek?: string[];
  /** Week proposal inputs: recent load, the quality ladder and the next race. Omitted by older backends. */
  history?: WeekProposalHistory;
  /** This week of the athlete's approved season plan: the proposal is built from it. Null or omitted without one. */
  season?: WeekProposalSeason | null;
}

/** One week of the approved season plan, as the weekly proposal reads it. Session kinds are SeasonWeek's. */
export interface WeekProposalSeason {
  weekNumber: number;
  totalWeeks: number;
  phase: 'build' | 'specific' | 'taper' | string;
  deload: boolean;
  recovering: boolean;
  postRace: boolean;
  raceName: string;
  raceDate: string;
  raceDistanceKm: number | null;
  plannedKm: number | null;
  longKm: number | null;
  longRun: string | null;
  longRunOther?: string | null;
  marathonKmInLong: number | null;
  halfMarathonKmInLong: number | null;
  /** The long's fast part pace (M, HM, M_HM, T, M_T, every_km, hills, other); null for a shape with none. */
  longRunPace?: string | null;
  longRunPaceOther?: string | null;
  /** Km at that pace in this week's long. */
  longFastKm?: number | null;
  /** The coach's segments, sized for this week (the filler holds the rest). */
  longRunSegments?: SeasonLongSegment[] | null;
  /** An easy long that ends with Strides. */
  longRunStrides?: boolean;
  keySession: string | null;
  keySessionOther?: string | null;
  keySessionCode?: string | null;
  /** Main part km. */
  keySessionKm: number | null;
  /** 0 = Sunday. */
  keySessionDay: number;
  marathonKmInKey?: number | null;
  secondSession: string | null;
  secondSessionOther?: string | null;
  secondSessionKm: number | null;
  secondSessionDay: number;
  note?: string | null;
  /** A goal with no race: the week is run-walk sessions of ladderStep, in minutes. None for a race plan. */
  goalKind?: SeasonGoalKind | null;
  /** A training block with no race: raceName is empty and raceDate is the day after the block ends. */
  noRace?: boolean;
  /** A ladder plan only, in minutes. ladderStep 1–12 in the ladder block, none after it. */
  ladderStep?: number | null;
  /** The coach runs the week before again: same step, every week after moves on by one. */
  repeat?: boolean;
  sessions?: number | null;
  weekMinutes?: number | null;
  sessionMinutes?: number | null;
  varietyMinutes?: number | null;
  longMinutes?: number | null;
  /** The longest run of the week without a walk break. */
  continuousMinutes?: number | null;
  races: Array<{ name: string; date: string; distanceKm: number | null; priority: string; replacesKeySession: boolean; replacesLong?: boolean }>;
}

export interface WeekProposalHistory {
  /** Completed km of the 3 weeks before this one, the latest first. */
  recentWeeksKm: number[];
  lastLongKm: number | null;
  /** Coach-scheduled sessions of the 6 weeks before, oldest first. */
  /** Score: the run's compliance, 0–100 (0–1 on an older server). Name: missing on an older server. */
  /** longestRunSeconds / runSeconds: the main part's longest running without a walk, and all of it (missing on an older server). */
  recentQuality: Array<{ date: string; code: string; workoutType: string; sourceTemplateId?: string | null; executed: boolean; score?: number | null; name?: string | null; fromProposal?: boolean; longestRunSeconds?: number | null; runSeconds?: number | null }>;
  /** Days of the last 10 with a run the athlete reported pain on. */
  painDates: string[];
  /** Runs of the last 10 days with the athlete's feedback, oldest first (missing on an older server). */
  recentFeedback?: Array<{ date: string; rpe: number; pain: boolean; painLevel?: number | null; painRegions: string[] }>;
  /** Effort ratings of the 14 days before the week, oldest first (missing on an older server). */
  recentEffort?: Array<{ date: string; rpe: number }>;
  nextRace: { date: string; title?: string | null; distanceKm?: number | null; priority?: string | null; weeksOut: number } | null;
  /** Latest confirmed race of the 14 days before the week start. */
  lastRaceDate?: string | null;
  /** That race's distance in km (null when the calendar has none; missing on an older server). */
  lastRaceDistanceKm?: number | null;
  /** That race's priority (A, B, C or null); a B or C race on the way to an A race leaves the week after it as it was. */
  lastRacePriority?: string | null;
  /** Confirmed races of the 3 days just after the week: no long run on its last days (missing on an older server). */
  raceDatesAhead?: string[];
}

export interface WeekAutofillContextResponse {
  weekStart: string;
  today: string;
  athletes: WeekAutofillAthleteContext[];
}

export interface WeekAutofillContextQuery {
  clubId: string;
  coachEmail: string;
  weekStart: string;
  groupId?: string;
  athleteIds?: string;
}

export interface WeekAutofillSettingsItem {
  athleteId: string;
  targetKm?: number;
  /** True: the target is an exception for this week alone. Absent: it stands from this week on. */
  targetThisWeekOnly?: boolean;
  /** True (with no targetKm): drops the goal typed for this week alone; the week returns to the season plan. */
  clearTargetThisWeek?: boolean;
  restDays?: number[];
  restDaysThisWeek?: number[];
  clearRestDaysThisWeek?: boolean;
  longRunDay?: number;
  /** True: the athlete finished the run/walk ladder. */
  runwalkDone?: boolean;
  /** True: quality sessions by feel. False: by pace again. */
  qualityByFeel?: boolean;
  easyTargetMode?: AutofillEasyMode;
  easyHrLow?: number;
  easyHrHigh?: number;
  /** Replaces this week's rejection; false + [] restores it. */
  rejectAllThisWeek?: boolean;
  rejectedDatesThisWeek?: string[];
}

export interface WeekAutofillSettingsRequest extends PlanningOwnershipInput {
  weekStart: string;
  items: WeekAutofillSettingsItem[];
}

export type WeekAutofillRunTarget =
  | { mode: 'pace'; paceSeconds: number }
  | { mode: 'hr'; hrLow: number; hrHigh: number }
  | { mode: 'none' };

export interface WeekAutofillApplyRun {
  date: string;
  distanceKm: number;
  kind: 'easy' | 'long' | 'race' | 'warmup';
  slot: 'single' | 'morning' | 'evening';
  name: string;
  code: string;
  /** Not used by a race (its segments carry the paces). */
  target?: WeekAutofillRunTarget;
  /** Race only: negative-split segments in running order. */
  segments?: Array<{ distanceKm: number; paceSeconds: number }>;
  /** Warm-up only: 100 m Strides (with a 60 s jog) at its end. */
  stridesCount?: number;
  /** Easy/long only: the run as the coach built it in the workout builder; left out, one step of distanceKm. */
  steps?: WorkoutStep[];
  /** The description written from the steps (a plain run: from its one step), and with steps the coach's notes for the athlete. */
  description?: string;
  notes?: string;
  /** The week proposal's own suggestion this run came from, before the coach's edits (kept for comparison). */
  proposal?: AssignmentProposalSnapshot;
  /** The coach dropped this run on a day that already holds a run: added there even beside an approved run. */
  addToDay?: boolean;
}

/**
 * What the week proposal suggested for an approved run, stored next to it for the proposed-vs-approved
 * comparison. `kind: 'none'`: the proposal had nothing the run came from (the coach added it). Never shown.
 */
export interface AssignmentProposalSnapshot {
  date?: string;
  kind: 'easy' | 'long' | 'quality' | 'race' | 'warmup' | 'none';
  slot?: string;
  distanceKm?: number;
  name?: string;
  code?: string;
  /** The Library workout of a quality or long-run pick. */
  templateId?: string;
  target?: WeekAutofillRunTarget;
  /** The proposal's mode for the athlete that week. */
  mode?: string;
}

export interface WeekAutofillApplyRequest extends PlanningOwnershipInput {
  weekStart: string;
  replaceAssignmentIds?: string[];
  athletes: Array<{ athleteId: string; runs: WeekAutofillApplyRun[] }>;
}

export interface WeekAutofillApplyResponse {
  assignmentBatchId: string;
  createdCount: number;
  cancelledCount: number;
  items: AssignedWorkout[];
}

export type SeasonPhase = 'build' | 'specific' | 'taper' | 'ladder' | 'consolidation' | 'continuous';

/** A goal with no race: run this long without a walk break by the target date. */
export type SeasonGoalKind = 'continuous_5k' | 'continuous_10k' | 'continuous_30m' | 'other';
export const SEASON_GOAL_KINDS: SeasonGoalKind[] = ['continuous_5k', 'continuous_10k', 'continuous_30m', 'other'];

/** careful = injury / 55+ / BMI 30+: one level down, first week twice. ex_runner: one level up. */
export type SeasonStartModifier = 'careful' | 'ex_runner';

export interface SeasonBlock {
  phase: SeasonPhase;
  weeks: number;
  keySession: string;
  secondSession: string;
  longRun: string;
  keySessionOther?: string | null;
  secondSessionOther?: string | null;
  longRunOther?: string | null;
  /** Taken in turn after the main kind, week by week. */
  keySessionAlternates?: string[];
  secondSessionAlternates?: string[];
  /** The long run of a lighter week; none = the block's. */
  longRunInLightWeek?: string | null;
  /** The pace of the long's fast part, for the shapes that have one. */
  longRunPace?: string | null;
  longRunPaceOther?: string | null;
  /** Km at that pace each week; with longRunFastKmTo it grows across the block. */
  longRunFastKm?: number | null;
  longRunFastKmTo?: number | null;
  /** The long run segment by segment (2026-11-28); none = the shape as before. */
  longRunSegments?: SeasonLongSegment[] | null;
  /** An easy long ends with Strides. */
  longRunStrides?: boolean;
  /** A ladder plan only: sessions a week, 2–4 (none = 3). */
  sessions?: number | null;
}

export interface SeasonWeekRace {
  goalId: string;
  name: string;
  date: string;
  distanceKm?: number | null;
  priority: string;
  targetTime?: string | null;
  replacesKeySession: boolean;
  /** The race also takes the long run's place (missing on an older server = false). Both false: on top of the week. */
  replacesLong?: boolean;
}

export interface SeasonWeek {
  number: number;
  weekStart: string;
  phase: SeasonPhase;
  deload: boolean;
  deloadByCoach: boolean;
  postRace: boolean;
  /** Null until a formula or the coach sets it. */
  plannedKm?: number | null;
  longKm?: number | null;
  marathonKmInLong?: number | null;
  marathonKmInKey?: number | null;
  marathonKmInSecond?: number | null;
  /** Target pace inside a half marathon long. */
  halfMarathonKmInLong?: number | null;
  /** Too heavy a week for intervals: the easy run of this day carries Strides. */
  stridesDay?: number | null;
  thresholdKm?: number | null;
  intervalKm?: number | null;
  /** Number field -> "computed" | "coach". */
  sources: Record<string, string>;
  keySessionDay?: number | null;
  secondSessionDay?: number | null;
  /** The main part of each session, from the formulas. */
  keySessionKm?: number | null;
  secondSessionKm?: number | null;
  /** The easy days cannot carry this week's km, so a second run on one day would help. */
  doubleRunHelps?: boolean;
  /** Held below the normal line after a long race. */
  recovering?: boolean;
  keySessionCode?: string | null;
  secondSession?: string | null;
  longRun?: string | null;
  /** Whose turn this week is, from the block; the week's own choice above comes first. */
  keySessionTurn?: string | null;
  secondSessionTurn?: string | null;
  longRunTurn?: string | null;
  /** This week's pace of the long's fast part; none = the block's. */
  longRunPace?: string | null;
  /** Km at that pace this week (from the block, or the coach's own). */
  longFastKm?: number | null;
  /** This week's own segments; none = the block's. */
  longRunSegments?: SeasonLongSegment[] | null;
  note?: string | null;
  /** A ladder plan only, in minutes. ladderStep 1–12 in the ladder block, none after it. */
  ladderStep?: number | null;
  /** The coach runs the week before again: same step, every week after moves on by one. */
  repeat?: boolean;
  sessions?: number | null;
  weekMinutes?: number | null;
  sessionMinutes?: number | null;
  varietyMinutes?: number | null;
  longMinutes?: number | null;
  /** The longest run of the week without a walk break. */
  continuousMinutes?: number | null;
  races: SeasonWeekRace[];
}

export interface SeasonPlan {
  clubId: string;
  athleteId: string;
  status: 'draft' | 'approved';
  raceGoalId: string;
  raceName: string;
  raceDate: string;
  raceDistanceKm?: number | null;
  /** A goal with no race: raceGoalId is empty, raceDate is the target date, raceName the coach's words for "other". */
  goalKind?: SeasonGoalKind | null;
  /**
   * A training block with no race: raceGoalId and raceName are empty, raceDate is the Sunday after the last week,
   * and raceDistanceKm is the distance its sessions are chosen for. No taper.
   */
  noRace?: boolean;
  /** 0–4, the ladder level the athlete starts at. */
  startLevel?: number | null;
  startModifiers?: SeasonStartModifier[];
  startWeek: string;
  deloadEvery: number;
  /** Typed by the coach when the runs are too few to read. */
  startingWeeklyKm?: number | null;
  startingLongestKm?: number | null;
  /** This plan's own peak week. It starts from the athlete's weekly target and then belongs to the plan. */
  peakWeeklyKm?: number | null;
  peakLongKm?: number | null;
  /** The peak long the formulas worked to: what the coach typed, or what the distance and the volume allow. */
  computedPeakLongKm?: number | null;
  deloadSizePercent?: number | null;
  taperStepsPercent?: number[] | null;
  marathonShareCapPercent?: number | null;
  longMarathonShareCapPercent?: number | null;
  weeklyRiseCapPercent?: number | null;
  riseCapAfterLightWeekPercent?: number | null;
  rulesVersion?: string | null;
  blocks: SeasonBlock[];
  weeks: SeasonWeek[];
  approvedAt?: string | null;
  approvedByEmail?: string | null;
  updatedAt: string;
  updatedByEmail: string;
  /** The plan was made from another athlete's plan: whose, and when. A line of origin only, nothing links the plans. */
  copiedFromAthleteId?: string | null;
  copiedAt?: string | null;
  /** The athlete's weekly km goal follows the plan: once approved, a week's goal is that week's volume here. */
  targetFollowsPlan?: boolean;
}

export interface SaveSeasonPlanRequest {
  /** Read only when the race holds no distance of its own. */
  raceDistanceKm?: number | null;
  raceGoalId: string;
  /** A goal with no race: raceGoalId is not read. */
  goalKind?: SeasonGoalKind | null;
  targetDate?: string | null;
  goalOther?: string | null;
  startLevel?: number | null;
  startModifiers?: SeasonStartModifier[];
  startWeek: string;
  deloadEvery: number;
  /** A training block with no race: this many weeks from startWeek (4-26). raceDistanceKm is then the distance the sessions are for. */
  noRaceWeeks?: number | null;
  /** The athlete's weekly km goal follows the plan's weeks once it is approved. */
  targetFollowsPlan?: boolean;
  startingWeeklyKm?: number | null;
  startingLongestKm?: number | null;
  peakWeeklyKm?: number | null;
  peakLongKm?: number | null;
  deloadSizePercent?: number | null;
  taperStepsPercent?: number[] | null;
  marathonShareCapPercent?: number | null;
  longMarathonShareCapPercent?: number | null;
  weeklyRiseCapPercent?: number | null;
  riseCapAfterLightWeekPercent?: number | null;
  blocks: SeasonBlock[];
  weeks: SeasonWeek[];
}

export interface SeasonRaceOption {
  goalId: string;
  name: string;
  date: string;
  distanceKm?: number | null;
  /** The race holds no distance of its own, so the coach sets it on the plan. */
  distanceOpen?: boolean;
  priority: string;
  targetTime?: string | null;
  daysUntil: number;
  isPast?: boolean;
}

export interface SeasonPlanWarning {
  code: string;
  weekNumber?: number | null;
  count?: number | null;
  raceName?: string | null;
  otherRaceName?: string | null;
}

export interface SeasonPlanContextResponse {
  plan?: SeasonPlan | null;
  draft?: SeasonPlan | null;
  races: SeasonRaceOption[];
  startingPoint: SeasonStartingPoint;
  warnings: SeasonPlanWarning[];
  /** The saved plan against what was assigned and run; none with no saved plan. */
  progress?: SeasonProgress | null;
  today: string;
  /** How many athletes hold a plan made from this one (missing on an older server = none). */
  copyCount?: number;
}

/** "Apply the change also to": this plan's structure, as it is now, on the plans made from it. */
export interface SeasonChangeRequest {
  save: boolean;
  /** Empty on a preview: every plan made from this one is answered. */
  athleteIds: string[];
}

export interface SeasonChangeRow {
  athleteId: string;
  status: 'draft' | 'approved';
  blocked?: 'no_target_race' | null;
  /** Weeks whose sessions or numbers would differ; weeks already run or sent never do. */
  weeksChanged: number;
  firstChangedWeek?: string | null;
  saved: boolean;
}

export interface SeasonChangeResponse {
  rows: SeasonChangeRow[];
}

export interface SeasonStartingPoint {
  weeklyKm?: number | null;
  longestKm?: number | null;
  vdot?: number | null;
  weeksWithRuns?: number;
  /** False = too few weeks with runs: the coach types the starting point. */
  enough?: boolean;
}

export interface SeasonSessionActual {
  assignedWorkoutId: string;
  name: string;
  scheduledDate: string;
  status: string;
  activityId?: string | null;
  stepsHit?: number | null;
  stepsTotal?: number | null;
}

export type SeasonWeekStatus = 'met' | 'one_missing' | 'off_track';

export interface SeasonWeekProgress {
  number: number;
  weekStart: string;
  finished: boolean;
  assignedKm: number;
  doneKm: number;
  longestRunKm?: number | null;
  donePercent?: number | null;
  keySession?: SeasonSessionActual | null;
  secondSession?: SeasonSessionActual | null;
  raceRun?: boolean | null;
  /** Finished weeks only; null = nothing to judge this goal on. */
  volumeMet?: boolean | null;
  longMet?: boolean | null;
  keyMet?: boolean | null;
  /** A finished week run well over its plan: a load to look at, not a goal met. */
  abovePlan?: boolean | null;
  /** A ladder plan only: minutes and runs. A week the next one repeats is not judged. */
  plannedMinutes?: number | null;
  doneMinutes?: number | null;
  sessionsPlanned?: number | null;
  sessionsDone?: number | null;
  sessionsMet?: boolean | null;
  repeated?: boolean;
  status?: SeasonWeekStatus | null;
}

export interface SeasonDeviation {
  reasons: string[];
  fromWeek: number;
  toWeek: number;
}

export interface SeasonProgress {
  weeks: SeasonWeekProgress[];
  deviation?: SeasonDeviation | null;
}

/** "My default": the structure a coach's new season plan for this distance starts from. Never numbers. */
export interface SeasonDefault {
  distanceKm: number;
  blocks: SeasonBlock[];
  deloadEvery: number;
  updatedAt?: string;
}

export interface SeasonDefaultsResponse {
  items: SeasonDefault[];
}

export interface SeasonPlanResultResponse {
  plan: SeasonPlan;
  warnings: SeasonPlanWarning[];
}

/** "Apply also to": one athlete's season plan as the pattern for others, each computed from their own numbers. */
export interface SeasonApplyTarget {
  athleteId: string;
  /** What the coach typed for this athlete; empty = read from the athlete. */
  startingWeeklyKm?: number | null;
  peakWeeklyKm?: number | null;
  /** The athlete already has a plan: replaced only when the coach said so. */
  replaceExisting?: boolean;
}

export interface SeasonApplyRequest {
  /** False: a preview, nothing is saved. */
  save: boolean;
  /** Empty on a preview: every other athlete of the club is answered. */
  targets: SeasonApplyTarget[];
}

export type SeasonApplyBlocked = 'no_target_race' | 'no_weeks' | 'has_plan';

export interface SeasonApplyRow {
  athleteId: string;
  blocked?: SeasonApplyBlocked | null;
  existing: 'none' | 'draft' | 'approved';
  /** Same race distance and a peak near the source's: ticked from the start. */
  suggested: boolean;
  sameDistance: boolean;
  raceName?: string | null;
  raceDate?: string | null;
  raceDistanceKm?: number | null;
  weeks?: number | null;
  startingWeeklyKm?: number | null;
  peakWeeklyKm?: number | null;
  topWeekKm?: number | null;
  topLongKm?: number | null;
  vdot?: number | null;
  warnings: SeasonPlanWarning[];
  saved: boolean;
}

export interface SeasonApplyResponse {
  rows: SeasonApplyRow[];
}

/** One segment of a long run the coach set by hand: plain km, repeats with rest between, or surges every few km. */
export type SeasonLongSegment = {
  kind?: 'run' | 'repeats' | 'surges';
  name?: string | null;
  /** Plain: its km. Repeats: km of each one. Surges: unused. */
  km: number;
  /** The block's last normal week: the segment grows to it. */
  kmTo?: number | null;
  /** E, S (upper easy), M, HM, T. */
  pace: string;
  /** The coach's own pace, seconds per km; wins over the anchor. */
  paceSec?: number | null;
  /** This segment takes what the others leave of the week's long km. */
  fill?: boolean;
  reps?: number | null;
  /** Repeats: rest between them. Surges: one every this many km. */
  restKm?: number | null;
  restPace?: string | null;
  restPaceSec?: number | null;
  surgeSec?: number | null;
};
