import { apiClient } from './client';
import type {
  CoachConversationsUnreadCountDto,
  CoachConversationsResponseDto,
  WorkoutCommentDto,
  WorkoutCommentImageUploadUrlDto,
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

export async function postWorkoutComment(kind: WorkoutThreadKind, id: string, athleteEmail: string, text: string, imageKey?: string, replyToId?: string) {
  const body = { text, ...(imageKey ? { imageKey } : {}), ...(replyToId ? { replyToId } : {}) };
  const response = await apiClient.post<WorkoutCommentDto>(`${threadPath(kind, id)}/comments`, body, { params: { athleteEmail } });
  return response.data;
}

// Coach screenshot: get a presigned PUT, upload the bytes straight to storage, then post the comment with
// the returned objectKey as imageKey.
export async function createWorkoutCommentImageUploadUrl(kind: WorkoutThreadKind, id: string, athleteEmail: string, contentType: string) {
  const response = await apiClient.post<WorkoutCommentImageUploadUrlDto>(
    `${threadPath(kind, id)}/images/upload-url`,
    { contentType },
    { params: { athleteEmail } },
  );
  return response.data;
}

export async function uploadWorkoutCommentImage(kind: WorkoutThreadKind, id: string, athleteEmail: string, image: Blob) {
  const target = await createWorkoutCommentImageUploadUrl(kind, id, athleteEmail, image.type);
  const response = await fetch(target.uploadUrl, { method: 'PUT', headers: { 'Content-Type': target.contentType }, body: image });
  if (!response.ok) throw new Error(`Image upload failed (${response.status}).`);
  return target.objectKey;
}

export async function editWorkoutComment(kind: WorkoutThreadKind, id: string, athleteEmail: string, commentId: string, text: string) {
  const response = await apiClient.put<WorkoutCommentDto>(
    `${threadPath(kind, id)}/comments/${encodeURIComponent(commentId)}`,
    { text },
    { params: { athleteEmail } },
  );
  return response.data;
}

/** Toggles the signed-in user's reaction: the same emoji again (or null) removes it. Returns the updated comment. */
export async function reactToWorkoutComment(kind: WorkoutThreadKind, id: string, athleteEmail: string, commentId: string, emoji: string | null) {
  const response = await apiClient.put<WorkoutCommentDto>(
    `${threadPath(kind, id)}/comments/${encodeURIComponent(commentId)}/reaction`,
    { emoji },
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

// Coach inbox (coach / owner / admin): every thread of the coach's athletes, and the cheap badge count.
// Opening a row, replying and marking it read use the thread functions above with the row's kind, workoutId
// and athleteEmail.
/** The signed-in athlete's own conversations (the Messages tab): every thread, read or not, newest first. */
export async function fetchAthleteConversations(athleteEmail: string, limit?: number) {
  const response = await apiClient.get<CoachConversationsResponseDto>('/api/workout-threads/conversations', { params: limit ? { athleteEmail, limit } : { athleteEmail } });
  return response.data;
}

export async function fetchCoachConversations(limit?: number) {
  const response = await apiClient.get<CoachConversationsResponseDto>('/api/coach/conversations', { params: limit ? { limit } : undefined });
  return response.data;
}

export async function fetchCoachConversationUnreadCount() {
  const response = await apiClient.get<CoachConversationsUnreadCountDto>('/api/coach/conversations/unread-count');
  return response.data;
}
