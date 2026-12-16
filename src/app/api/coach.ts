import { apiClient, cachedGet } from './client';
import { withStructuralType } from '../components/planning/library-structure-type';
import type { GarminHistoryReminderResponseDto, IntakeAnswersDto } from './contracts';

/** An athlete's intake answers for the coach. `answers` only once submitted. */
export interface CoachIntakeDto {
  status: 'none' | 'draft' | 'submitted';
  submittedAt?: string | null;
  requestedAt?: string | null;
  /** "app", or "sheet" for answers imported from the old Google Form. */
  origin: 'app' | 'sheet' | string;
  answers?: IntakeAnswersDto | null;
  /** What the submit filled on the profile: city, occupation, weekly_km, notes, records, rest_days, goal. */
  applied: string[];
  flags: { kind: 'injury' | 'shoes' | 'sleep' | string; level: 'red' | 'gold' | string }[];
}

export interface CoachIntakeSettingsDto {
  welcomeText: string;
  coachDisplayName: string;
  /** Days from the submit to the first week (finish screen). */
  firstWeekDays: number;
}

export async function fetchAthleteIntake(athleteId: string) {
  const response = await apiClient.get<CoachIntakeDto>(`/api/coach/athletes/${encodeURIComponent(athleteId)}/intake`);
  return response.data;
}

export async function requestAthleteIntakeUpdate(athleteId: string) {
  const response = await apiClient.post<{ requestedAt: string; notified: boolean }>(
    `/api/coach/athletes/${encodeURIComponent(athleteId)}/intake/request-update`,
  );
  return response.data;
}

export async function fetchIntakeSettings() {
  const response = await apiClient.get<CoachIntakeSettingsDto>('/api/coach/intake-settings');
  return response.data;
}

export async function saveIntakeSettings(settings: CoachIntakeSettingsDto) {
  const response = await apiClient.put<CoachIntakeSettingsDto>('/api/coach/intake-settings', settings);
  return response.data;
}
import type {
  SaveSeasonPlanRequest,
  SeasonApplyRequest,
  SeasonApplyResponse,
  SeasonChangeRequest,
  SeasonChangeResponse,
  SeasonPlanContextResponse,
  SeasonPlanResultResponse,
  SeasonBlock,
  SeasonDefaultsResponse,
} from './planning-contracts';
import type { CoachDayReportResponse } from './day-report-contracts';
import type { DurabilityRunResponse, DurabilityTrendResponse } from './durability-contracts';
import type {
  AssignedWorkout,
  AssignmentBatchCancelResponse,
  AssignmentGarminSendResponse,
  GarminSendPendingPreview,
  GarminSendPendingRequest,
  PlanReadyPreview,
  PlanReadyStatus,
  SendPlanReadyRequest,
  GarminSendPendingResponse,
  Athlete,
  AthleteGroup,
  AthletePlannedWorkoutDetailQuery,
  AthletePlannedWorkoutsQuery,
  AthleteProfileImageUploadUrlResponse,
  CancelAssignmentBatchRequest,
  CancelAssignmentRequest,
  CoachAssignmentsQuery,
  CopyAssignmentWeekRequest,
  CopyAssignmentWeekResponse,
  CreateAthleteProfileImageUploadUrlRequest,
  CreatePlanningAthleteRequest,
  CreatePlanningGroupRequest,
  CreateWorkoutAssignmentRequest,
  CreateWorkoutTemplateRequest,
  DuplicatePlannedWorkoutRequest,
  DuplicateWorkoutTemplateRequest,
  FartlekShapesResponse,
  ListResponse,
  PlannedWorkout,
  PlannedWorkoutCreateRequest,
  PlannedWorkoutListOptions,
  PlannedWorkoutUpdateRequest,
  RescheduleAssignmentRequest,
  RescheduleAssignmentBatchRequest,
  RescheduleAssignmentBatchResponse,
  SaveFartlekShapeRequest,
  UpdatePlanningAthleteRequest,
  UpdatePlanningGroupRequest,
  UpdateAssignmentContentRequest,
  UpdateWorkoutTemplateRequest,
  WorkoutTemplateFolder,
  WorkoutTemplateFolderDeleteResponse,
  WorkoutTemplateFolderListResponse,
  WorkoutTemplateFolderUpsertRequest,
  WorkoutTemplate,
  WorkoutTemplateAssignmentResponse,
  WorkoutAssignmentPreviewListResponse,
  CreateCoachRequest,
  CoachMembershipResponse,
  MarkAttentionHandledRequest,
  MarkAttentionHandledResponse,
  SetKeySessionRequest,
  WeekAutofillApplyRequest,
  WeekAutofillApplyResponse,
  WeekAutofillContextQuery,
  WeekAutofillContextResponse,
  WeekAutofillSettingsRequest,
} from './planning-contracts';
import type {
  AthleteTrainingProfileDto,
  LinkPlannedWorkoutActivityRequestDto,
  TrainingLoadResponseDto,
  FitnessResponseDto,
  WeeklyRunningTargetDto,
} from './contracts';
import type {
  AthletePlanVsActualResponse,
  AthleteWeeklySummaryResponse,
  CoachDashboardResponse,
  CoachRosterQuery,
  CoachRosterResponse,
  RosterSettingsResponse,
  SetRosterSettingsRequest,
  UpdateAthleteHrZonesRequest,
} from './planning-contracts';

