import { applyProfileGender } from '../utils/viewerGender';
import { apiClient, buildApiUrl, cachedGet } from './client';
import type {
  CompleteOnboardingRequestDto,
  CompleteOnboardingResponseDto,
  AthleteIntakeResponseDto,
  SaveIntakeRequestDto,
  DashboardRange,
  AuthMeDto,
  AuthLoginDto,
  ChangePasswordRequestDto,
  ClubMembersDto,
  RunMainPartsResponseDto,
  AddOwnerClubCoachRequestDto,
  AddOwnerClubCoachResponseDto,
  MemberPasswordResetResponseDto,
  CreateOwnerClubRequestDto,
  CreateOwnerClubResponseDto,
  CreateProfileImageUploadUrlRequestDto,
  ClubBrandingDto,
  ClubLogoUploadUrlResponseDto,
  MyProfileDto,
  ProfileImageUploadUrlResponseDto,
  GarminAuthorizationStartResponseDto,
  GarminConnectionStatusDto,
  HomeDashboardDto,
  OwnerClubDetailDto,
  OwnerClubListItemDto,
  SessionBootstrapDto,
  UpdateMyProfileRequestDto,
  AthleteWorkoutListResponseDto,
  WorkoutComparisonResponseDto,
  WorkoutDetailsDto,
  ManualSplitsDto,
  SaveManualSplitsRequestDto,
  WorkoutStreamDto,
  SimilarWorkoutsResponseDto,
  WorkoutSearchParams,
  WorkoutSearchResponseDto,
  WeeklyRunningTargetDto,
  AthleteWorkoutsQuery,
  AthleteTrainingProfileDto,
  LinkPlannedWorkoutActivityRequestDto,
  FitnessResponseDto,
  AthleteFeedbackDto,
  SaveAthleteFeedbackRequestDto,
} from './contracts';
import type { AssignedWorkout, MoveToTodayResponse } from './planning-contracts';

export async function fetchHomeDashboard(athleteEmail: string, range: DashboardRange) {
  const response = await cachedGet<HomeDashboardDto>('/api/dashboard/home', {
    params: { athleteEmail, range },
  });

  return response.data;
}

export async function fetchMyWeeklyRunningTarget() {
  const response = await cachedGet<WeeklyRunningTargetDto>('/api/weekly-running-target');
  return response.data;
}

export async function fetchWorkouts(params: WorkoutSearchParams) {
  const response = await cachedGet<WorkoutSearchResponseDto>('/api/workouts', {
    params,
  });

  return response.data;
}

export async function fetchAthleteWorkouts(query?: AthleteWorkoutsQuery) {
  const entries = Object.entries({ executionStatus: query?.executionStatus, dateFrom: query?.dateFrom, dateTo: query?.dateTo })
    .filter(([, value]) => Boolean(value));
  const params = entries.length > 0 ? Object.fromEntries(entries) : undefined;
  const response = await cachedGet<AthleteWorkoutListResponseDto>('/api/athlete/workouts', params ? { params } : undefined);
  return response.data;
}

// B11: GPS/HR/pace/elevation samples, km splits and time in zones for one run.
export async function fetchWorkoutStreams(athleteEmail: string, activityId: string) {
  const response = await cachedGet<WorkoutStreamDto>(`/api/workouts/${encodeURIComponent(activityId)}/streams`, {
    params: { athleteEmail },
  });
  return response.data;
}

// Run comparison: the athlete's past runs of the same workout and similar runs.
export async function fetchSimilarWorkouts(athleteEmail: string, activityId: string) {
  const response = await cachedGet<SimilarWorkoutsResponseDto>(`/api/workouts/${encodeURIComponent(activityId)}/similar`, {
    params: { athleteEmail },
  });
  return response.data;
}


/** `watchSplits` returns the watch's own laps on a run where the athlete typed treadmill paces. */
export async function fetchWorkoutDetails(athleteEmail: string, activityId: string, options?: { watchSplits?: boolean }) {
  const response = await cachedGet<WorkoutDetailsDto>(`/api/workouts/${activityId}`, {
    params: { athleteEmail, splits: options?.watchSplits ? 'watch' : undefined },
  });

  return response.data;
}

// The signed-in athlete's treadmill paces on their own treadmill run: per lap distances, replacing any saved before.
export async function saveMyManualSplits(activityId: string, payload: SaveManualSplitsRequestDto) {
  const response = await apiClient.put<ManualSplitsDto>(
    `/api/workouts/${encodeURIComponent(activityId)}/manual-splits`,
    payload,
  );
  return response.data;
}

/** Back to the watch's numbers. */
export async function clearMyManualSplits(activityId: string) {
  await apiClient.delete(`/api/workouts/${encodeURIComponent(activityId)}/manual-splits`);
}

