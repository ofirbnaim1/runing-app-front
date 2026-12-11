import { apiClient } from './client';
import type {
  CoachAthletePushStatusDto,
  NotificationPreferencesDto,
  PushConfigDto,
  PushSubscriptionStatusDto,
  PushTestResultDto,
  SavePushSubscriptionRequestDto,
} from './contracts';

// Web Push. All routes are per signed-in user, for any club role (coach, owner, admin or athlete).

export async function fetchPushConfig() {
  const response = await apiClient.get<PushConfigDto>('/api/notifications/push/config');
  return response.data;
}

export async function savePushSubscription(request: SavePushSubscriptionRequestDto) {
  const response = await apiClient.post<PushSubscriptionStatusDto>('/api/notifications/push/subscriptions', request);
  return response.data;
}

export async function deletePushSubscription(endpoint: string) {
  const response = await apiClient.delete<PushSubscriptionStatusDto>('/api/notifications/push/subscriptions', { data: { endpoint } });
  return response.data;
}

export async function sendPushTest() {
  const response = await apiClient.post<PushTestResultDto>('/api/notifications/push/test');
  return response.data;
}

export async function fetchNotificationPreferences() {
  const response = await apiClient.get<NotificationPreferencesDto>('/api/notifications/preferences');
  return response.data;
}

export async function updateNotificationPreferences(request: Partial<NotificationPreferencesDto>) {
  const response = await apiClient.put<NotificationPreferencesDto>('/api/notifications/preferences', request);
  return response.data;
}

/** Coach roster: on / partial / off per athlete (the bell next to each name). */
export async function fetchAthletePushStatuses() {
  const response = await apiClient.get<CoachAthletePushStatusDto[]>('/api/coach/athletes/push-status');
  return response.data;
}

/**
 * Tells the backend what this device is on coachofir.com: opened there, installed to the home screen, push on.
 * Installed with push on is the finished state the coach is told about. The backend ignores non-athletes.
 */
export async function reportAppState(state: { installed: boolean; pushOn: boolean }) {
  const response = await apiClient.post<{ movedAt: string | null }>('/api/notifications/app-state', state);
  return response.data;
}
