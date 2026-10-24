import { t, tn } from '../../i18n/i18n.ts';
import { describeCoachDeliveryFailure } from '../../utils/garminDelivery.ts';
import type {
  GarminPendingItem,
  GarminPendingSkippedItem,
  GarminSendPendingResponse,
  GarminSendPendingResultItem,
} from '../../api/planning-contracts.ts';
import { isPendingId } from './board-grid.ts';

// S7-09: pure helpers for "Send to Garmin" on the board: the pending count, the confirmation
// grouping, Hebrew skip reasons, and merging send results back into the board's assignments.

type DeliveryFields = {
  assignedWorkoutId: string;
  status?: string | null;
  deliveryStatus?: string | null;
  scheduledDate?: string;
  lastDeliveryErrorCode?: unknown;
};

/** A workout still to send: scheduled, not on Garmin yet (or failed), not an unsaved placeholder, today or later. */
export function isPendingGarminDelivery(assignment: DeliveryFields, today: string): boolean {
  if (isPendingId(assignment.assignedWorkoutId)) return false;
  if ((assignment.status ?? 'assigned') !== 'assigned') return false;
  if (assignment.deliveryStatus !== 'not_sent' && assignment.deliveryStatus !== 'failed') return false;
  const date = (assignment.scheduledDate || '').slice(0, 10);
  return !date || date >= today;
}

export function countPendingGarmin(assignments: readonly DeliveryFields[], today: string): number {
  return assignments.filter((item) => isPendingGarminDelivery(item, today)).length;
}

/**
 * The badge number. The server count covers every week; the board only holds one. After the server
 * answered, drags and sends change the local count, and the badge follows that change at once
 * (server + local change since the answer) until the next answer replaces it.
 */
export function pendingBadgeCount(server: { count: number; localAtFetch: number } | null, local: number): number {
  if (!server) return local;
  return Math.max(0, server.count + (local - server.localAtFetch));
}

const SKIP_REASONS: Record<string, string> = {
  garmin_not_connected: 'Not connected to Garmin',
  garmin_reconnect_required: 'Garmin connection must be renewed',
  no_training_permission: 'Workout import is off in Garmin',
  past_date: 'The date has passed',
  athlete_archived: 'The athlete is archived',
};

export function describeGarminSkipReason(reason: string | null | undefined): string {
  const key = typeof reason === 'string' ? reason.trim().toLowerCase() : '';
  const known = SKIP_REASONS[key];
  if (known) return t(known);
  return /[֐-׿]/.test(key) ? (reason as string) : t('Cannot be sent');
}

export type AthleteSendGroup<T extends GarminPendingItem> = {
  key: string;
  name: string;
  email: string;
  count: number;
  dates: string[];
  items: T[];
};

/** Items grouped by athlete (by email), names sorted, dates ascending. */
export function groupByAthlete<T extends GarminPendingItem>(items: readonly T[]): Array<AthleteSendGroup<T>> {
  const map = new Map<string, AthleteSendGroup<T>>();
  items.forEach((item) => {
    const key = (item.athleteEmail || item.athleteName || item.assignedWorkoutId).toLowerCase();
    const group = map.get(key) ?? { key, name: item.athleteName || item.athleteEmail, email: item.athleteEmail, count: 0, dates: [], items: [] };
    group.count += 1;
    group.items.push(item);
    const date = (item.date || '').slice(0, 10);
    if (date) group.dates.push(date);
    map.set(key, group);
  });
  const groups = [...map.values()];
  groups.forEach((group) => group.dates.sort());
  return groups.sort((a, b) => a.name.localeCompare(b.name));
}

/** The athletes the coach left checked in the send sheet. Nothing unchecked = send all (no filter);
 * otherwise only the checked athletes' emails and how many workouts they hold. */
export function sendSelection<T extends GarminPendingItem>(
  groups: ReadonlyArray<AthleteSendGroup<T>>,
  unchecked: ReadonlySet<string>,
): { emails: string[] | undefined; count: number; athletes: number } {
  const chosen = groups.filter((group) => !unchecked.has(group.key));
  const count = chosen.reduce((sum, group) => sum + group.count, 0);
  if (unchecked.size === 0 || chosen.length === groups.length) return { emails: undefined, count, athletes: chosen.length };
  const emails = [...new Set(chosen.map((group) => group.email).filter(Boolean))];
  return { emails, count, athletes: chosen.length };
}