// B14-lite: the signed-in athlete saves how their own run felt. The athlete comes from the session.
export async function saveMyWorkoutFeedback(activityId: string, payload: SaveAthleteFeedbackRequestDto) {
  const response = await apiClient.put<AthleteFeedbackDto>(
    `/api/workouts/${encodeURIComponent(activityId)}/feedback`,
    payload,
  );
  return response.data;
}

export async function compareWorkouts(athleteEmail: string, activityIds: string[]) {
  const response = await apiClient.post<WorkoutComparisonResponseDto>('/api/comparisons/workouts', {
    athleteEmail,
    activityIds,
  });

  return response.data;
}

/** The main part (work reps, no rests) of each listed run, for the coach's progress table. */
export async function fetchRunMainParts(athleteEmail: string, activityIds: string[]) {
  const response = await apiClient.post<RunMainPartsResponseDto>('/api/comparisons/main-parts', {
    athleteEmail,
    activityIds,
  });
  return response.data;
}


export async function fetchGarminConnectionStatus(athleteEmail: string) {
  const response = await apiClient.get<GarminConnectionStatusDto>('/api/garmin/connection-status', {
    params: { athleteEmail },
  });

  return response.data;
}

export async function loginAuth(email: string, password: string) {
  const response = await apiClient.post<AuthLoginDto>('/api/auth/login', {
    email,
    password,
  });

  return response.data;
}

export async function fetchSessionBootstrap() {
  const response = await apiClient.get<SessionBootstrapDto>('/api/session/bootstrap');
  return response.data;
}

export async function logoutSession() {
  await apiClient.post('/api/session/logout');
}

// boot: the app's opening call, which also carries the profile and the Garmin status (one round trip instead of three).
export async function fetchAuthMe(options?: { boot?: boolean }) {
  const response = await apiClient.get<AuthMeDto>('/api/auth/me', options?.boot ? { params: { include: 'boot' } } : undefined);
  return response.data;
}

export async function changePassword(payload: ChangePasswordRequestDto) {
  const response = await apiClient.post<{ success: boolean; message: string }>('/api/auth/change-password', payload);
  return response.data;
}

export async function fetchMyProfile() {
  const response = await apiClient.get<MyProfileDto>('/api/profile/me');
  applyProfileGender(response.data);
  return response.data;
}

// Partial update: fields omitted from the payload keep their stored value on the server.
export async function updateMyProfile(payload: Partial<UpdateMyProfileRequestDto>) {
  const response = await apiClient.put<MyProfileDto>('/api/profile/me', payload);
  applyProfileGender(response.data);
  return response.data;
}



export async function createMyProfileImageUploadUrl(payload: CreateProfileImageUploadUrlRequestDto) {
  const response = await apiClient.post<ProfileImageUploadUrlResponseDto>('/api/profile/image/upload-url', payload);
  return response.data;
}

export async function removeMyProfileImage() {
  const response = await apiClient.delete<MyProfileDto>('/api/profile/image');
  return response.data;
}

/** Not cached: the logo URL is presigned and expires after about 10 minutes. */
export async function fetchClubBranding() {
  const response = await apiClient.get<ClubBrandingDto>('/api/club/branding');
  return response.data;
}

export async function createClubLogoUploadUrl(payload: CreateProfileImageUploadUrlRequestDto) {
  const response = await apiClient.post<ClubLogoUploadUrlResponseDto>('/api/club/branding/logo/upload-url', payload);
  return response.data;
}

export async function saveClubLogo(objectKey: string) {
  const response = await apiClient.put<ClubBrandingDto>('/api/club/branding/logo', { objectKey });
  return response.data;
}

/** Owner / admin only. Empty restores the default app name. */
export async function saveClubAppName(appName: string) {
  const response = await apiClient.put<ClubBrandingDto>('/api/club/branding/app-name', { appName });
  return response.data;
}

export async function deleteClubLogo() {
  const response = await apiClient.delete<ClubBrandingDto>('/api/club/branding/logo');
  return response.data;
}

export async function fetchClubMembers() {
  const response = await apiClient.get<ClubMembersDto>('/api/club/members');
  return response.data;
}

export async function resetClubMemberPassword(userId: string) {
  const response = await apiClient.post<MemberPasswordResetResponseDto>(`/api/club/members/${encodeURIComponent(userId)}/reset-password`);
  return response.data;
}

export async function createOwnerClub(payload: CreateOwnerClubRequestDto) {
  const response = await apiClient.post<CreateOwnerClubResponseDto>('/api/owner/clubs', payload);
  return response.data;
}

export async function fetchOwnerClubs() {
  const response = await apiClient.get<OwnerClubListItemDto[]>('/api/owner/clubs');
  return response.data;
}