/** `weekStart` (a Sunday, yyyy-MM-dd) is optional: without it the server uses the current week. */
export async function getAthleteWeeklyRunningTarget(athleteId: string, weekStart?: string) {
  const response = await apiClient.get<WeeklyRunningTargetDto>(`/api/weekly-running-target/coach/athletes/${athleteId}`, {
    params: weekStart ? { weekStart } : undefined,
  });
  return response.data;
}

export async function updateAthleteWeeklyRunningTarget(athleteId: string, targetKm: number, weekStart?: string, keepWeekOverride = false) {
  const response = await apiClient.put<WeeklyRunningTargetDto>(
    `/api/weekly-running-target/coach/athletes/${athleteId}`,
    { targetKm, keepWeekOverride },
    { params: weekStart ? { weekStart } : undefined },
  );
  return response.data;
}

/** A: everything the week-autofill engine needs for the club's athletes (or a group / list). */
export async function getWeekAutofillContext(query: WeekAutofillContextQuery) {
  const response = await apiClient.get<WeekAutofillContextResponse>('/api/coach/week-autofill/context', { params: query });
  return response.data;
}

/** B: bulk save of weekly targets and the athletes' autofill settings (rest days, long-run day, easy target). */
export async function saveWeekAutofillSettings(payload: WeekAutofillSettingsRequest) {
  const response = await apiClient.put<WeekAutofillContextResponse>('/api/coach/week-autofill/settings', payload);
  return response.data;
}

/** C: creates the approved runs in one assignment batch (one push per athlete, nothing sent to Garmin). */
export async function applyWeekAutofill(payload: WeekAutofillApplyRequest) {
  const response = await apiClient.post<WeekAutofillApplyResponse>('/api/coach/week-autofill/apply', payload);
  return response.data;
}

/** The athlete's season plan, or a ready draft when a target race exists. Coach-only. */
export async function getSeasonPlan(athleteId: string) {
  const response = await apiClient.get<SeasonPlanContextResponse>(`/api/coach/athletes/${athleteId}/season-plan`);
  return response.data;
}

/** Rebuilds the calendar for the form as typed; saves nothing. */
export async function previewSeasonPlan(athleteId: string, payload: SaveSeasonPlanRequest) {
  const response = await apiClient.post<SeasonPlanResultResponse>(`/api/coach/athletes/${athleteId}/season-plan/preview`, payload);
  return response.data;
}

export async function saveSeasonPlan(athleteId: string, payload: SaveSeasonPlanRequest) {
  const response = await apiClient.put<SeasonPlanResultResponse>(`/api/coach/athletes/${athleteId}/season-plan`, payload);
  return response.data;
}

export async function approveSeasonPlan(athleteId: string) {
  const response = await apiClient.post<SeasonPlanResultResponse>(`/api/coach/athletes/${athleteId}/season-plan/approve`);
  return response.data;
}