/** "11/10" (day/month) for an ISO date; '' when unreadable. */
export function formatShortDate(iso: string): string {
  const match = /^\d{4}-(\d{2})-(\d{2})/.exec(iso || '');
  return match ? `${Number(match[2])}/${Number(match[1])}` : '';
}

/** Distinct dates as "11/10, 13/10"; more than 4 collapse to the first and last. */
export function formatDateList(dates: readonly string[]): string {
  const unique = [...new Set(dates.map((date) => date.slice(0, 10)))].filter(Boolean).sort();
  const labels = unique.map(formatShortDate).filter(Boolean);
  if (labels.length <= 4) return labels.join(' · ');
  return `${labels[0]} – ${labels[labels.length - 1]}`;
}

export type SkippedGroup = { reason: string; label: string; groups: Array<AthleteSendGroup<GarminPendingSkippedItem>> };

/** Skipped workouts by reason, then by athlete. */
export function groupSkipped(skipped: readonly GarminPendingSkippedItem[]): SkippedGroup[] {
  const byReason = new Map<string, GarminPendingSkippedItem[]>();
  skipped.forEach((item) => byReason.set(item.reason, [...(byReason.get(item.reason) ?? []), item]));
  return [...byReason.entries()].map(([reason, items]) => ({
    reason,
    label: describeGarminSkipReason(reason),
    groups: groupByAthlete(items),
  }));
}

export type SendRunState = {
  results: GarminSendPendingResultItem[];
  skippedItems: GarminPendingSkippedItem[];
  remaining: number;
};

/** Folds one response into the run; a later result for the same workout replaces the earlier one. */
export function mergeSendResponse(state: SendRunState, response: GarminSendPendingResponse): SendRunState {
  const byId = new Map(state.results.map((result) => [result.assignedWorkoutId, result]));
  (response.results ?? []).forEach((result) => byId.set(result.assignedWorkoutId, result));
  const skippedById = new Map(state.skippedItems.map((item) => [item.assignedWorkoutId, item]));
  (response.skippedItems ?? []).forEach((item) => skippedById.set(item.assignedWorkoutId, item));
  return { results: [...byId.values()], skippedItems: [...skippedById.values()], remaining: response.remaining ?? 0 };
}

/**
 * Whether to call again for the rest of a capped run. Failed workouts stay pending on the server,
 * so a call that only returned workouts already tried would loop forever: stop then.
 */
export function shouldContinueSending(response: GarminSendPendingResponse, tried: ReadonlySet<string>): boolean {
  if (!(response.remaining > 0)) return false;
  return (response.results ?? []).some((result) => !tried.has(result.assignedWorkoutId));
}

export type SendSummary = { sent: number; failed: number; athletes: number; text: string };

export function summarizeSend(results: readonly GarminSendPendingResultItem[]): SendSummary {
  const ok = results.filter((result) => result.ok);
  const failed = results.length - ok.length;
  const athletes = new Set(ok.map((result) => (result.athleteEmail || result.athleteName).toLowerCase())).size;
  const parts: string[] = [];
  if (ok.length > 0) {
    parts.push(`${tn(ok.length, 'Sent {count} workout', 'Sent {count} workouts')} ${tn(athletes, 'to {count} athlete', 'to {count} athletes')}`);
  }
  if (failed > 0) parts.push(tn(failed, '{count} failed', '{count} failed'));
  if (parts.length === 0) parts.push(t('Nothing was sent'));
  return { sent: ok.length, failed, athletes, text: parts.join(' · ') };
}

/** Coach wording for a failed result, from its error code. */
export function describeSendFailure(result: Pick<GarminSendPendingResultItem, 'errorCode'>): string {
  return describeCoachDeliveryFailure(result.errorCode).label;
}

/** Writes the send results onto the board's assignments: sent becomes 'sent', failed becomes 'failed' with its code. */
export function applySendResults<T extends DeliveryFields>(assignments: readonly T[], results: readonly GarminSendPendingResultItem[], nowIso: string): T[] {
  if (results.length === 0) return [...assignments];
  const byId = new Map(results.map((result) => [result.assignedWorkoutId, result]));
  return assignments.map((item) => {
    const result = byId.get(item.assignedWorkoutId);
    if (!result) return item;
    return (result.ok
      ? { ...item, deliveryStatus: 'sent', sentAt: nowIso, lastDeliveryErrorCode: null }
      : { ...item, deliveryStatus: 'failed', lastDeliveryErrorCode: result.errorCode ?? 'UNKNOWN' }) as T;
  });
}
