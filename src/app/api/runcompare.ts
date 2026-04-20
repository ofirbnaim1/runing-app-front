import { apiClient } from './client';
import type {
  DashboardRange,
  HomeDashboardDto,
  WorkoutDetailsDto,
  WorkoutSearchParams,
  WorkoutSearchResponseDto,
} from './contracts';

export async function fetchHomeDashboard(athleteEmail: string, range: DashboardRange) {
  const response = await apiClient.get<HomeDashboardDto>('/api/dashboard/home', {
    params: { athleteEmail, range },
  });

  return response.data;
}

export async function fetchWorkouts(params: WorkoutSearchParams) {
  const response = await apiClient.get<WorkoutSearchResponseDto>('/api/workouts', {
    params,
  });

  return response.data;
}

export async function fetchWorkoutDetails(athleteEmail: string, activityId: string) {
  const response = await apiClient.get<WorkoutDetailsDto>(`/api/workouts/${activityId}`, {
    params: { athleteEmail },
  });

  return response.data;
}