/** An approved plan computed by earlier rules: computes it again by the current ones and saves it. */
export async function recomputeSeasonPlan(athleteId: string) {
  const response = await apiClient.post<SeasonPlanResultResponse>(`/api/coach/athletes/${athleteId}/season-plan/recompute`);
  return response.data;
}

/** "Apply also to": a preview (save false) or drafts (save true) of this athlete's plan for other athletes. */
export async function applySeasonPlan(athleteId: string, payload: SeasonApplyRequest) {
  const response = await apiClient.post<SeasonApplyResponse>(`/api/coach/athletes/${athleteId}/season-plan/apply`, payload);
  return response.data;
}

/** "Apply the change also to": what would change (save false), or the change itself, in the plans made from this one. */
export async function applySeasonPlanChange(athleteId: string, payload: SeasonChangeRequest) {
  const response = await apiClient.post<SeasonChangeResponse>(`/api/coach/athletes/${athleteId}/season-plan/apply-change`, payload);
  return response.data;
}

/** The coach's own default structures, one per race distance. */
export async function getSeasonDefaults() {
  const response = await apiClient.get<SeasonDefaultsResponse>('/api/coach/season-defaults');
  return response.data.items ?? [];
}

export async function saveSeasonDefault(payload: { distanceKm: number; blocks: SeasonBlock[]; deloadEvery: number }) {
  const response = await apiClient.put<SeasonDefaultsResponse>('/api/coach/season-defaults', payload);
  return response.data.items ?? [];
}

export async function deleteSeasonDefault(distanceKm: number) {
  const response = await apiClient.delete<SeasonDefaultsResponse>('/api/coach/season-defaults', { params: { distanceKm } });
  return response.data.items ?? [];
}

export async function deleteSeasonPlan(athleteId: string) {
  await apiClient.delete(`/api/coach/athletes/${athleteId}/season-plan`);
}

export async function getPlanningAthletes(clubId: string) {
  const response = await apiClient.get<ListResponse<Athlete>>('/api/coach/athletes', {
    params: { clubId },
  });

  return response.data;
}

/** Web push to the athlete that opens /connect-garmin?reconnect=1. */
export async function sendGarminHistoryReminder(athleteId: string) {
  const response = await apiClient.post<GarminHistoryReminderResponseDto>(`/api/coach/athletes/${athleteId}/garmin-history-reminder`);

  return response.data;
}


export async function createPlanningAthlete(payload: CreatePlanningAthleteRequest) {
  const { clubId: _clubId, coachEmail: _coachEmail, ...requestBody } = payload;
  const response = await apiClient.post<Athlete>('/api/coach/athletes', requestBody);
  return response.data;
}

export async function updatePlanningAthlete(athleteId: string, payload: UpdatePlanningAthleteRequest) {
  const response = await apiClient.put<Athlete>(`/api/coach/athletes/${athleteId}`, payload);
  return response.data;
}

export async function deletePlanningAthlete(clubId: string, coachEmail: string, athleteId: string) {
  const response = await apiClient.delete<Athlete>(`/api/coach/athletes/${athleteId}`, {
    params: { clubId, coachEmail },
  });

  return response.data;
}

export async function createAthleteProfileImageUploadUrl(payload: CreateAthleteProfileImageUploadUrlRequest) {
  const response = await apiClient.post<AthleteProfileImageUploadUrlResponse>(
    '/api/coach/athlete-profile-images/upload-url',
    payload,
  );

  return response.data;
}

export async function getPlanningGroups(clubId: string) {
  const response = await apiClient.get<ListResponse<AthleteGroup>>('/api/coach/groups', {
    params: { clubId },
  });

  return response.data;
}


export async function createPlanningGroup(payload: CreatePlanningGroupRequest) {
  const response = await apiClient.post<AthleteGroup>('/api/coach/groups', payload);
  return response.data;
}

export async function updatePlanningGroup(groupId: string, payload: UpdatePlanningGroupRequest) {
  const response = await apiClient.put<AthleteGroup>(`/api/coach/groups/${groupId}`, payload);
  return response.data;
}

export async function deletePlanningGroup(clubId: string, coachEmail: string, groupId: string) {
  const response = await apiClient.delete<AthleteGroup>(`/api/coach/groups/${groupId}`, {
    params: { clubId, coachEmail },
  });

  return response.data;
}

