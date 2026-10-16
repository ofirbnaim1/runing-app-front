import { apiClient } from './client';
import type {
  NotificationPreferencesDto,
  PushConfigDto,
  PushSubscriptionStatusDto,
  PushTestResultDto,
  SavePushSubscriptionRequestDto,
} from './contracts';

// Web Push for coaches. All routes are per signed-in user and need a coach / owner / admin role.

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

export async function updateNotificationPreferences(request: NotificationPreferencesDto) {
  const response = await apiClient.put<NotificationPreferencesDto>('/api/notifications/preferences', request);
  return response.data;
}
