import type { ExecutionStatus } from './execution-status';
import type { WorkoutComplianceSummaryDto } from './contracts';

export interface ListResponse<TItem> {
  items: TItem[];
}

export type AthleteProfileStatus = 'active' | 'archived' | string;
export type AthleteGroupStatus = 'active' | 'archived' | string;
export type WorkoutTemplateStatus = 'active' | 'archived' | string;
export type PlannedWorkoutStatus = 'draft' | 'active' | 'archived' | string;
export type AssignedWorkoutStatus = 'assigned' | 'completed' | 'cancelled' | string;
export type AssignmentDeliveryStatus = 'not_sent' | 'sending' | 'sent' | 'failed' | 'completed' | string;

export interface AthletePersonalBests {
  fiveKm: number | null;
  tenKm: number | null;
  halfMarathon: number | null;
  marathon: number | null;
}

export interface PersonalRecordEntry {
  timeSeconds: number | null;
  date: string;
  eventLocation: string;
  notes: string;
}

export interface PersonalRecordSet {
  fiveKm: PersonalRecordEntry;
  tenKm: PersonalRecordEntry;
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
  goalName: string;
  goalDate: string;
  goalTargetTime: string;
  personalBests: AthletePersonalBests;
  personalRecords: PersonalRecordSet;
  maxPaceSecondsPerKm: number | null;
  base10kPaceSeconds: number | null;
  maxHr: number | null;
  status: AthleteProfileStatus;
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

export interface WorkoutTemplate extends AuditMetadata {
  templateId: string;
  name: string;
  notes: string;
  steps: WorkoutStep[];
  version: number;
  status: WorkoutTemplateStatus;
}

export interface PlannedWorkout extends AuditMetadata {
  plannedWorkoutId: string;
  sourceTemplateId: string | null;
  name: string;
  notes: string;
  steps: WorkoutStep[];
  status: PlannedWorkoutStatus;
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
  lastDeliveryError?: string;
  /** Backend-computed; read with readExecutionStatus(). */
  executionStatus?: ExecutionStatus | null;
  /** D1: how `garminActivityId` was linked (`fit_workout` | `manual`), null when nothing is linked. */
  activityMatchSource?: 'fit_workout' | 'manual' | string | null;
  activityMatchedAt?: string | null;
  activityMatchedBy?: string | null;
  /** D2: stored compliance summary, null when not linked or not evaluated. */
  compliance?: WorkoutComplianceSummaryDto | null;
}

export interface AssignmentGarminSendResponse {
  assignedWorkoutId: string;
  deliveryStatus: AssignmentDeliveryStatus;
  message: string;
  error: string;
  garminWorkoutId?: string | null;
  garminScheduleId?: string | null;
  garminActivityId?: string | null;
  updatedAt: string;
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

export interface CreateWorkoutAssignmentRequest extends PlanningOwnershipInput {
  scheduledDate: string;
  athleteId?: string | null;
  athleteIds?: string[];
  groupId?: string | null;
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