export async function getWorkoutTemplates(clubId: string) {
  const response = await cachedGet<ListResponse<WorkoutTemplate>>('/api/coach/workout-templates', {
    params: { clubId },
  });

  return response.data;
}

/**
 * When each Library workout was last scheduled in the club (last year) and for how many athletes that day, plus its uses
 * (athlete-days) and distinct athletes over the last 90 days. Not cached: it moves with every assignment.
 */
export async function getWorkoutTemplatesLastScheduled(clubId: string) {
  const response = await apiClient.get<{ items: Array<{ templateId: string; scheduledDate: string; athleteCount: number; useCount?: number; distinctAthletes?: number }> }>(
    '/api/coach/workout-templates/last-scheduled',
    { params: { clubId } },
  );

  return response.data;
}


// A Library workout is saved under the type its main block says (owner 2026-12-13), whichever screen saves it. When
// the type moves and the workout was going into the old type's folder, it goes into the new type's folder instead; a
// folder the coach picked himself stays.
async function filedTemplate<T extends UpdateWorkoutTemplateRequest>(payload: T): Promise<T> {
  const filed = withStructuralType(payload);
  if (filed.workoutType === payload.workoutType || !payload.folderId || !payload.clubId) return filed;
  try {
    const [{ typeFolderId }, list] = await Promise.all([
      import('../components/coach-board/assign-families'),
      getWorkoutTemplateFolders(payload.clubId),
    ]);
    if (payload.folderId !== typeFolderId(list.items, payload.workoutType ?? '')) return filed;
    return { ...filed, folderId: typeFolderId(list.items, filed.workoutType ?? '') || payload.folderId };
  } catch {
    return filed;
  }
}

export async function createWorkoutTemplate(payload: CreateWorkoutTemplateRequest) {
  const response = await apiClient.post<WorkoutTemplate>('/api/coach/workout-templates', await filedTemplate(payload));
  return response.data;
}

export async function updateWorkoutTemplate(templateId: string, payload: UpdateWorkoutTemplateRequest) {
  const response = await apiClient.put<WorkoutTemplate>(`/api/coach/workout-templates/${templateId}`, await filedTemplate(payload));
  return response.data;
}

export async function duplicateWorkoutTemplate(templateId: string, payload: DuplicateWorkoutTemplateRequest) {
  const response = await apiClient.post<WorkoutTemplate>(`/api/coach/workout-templates/${templateId}/duplicate`, payload);
  return response.data;
}

export async function getWorkoutTemplateFolders(clubId: string) {
  const response = await cachedGet<WorkoutTemplateFolderListResponse>('/api/coach/workout-template-folders', {
    params: { clubId },
  });

  return response.data;
}

export async function createWorkoutTemplateFolder(payload: WorkoutTemplateFolderUpsertRequest) {
  const response = await apiClient.post<WorkoutTemplateFolder>('/api/coach/workout-template-folders', payload);
  return response.data;
}

export async function renameWorkoutTemplateFolder(folderId: string, payload: WorkoutTemplateFolderUpsertRequest) {
  const response = await apiClient.put<WorkoutTemplateFolder>(
    `/api/coach/workout-template-folders/${encodeURIComponent(folderId)}`,
    payload,
  );
  return response.data;
}

/** Templates in the folder move to "unfiled"; the response says how many. */
export async function deleteWorkoutTemplateFolder(clubId: string, coachEmail: string, folderId: string) {
  const response = await apiClient.delete<WorkoutTemplateFolderDeleteResponse>(
    `/api/coach/workout-template-folders/${encodeURIComponent(folderId)}`,
    { params: { clubId, coachEmail } },
  );
  return response.data;
}

export async function deleteWorkoutTemplate(clubId: string, coachEmail: string, templateId: string) {
  const response = await apiClient.delete<WorkoutTemplate>(`/api/coach/workout-templates/${templateId}`, {
    params: { clubId, coachEmail },
  });

  return response.data;
}

// Library scheduling: the server makes (and reuses) a hidden snapshot, so the UI never handles a
// planned-workout copy. Same body and response as the planned-workout endpoints below.
export async function assignWorkoutTemplate(templateId: string, payload: CreateWorkoutAssignmentRequest) {
  const response = await apiClient.post<WorkoutTemplateAssignmentResponse>(
    `/api/coach/workout-templates/${templateId}/assignments`,
    payload,
  );

  return response.data;
}


