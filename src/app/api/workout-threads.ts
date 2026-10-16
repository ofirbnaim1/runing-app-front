import { apiClient } from './client';
import type {
  WorkoutCommentDto,
  WorkoutThreadDto,
  WorkoutThreadKind,
  WorkoutThreadUnreadDto,
} from './contracts';

// Coach <-> athlete conversation on a workout. `kind` is "assignment" (id = assignedWorkoutId) or
// "activity" (id = activityId); the backend resolves a run that belongs to an assignment to the same thread.
// Reads are never cached: unread state must be fresh.

const threadPath = (kind: WorkoutThreadKind, id: string) =>
  `/api/workout-threads/${kind}/${encodeURIComponent(id)}`;

export async function fetchWorkoutThread(kind: WorkoutThreadKind, id: string, athleteEmail: string) {
  const response = await apiClient.get<WorkoutThreadDto>(threadPath(kind, id), { params: { athleteEmail } });
  return response.data;
}

export async function postWorkoutComment(kind: WorkoutThreadKind, id: string, athleteEmail: string, text: string) {
  const response = await apiClient.post<WorkoutCommentDto>(`${threadPath(kind, id)}/comments`, { text }, { params: { athleteEmail } });
  return response.data;
}

export async function editWorkoutComment(kind: WorkoutThreadKind, id: string, athleteEmail: string, commentId: string, text: string) {
  const response = await apiClient.put<WorkoutCommentDto>(
    `${threadPath(kind, id)}/comments/${encodeURIComponent(commentId)}`,
    { text },
    { params: { athleteEmail } },
  );
  return response.data;
}

export async function deleteWorkoutComment(kind: WorkoutThreadKind, id: string, athleteEmail: string, commentId: string) {
  await apiClient.delete(`${threadPath(kind, id)}/comments/${encodeURIComponent(commentId)}`, { params: { athleteEmail } });
}

export async function markWorkoutThreadRead(kind: WorkoutThreadKind, id: string, athleteEmail: string) {
  const response = await apiClient.post<WorkoutThreadDto>(`${threadPath(kind, id)}/read`, null, { params: { athleteEmail } });
  return response.data;
}

export async function fetchUnreadWorkoutThreads(athleteEmail: string) {
  const response = await apiClient.get<WorkoutThreadUnreadDto>('/api/workout-threads/unread', { params: { athleteEmail } });
  return response.data;
}