export async function fetchOwnerClubDetails(clubId: string) {
  const response = await apiClient.get<OwnerClubDetailDto>(`/api/owner/clubs/${clubId}`);
  return response.data;
}

export async function addOwnerClubCoach(clubId: string, payload: AddOwnerClubCoachRequestDto) {
  const response = await apiClient.post<AddOwnerClubCoachResponseDto>(`/api/owner/clubs/${clubId}/coaches`, payload);
  return response.data;
}

export async function resetOwnerClubCoachPassword(clubId: string, userId: string) {
  const response = await apiClient.post<MemberPasswordResetResponseDto>(
    `/api/owner/clubs/${encodeURIComponent(clubId)}/coaches/${encodeURIComponent(userId)}/reset-password`,
  );
  return response.data;
}

export async function disconnectGarmin(athleteEmail: string) {
  await apiClient.post('/api/garmin/disconnect', {
    athleteEmail,
  });
}


/** The last onboarding step: the latest result, or how the coach should set the paces without one. */
export async function completeOnboarding(request: CompleteOnboardingRequestDto) {
  const response = await apiClient.post<CompleteOnboardingResponseDto>('/api/me/onboarding/complete', request);
  return response.data;
}

/** The athlete's intake questionnaire: the draft (prefilled from the profile on the first open) and the coach's lines. */
export async function fetchMyIntake() {
  const response = await apiClient.get<AthleteIntakeResponseDto>('/api/me/intake');
  return response.data;
}

/** Saves the answers so far; `step` is the screen the athlete stopped on. */
export async function saveMyIntake(request: SaveIntakeRequestDto) {
  const response = await apiClient.put<AthleteIntakeResponseDto>('/api/me/intake', request);
  return response.data;
}

export async function submitMyIntake(request: SaveIntakeRequestDto) {
  const response = await apiClient.post<AthleteIntakeResponseDto>('/api/me/intake/submit', request);
  return response.data;
}

export async function requestGarminAuthorizationUrl(athleteEmail: string, requestHistoricalExport = true) {
  const response = await apiClient.get<GarminAuthorizationStartResponseDto>('/api/garmin/connect/start', {
    params: {
      athleteEmail,
      requestHistoricalExport,
    },
  });

  return response.data.authorizationUrl;
}

// D1 manual link: the athlete links one of their own runs to their planned workout.
export async function linkMyPlannedWorkoutActivity(assignedWorkoutId: string, activityId: string) {
  const body: LinkPlannedWorkoutActivityRequestDto = { activityId };
  const response = await apiClient.put<AssignedWorkout>(
    `/api/athlete/planned-workouts/${encodeURIComponent(assignedWorkoutId)}/activity`,
    body,
  );
  return response.data;
}

/** The athlete moves one of this week's unfinished workouts to today (the server resends it to the watch). Asked again on a workout already on today whose send failed, it only sends again. */
export async function moveMyPlannedWorkoutToToday(assignedWorkoutId: string) {
  const response = await apiClient.post<MoveToTodayResponse>(
    `/api/athlete/planned-workouts/${encodeURIComponent(assignedWorkoutId)}/move-to-today`,
  );
  return response.data;
}

export async function unlinkMyPlannedWorkoutActivity(assignedWorkoutId: string) {
  const response = await apiClient.delete<AssignedWorkout>(
    `/api/athlete/planned-workouts/${encodeURIComponent(assignedWorkoutId)}/activity`,
  );
  return response.data;
}


// D5: HR zones, VDOT and pace table for the signed-in athlete.
export async function fetchMyTrainingProfile() {
  const response = await cachedGet<AthleteTrainingProfileDto>('/api/athlete/training-profile');
  return response.data;
}

// B16: daily fitness, fatigue and form of the signed-in athlete; `days` 7–120 (90 on the server).
export async function fetchMyFitness(days?: number) {
  const response = await cachedGet<FitnessResponseDto>('/api/athlete/fitness', days ? { params: { days } } : undefined);
  return response.data;
}

/** Assign flow: the coach's "the plan for the week is ready" Home card (null when none was sent to this athlete). */
export async function getAthletePlanReadyCard(weekStart: string) {
  const response = await apiClient.get<import('./planning-contracts').AthletePlanReadyResponse>('/api/athlete/plan-ready', { params: { weekStart } });
  return response.data.card;
}

/** The athlete's birthday banner on Home. */
export async function getAthleteBirthday() {
  const response = await apiClient.get<import('./contracts').AthleteBirthdayDto>('/api/athlete/birthday');
  return response.data;
}

/** "Thank you!" on the banner: one push to the coach, once. */
export async function thankBirthday() {
  const response = await apiClient.post<import('./contracts').AthleteBirthdayDto>('/api/athlete/birthday/thanks');
  return response.data;
}