/** Hidden Library-schedule snapshots are left out unless `includeHidden` is set. */
export async function getPlannedWorkouts(clubId: string, options: PlannedWorkoutListOptions = {}) {
  const response = await apiClient.get<ListResponse<PlannedWorkout>>('/api/coach/planned-workouts', {
    params: options.includeHidden ? { clubId, includeHidden: true } : { clubId },
  });

  return response.data;
}

export async function getPlannedWorkout(clubId: string, plannedWorkoutId: string) {
  const response = await apiClient.get<PlannedWorkout>(`/api/coach/planned-workouts/${plannedWorkoutId}`, {
    params: { clubId },
  });

  return response.data;
}

export async function createPlannedWorkout(payload: PlannedWorkoutCreateRequest) {
  const response = await apiClient.post<PlannedWorkout>('/api/coach/planned-workouts', payload);
  return response.data;
}

export async function updatePlannedWorkout(plannedWorkoutId: string, payload: PlannedWorkoutUpdateRequest) {
  const response = await apiClient.put<PlannedWorkout>(`/api/coach/planned-workouts/${plannedWorkoutId}`, payload);
  return response.data;
}

export async function duplicatePlannedWorkout(plannedWorkoutId: string, payload: DuplicatePlannedWorkoutRequest) {
  const response = await apiClient.post<PlannedWorkout>(`/api/coach/planned-workouts/${plannedWorkoutId}/duplicate`, payload);
  return response.data;
}

export async function deletePlannedWorkout(clubId: string, coachEmail: string, plannedWorkoutId: string) {
  const response = await apiClient.delete<PlannedWorkout>(`/api/coach/planned-workouts/${plannedWorkoutId}`, {
    params: { clubId, coachEmail },
  });

  return response.data;
}

export async function assignPlannedWorkout(plannedWorkoutId: string, payload: CreateWorkoutAssignmentRequest) {
  const response = await apiClient.post<ListResponse<AssignedWorkout>>(
    `/api/coach/planned-workouts/${plannedWorkoutId}/assignments`,
    payload,
  );

  return response.data;
}

export async function previewPlannedWorkoutAssignments(plannedWorkoutId: string, payload: CreateWorkoutAssignmentRequest) {
  const response = await apiClient.post<WorkoutAssignmentPreviewListResponse>(
    `/api/coach/planned-workouts/${plannedWorkoutId}/assignment-preview`,
    payload,
  );
  return response.data;
}

export async function listCoachAssignments(query: CoachAssignmentsQuery) {
  const response = await apiClient.get<ListResponse<AssignedWorkout>>('/api/coach/assignments', {
    params: query,
  });

  return response.data;
}

export async function rescheduleAssignment(assignedWorkoutId: string, payload: RescheduleAssignmentRequest) {
  const response = await apiClient.put<AssignedWorkout>(`/api/coach/assignments/${assignedWorkoutId}/schedule`, payload);
  return response.data;
}

export async function cancelAssignment(assignedWorkoutId: string, payload: CancelAssignmentRequest) {
  const response = await apiClient.post<AssignedWorkout>(`/api/coach/assignments/${assignedWorkoutId}/cancel`, payload);
  return response.data;
}

/** Takes a sent workout off the athlete's Garmin and keeps it on the same day, waiting to be sent. */
export async function returnAssignmentToDraft(assignedWorkoutId: string, payload: CancelAssignmentRequest) {
  const response = await apiClient.post<AssignedWorkout>(`/api/coach/assignments/${assignedWorkoutId}/return-to-draft`, payload);
  return response.data;
}

export async function cancelAssignmentBatch(payload: CancelAssignmentBatchRequest) {
  const response = await apiClient.post<AssignmentBatchCancelResponse>('/api/coach/assignments/batches/cancel', payload);
  return response.data;
}

export async function rescheduleAssignmentBatch(assignmentBatchId: string, payload: RescheduleAssignmentBatchRequest) {
  const response = await apiClient.put<RescheduleAssignmentBatchResponse>(`/api/coach/assignments/batches/${assignmentBatchId}/schedule`, payload);
  return response.data;
}

