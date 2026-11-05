import { apiClient, cachedGet } from './client';
import type {
  AssignmentRangeOperationResponse,
  CalendarEvent,
  CalendarEventInput,
  CalendarEventListResponse,
  CalendarEventQuery,
  DeleteAssignmentRangeRequest,
  ShiftAssignmentRangeRequest,
  UndoAssignmentRangeRequest,
  UndoAssignmentRangeResponse,
} from './range-events-contracts';

// ---- Range operations (coach) -----------------------------------------------------------------------

/** Moves the open workouts dated from..to by `days`. Completed / matched ones stay. */
export async function shiftAssignmentRange(payload: ShiftAssignmentRangeRequest) {
  const response = await apiClient.post<AssignmentRangeOperationResponse>('/api/coach/assignments/shift', payload);
  return response.data;
}

/** Deletes (cancels) the open workouts dated from..to. Completed / matched ones stay. */
export async function deleteAssignmentRange(payload: DeleteAssignmentRangeRequest) {
  const response = await apiClient.post<AssignmentRangeOperationResponse>('/api/coach/assignments/delete-range', payload);
  return response.data;
}

/** Counts only: the same answer as shift with dryRun, on a path that never invalidates caches. */
export async function previewShiftAssignmentRange(payload: ShiftAssignmentRangeRequest) {
  const response = await apiClient.post<AssignmentRangeOperationResponse>('/api/coach/assignments/shift/preview', payload);
  return response.data;
}

export async function previewDeleteAssignmentRange(payload: DeleteAssignmentRangeRequest) {
  const response = await apiClient.post<AssignmentRangeOperationResponse>('/api/coach/assignments/delete-range/preview', payload);
  return response.data;
}

/** Reverts a shift or a delete-range with the response's `undo` body. */
export async function undoAssignmentRange(payload: UndoAssignmentRangeRequest) {
  const response = await apiClient.post<UndoAssignmentRangeResponse>('/api/coach/assignments/range-undo', payload);
  return response.data;
}

// ---- Calendar events: coach (club scoped) -----------------------------------------------------------

export async function listCoachCalendarEvents(clubId: string, query: CalendarEventQuery = {}) {
  const response = await cachedGet<CalendarEventListResponse>('/api/coach/calendar-events', { params: { clubId, ...query } });
  return response.data.items;
}

/** One athlete's event, read fresh: the race may have changed since the list that named it. */
export async function findCoachCalendarEvent(clubId: string, athleteId: string, date: string, eventId: string) {
  const response = await apiClient.get<CalendarEventListResponse>('/api/coach/calendar-events', { params: { clubId, athleteId, from: date, to: date } });
  return response.data.items.find((item) => item.eventId === eventId) ?? null;
}

export async function createCoachCalendarEvent(clubId: string, input: CalendarEventInput) {
  const response = await apiClient.post<CalendarEvent>('/api/coach/calendar-events', { clubId, ...input });
  return response.data;
}

export async function updateCoachCalendarEvent(clubId: string, eventId: string, input: CalendarEventInput) {
  const response = await apiClient.put<CalendarEvent>(`/api/coach/calendar-events/${encodeURIComponent(eventId)}`, { clubId, ...input });
  return response.data;
}

export async function deleteCoachCalendarEvent(clubId: string, eventId: string) {
  await apiClient.delete(`/api/coach/calendar-events/${encodeURIComponent(eventId)}`, { params: { clubId } });
}

// ---- Calendar events: athlete (own) -----------------------------------------------------------------

export async function listAthleteCalendarEvents(query: CalendarEventQuery = {}) {
  const response = await cachedGet<CalendarEventListResponse>('/api/athlete/calendar-events', { params: query });
  return response.data.items;
}

export async function createAthleteCalendarEvent(input: CalendarEventInput) {
  const response = await apiClient.post<CalendarEvent>('/api/athlete/calendar-events', input);
  return response.data;
}

export async function updateAthleteCalendarEvent(eventId: string, input: CalendarEventInput) {
  const response = await apiClient.put<CalendarEvent>(`/api/athlete/calendar-events/${encodeURIComponent(eventId)}`, input);
  return response.data;
}

export async function deleteAthleteCalendarEvent(eventId: string) {
  await apiClient.delete(`/api/athlete/calendar-events/${encodeURIComponent(eventId)}`);
}
