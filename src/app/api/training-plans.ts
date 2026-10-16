import { apiClient } from './client';
import type {
  ApplyTrainingPlanRequest,
  CreateTrainingPlanFromCalendarRequest,
  ListResponse,
  PlanningOwnershipInput,
  SaveTrainingPlanRequest,
  TrainingPlan,
  TrainingPlanApplyResponse,
} from './planning-contracts';

// ---- Training plans ----

export async function getTrainingPlans(clubId: string) {
  const response = await apiClient.get<ListResponse<TrainingPlan>>('/api/coach/training-plans', { params: { clubId } });
  return response.data;
}

export async function createTrainingPlan(payload: SaveTrainingPlanRequest) {
  const response = await apiClient.post<TrainingPlan>('/api/coach/training-plans', payload);
  return response.data;
}

/** 409 when `expectedVersion` is no longer the stored version. */
export async function updateTrainingPlan(planId: string, payload: SaveTrainingPlanRequest) {
  const response = await apiClient.put<TrainingPlan>(`/api/coach/training-plans/${planId}`, payload);
  return response.data;
}

export async function duplicateTrainingPlan(planId: string, payload: PlanningOwnershipInput & { name?: string }) {
  const response = await apiClient.post<TrainingPlan>(`/api/coach/training-plans/${planId}/duplicate`, payload);
  return response.data;
}

export async function deleteTrainingPlan(clubId: string, coachEmail: string, planId: string) {
  const response = await apiClient.delete<{ planId: string }>(`/api/coach/training-plans/${planId}`, {
    params: { clubId, coachEmail },
  });
  return response.data;
}

/** Builds a plan from one athlete's scheduled workouts in a date range. */
export async function createTrainingPlanFromCalendar(payload: CreateTrainingPlanFromCalendarRequest) {
  const response = await apiClient.post<TrainingPlan>('/api/coach/training-plans/from-calendar', payload);
  return response.data;
}

/** dryRun: true returns the preview (counts, conflicts, problems) and stores nothing. A real run returns the batch id that Undo cancels. */
export async function applyTrainingPlan(planId: string, payload: ApplyTrainingPlanRequest) {
  const response = await apiClient.post<TrainingPlanApplyResponse>(`/api/coach/training-plans/${planId}/apply`, payload);
  return response.data;
}