/** Copies one Sunday-start week onto another (one new batch; 400 with a message for invalid weeks or > 500 copies). */
export async function copyAssignmentWeek(payload: CopyAssignmentWeekRequest) {
  const response = await apiClient.post<CopyAssignmentWeekResponse>('/api/coach/assignments/copy-week', payload);
  return response.data;
}

export async function sendAssignmentToGarmin(assignedWorkoutId: string) {
  const response = await apiClient.post<AssignmentGarminSendResponse>(`/api/coach/assignments/${assignedWorkoutId}/garmin-send`);
  return response.data;
}

/** Assign flow: whether (and when) "the plan is ready" was sent for the week. */
export async function getPlanReadyStatus(weekStart: string) {
  const response = await apiClient.get<PlanReadyStatus>('/api/coach/plan-ready', { params: { weekStart } });
  return response.data;
}

/** Assign flow: push and/or Home card "the plan for the week is ready"; a second send replaces the first. */
export async function getPlanReadyPreview(weekStart: string, note = '') {
  const response = await apiClient.get<PlanReadyPreview>('/api/coach/plan-ready/preview', { params: { weekStart, note: note || undefined } });
  return response.data;
}

export async function sendPlanReady(payload: SendPlanReadyRequest) {
  const response = await apiClient.post<PlanReadyStatus>('/api/coach/plan-ready', payload);
  return response.data;
}

/** Bulk Garmin delivery: what "send all pending" would do, without sending anything. */
export async function previewGarminSendPending(payload: GarminSendPendingRequest = {}) {
  const response = await apiClient.post<GarminSendPendingPreview>('/api/coach/assignments/garmin-send-pending/preview', payload);
  return response.data;
}

/** Bulk Garmin delivery: sends every pending workout to the athlete it is assigned to (capped per call; see `remaining`). */
export async function sendGarminPending(payload: GarminSendPendingRequest = {}) {
  const response = await apiClient.post<GarminSendPendingResponse>('/api/coach/assignments/garmin-send-pending', payload);
  return response.data;
}

/** B5: mark or unmark a scheduled workout as a key session; returns the updated assignment. */
export async function setKeySession(assignedWorkoutId: string, payload: SetKeySessionRequest) {
  const response = await apiClient.put<AssignedWorkout>(
    `/api/coach/assignments/${encodeURIComponent(assignedWorkoutId)}/key-session`,
    payload,
  );
  return response.data;
}

/**
 * Edits ONE athlete's scheduled workout (content only). The library workout is never changed. If it was
 * already on the athlete's watch the server replaces it there; a Garmin failure keeps the edit and comes
 * back as `deliveryStatus: 'failed'` on the returned assignment.
 */
export async function updateAssignmentContent(assignedWorkoutId: string, payload: UpdateAssignmentContentRequest) {
  const response = await apiClient.put<AssignedWorkout>(
    `/api/coach/assignments/${encodeURIComponent(assignedWorkoutId)}/content`,
    payload,
  );
  return response.data;
}

/** B5: mark one needs-attention reason handled (`handled: false` reopens it). */
export async function markAttentionHandled(payload: MarkAttentionHandledRequest) {
  const response = await apiClient.post<MarkAttentionHandledResponse>('/api/coach/attention/handled', payload);
  return response.data;
}

export async function createCoach(payload: CreateCoachRequest) {
  const response = await apiClient.post<CoachMembershipResponse>('/api/coach/coaches', payload);
  return response.data;
}

export async function listAthletePlannedWorkouts(query: AthletePlannedWorkoutsQuery) {
  const response = await apiClient.get<ListResponse<AssignedWorkout>>('/api/athlete/planned-workouts', {
    params: query,
  });

  return response.data;
}

export async function getAthletePlannedWorkoutDetail(
  assignedWorkoutId: string,
  query: AthletePlannedWorkoutDetailQuery,
) {
  const response = await apiClient.get<AssignedWorkout>(`/api/athlete/planned-workouts/${assignedWorkoutId}`, {
    params: query,
  });

  return response.data;
}

