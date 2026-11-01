import { apiClient } from './client';
import type { VdotPaceRowDto } from './contracts';

// Goals timeline (backend GET /api/athlete/goals and /api/coach/athletes/{id}/goals). A goal is a race
// on the calendar (type "race") with a date, distance, target time and an A/B/C priority; the legacy
// single profile goal appears as source "profile_goal". Goal A is the next upcoming A goal that has a
// distance and a target time: its pace table is informational and never changes the real paces.

export type GoalPriority = 'A' | 'B' | 'C';

export interface GoalItemDto {
  goalId: string;
  source: 'calendar_race' | 'profile_goal' | string;
  name: string;
  date: string;
  distanceKm: number | null;
  targetTime: string | null;
  targetTimeSeconds: number | null;
  priority: GoalPriority;
  status: string;
  /** Negative = past. */
  daysUntil: number;
  /** yyyy-MM-dd, the day the goal was set: where the Home horizon line starts. */
  startDate?: string;
  isPast: boolean;
  canEdit: boolean;
}

export interface GoalAPacesDto {
  goalId: string;
  targetVdot: number | null;
  paceTable: VdotPaceRowDto[];
}

export interface GoalsResponseDto {
  items: GoalItemDto[];
  goalA: GoalAPacesDto | null;
}

export async function fetchMyGoals() {
  const response = await apiClient.get<GoalsResponseDto>('/api/athlete/goals');
  return response.data;
}

export async function fetchCoachAthleteGoals(athleteId: string) {
  const response = await apiClient.get<GoalsResponseDto>(`/api/coach/athletes/${encodeURIComponent(athleteId)}/goals`);
  return response.data;
}