// ---------------------------------------------------------------------------------------------
// Glass redesign, coach side (backend docs/api-contract.md D1/D3/D5). These routes are scoped to
// the coach's active club by the session, so no clubId is sent. Callers treat 404 / 501 as
// "not available yet" (isEndpointUnavailable in utils/coachGlass.ts).

export async function getCoachDashboard(weekStart?: string) {
  const response = await apiClient.get<CoachDashboardResponse>('/api/coach/dashboard', {
    params: weekStart ? { weekStart } : undefined,
  });
  return response.data;
}

export async function getCoachRoster(query: CoachRosterQuery = {}) {
  const params: CoachRosterQuery = {};
  if (query.weekStart) params.weekStart = query.weekStart;
  if (query.groupId) params.groupId = query.groupId;
  const response = await cachedGet<CoachRosterResponse>('/api/coach/roster', { params });
  return response.data;
}

/** Athletes screen: coach status (injured / limited / sick / vacation until a date) and the weekly target unit. */
export async function setRosterSettings(athleteId: string, payload: SetRosterSettingsRequest) {
  const response = await apiClient.put<RosterSettingsResponse>(
    `/api/coach/athletes/${encodeURIComponent(athleteId)}/roster-settings`,
    payload,
  );
  return response.data;
}

/** The athlete page's planned-vs-done bars: `weeks` weeks ending with this one. */
export async function getCoachAthletePlanVsActual(athleteId: string, weeks = 13) {
  const response = await cachedGet<AthletePlanVsActualResponse>(
    `/api/coach/athletes/${encodeURIComponent(athleteId)}/plan-vs-actual`,
    { params: { weeks } },
  );
  return response.data;
}

export async function getCoachAthleteWeeklySummary(athleteId: string, weekStart?: string) {
  const response = await cachedGet<AthleteWeeklySummaryResponse>(
    `/api/coach/athletes/${encodeURIComponent(athleteId)}/weekly-summary`,
    { params: weekStart ? { weekStart } : undefined },
  );
  return response.data;
}

export async function getCoachAthleteTrainingProfile(athleteId: string) {
  const response = await apiClient.get<AthleteTrainingProfileDto>(
    `/api/coach/athletes/${encodeURIComponent(athleteId)}/training-profile`,
  );
  return response.data;
}

export async function updateCoachAthleteHrZones(athleteId: string, payload: UpdateAthleteHrZonesRequest) {
  const response = await apiClient.put<AthleteTrainingProfileDto>(
    `/api/coach/athletes/${encodeURIComponent(athleteId)}/hr-zones`,
    payload,
  );
  return response.data;
}

export async function resetCoachAthleteHrZones(athleteId: string) {
  const response = await apiClient.delete<AthleteTrainingProfileDto>(
    `/api/coach/athletes/${encodeURIComponent(athleteId)}/hr-zones`,
  );
  return response.data;
}

export async function getCoachAthleteTrainingLoad(athleteId: string, weeks = 8) {
  const response = await apiClient.get<TrainingLoadResponseDto>(
    `/api/coach/athletes/${encodeURIComponent(athleteId)}/training-load`,
    { params: { weeks } },
  );
  return response.data;
}

export async function linkAssignmentActivity(assignedWorkoutId: string, activityId: string) {
  const payload: LinkPlannedWorkoutActivityRequestDto = { activityId };
  const response = await apiClient.put<AssignedWorkout>(
    `/api/coach/assignments/${encodeURIComponent(assignedWorkoutId)}/activity`,
    payload,
  );
  return response.data;
}

export async function unlinkAssignmentActivity(assignedWorkoutId: string) {
  const response = await apiClient.delete<AssignedWorkout>(
    `/api/coach/assignments/${encodeURIComponent(assignedWorkoutId)}/activity`,
  );
  return response.data;
}

// B16: daily fitness, fatigue and form of an athlete of the coach's club; `days` 7–120 (90 on the server).
export async function getCoachAthleteFitness(athleteId: string, days?: number) {
  const response = await cachedGet<FitnessResponseDto>(
    `/api/coach/athletes/${encodeURIComponent(athleteId)}/fitness`,
    days ? { params: { days } } : undefined,
  );
  return response.data;
}

// Coach only: durability of one run of 90+ moving minutes (heart rate against pace over the run).
export async function getCoachRunDurability(athleteEmail: string, activityId: string) {
  const response = await cachedGet<DurabilityRunResponse>(
    `/api/coach/durability/runs/${encodeURIComponent(activityId)}`,
    { params: { athleteEmail } },
  );
  return response.data;
}

// Coach only: every run of 90+ moving minutes in the last `days` days (120 on the server).
export async function getCoachDurabilityTrend(athleteEmail: string, days?: number) {
  const response = await cachedGet<DurabilityTrendResponse>('/api/coach/durability', {
    params: days ? { athleteEmail, days } : { athleteEmail },
  });
  return response.data;
}


// Coach "Training Day": every athlete's plan and run for one local day (yyyy-MM-dd; omitted = today).
export async function getCoachDayReport(date?: string) {
  const response = await apiClient.get<CoachDayReportResponse>('/api/coach/day-report', {
    params: date ? { date } : undefined,
  });
  return response.data;
}

export type CoachWorkoutSeenKind = 'assignment' | 'activity';

// Marks a finished workout as opened by the coach (idempotent). Clears the dot on the training day.
/** POST /api/coach/workout-reviewed: the coach marks (or un-marks) a completed run as reviewed; the athlete is notified. */
export async function setCoachWorkoutReviewed(input: { athleteEmail: string; kind: CoachWorkoutSeenKind; id: string; reviewed: boolean }) {
  const response = await apiClient.post<{ coachReviewed: boolean; coachReviewedAtUtc?: string | null }>('/api/coach/workout-reviewed', input);
  return response.data;
}

export async function markCoachWorkoutSeen(input: { athleteEmail: string; kind: CoachWorkoutSeenKind; id: string }) {
  await apiClient.post('/api/coach/workout-seen', { athleteEmail: input.athleteEmail, kind: input.kind, id: input.id });
}

/** Saved-accounts switcher for one athlete; only the global owner may change it (canManage). */
export type AccountSwitchDto = { athleteId: string; enabled: boolean; canManage: boolean; hasAccount: boolean };

export async function fetchAccountSwitch(athleteId: string) {
  const response = await apiClient.get<AccountSwitchDto>(`/api/coach/athletes/${encodeURIComponent(athleteId)}/account-switch`);
  return response.data;
}

export async function saveAccountSwitch(athleteId: string, enabled: boolean) {
  const response = await apiClient.put<AccountSwitchDto>(`/api/coach/athletes/${encodeURIComponent(athleteId)}/account-switch`, { enabled });
  return response.data;
}

// ── Club fartlek shapes ("שלי" in the fartlek family) ──

export async function getFartlekShapes(): Promise<FartlekShapesResponse> {
  const response = await apiClient.get<FartlekShapesResponse>('/api/club/fartlek-shapes');
  return response.data;
}

export async function createFartlekShape(payload: SaveFartlekShapeRequest): Promise<FartlekShapesResponse> {
  const response = await apiClient.post<FartlekShapesResponse>('/api/club/fartlek-shapes', payload);
  return response.data;
}

export async function updateFartlekShape(shapeId: string, payload: SaveFartlekShapeRequest): Promise<FartlekShapesResponse> {
  const response = await apiClient.put<FartlekShapesResponse>(`/api/club/fartlek-shapes/${encodeURIComponent(shapeId)}`, payload);
  return response.data;
}

export async function setFartlekShapeHidden(shapeId: string, hidden: boolean): Promise<FartlekShapesResponse> {
  const response = await apiClient.put<FartlekShapesResponse>(`/api/club/fartlek-shapes/${encodeURIComponent(shapeId)}/hidden`, { hidden });
  return response.data;
}

/** The coach's birthday card: today's birthdays and the next 7 days. */
export async function getCoachBirthdays() {
  const response = await apiClient.get<import('./contracts').CoachBirthdaysDto>('/api/coach/birthdays');
  return response.data;
}

/** Saves the coach's greeting; from 08:00 it reaches the athlete at once as a push. */
export async function saveBirthdayGreeting(athleteEmail: string, text: string) {
  const response = await apiClient.put<import('./contracts').CoachBirthdaysDto>('/api/coach/birthdays/greeting', { athleteEmail, text });
  return response.data;
}
