import type { AssignmentDeliveryErrorCode, AssignmentDeliveryStatus } from '../api/planning-contracts';
import { normalizeExecutionStatus } from '../api/execution-status.ts';
import { formatAppDate } from './formatters.ts';
import { GARMIN_CONNECT_PATH, GARMIN_RECONNECT_PATH } from './garminConnectionUi.ts';

// Garmin delivery of a scheduled workout, in words people can act on. The backend sends
// `deliveryStatus` plus a machine-readable `lastDeliveryErrorCode` when a send failed; the raw
// `lastDeliveryError` is developer text and only ever appears as secondary detail for coaches.
// Honesty rule: a workout sent to Garmin reaches the watch only on the watch's next sync, so the
// copy never claims it is "on your watch".

export type DeliveryErrorCode =
  | 'GARMIN_NOT_CONNECTED'
  | 'GARMIN_PERMISSION_MISSING'
  | 'GARMIN_RECONNECT_REQUIRED'
  | 'GARMIN_REJECTED'
  | 'GARMIN_UNAVAILABLE'
  | 'UNKNOWN';

const KNOWN_ERROR_CODES: readonly DeliveryErrorCode[] = [
  'GARMIN_NOT_CONNECTED',
  'GARMIN_PERMISSION_MISSING',
  'GARMIN_RECONNECT_REQUIRED',
  'GARMIN_REJECTED',
  'GARMIN_UNAVAILABLE',
  'UNKNOWN',
];

/** null without a code (no error, or a failure recorded before codes existed); unrecognised codes read as UNKNOWN. */
export function normalizeDeliveryErrorCode(code: AssignmentDeliveryErrorCode | null | undefined): DeliveryErrorCode | null {
  const normalized = typeof code === 'string' ? code.trim().toUpperCase() : '';
  if (!normalized) return null;
  return (KNOWN_ERROR_CODES as readonly string[]).includes(normalized) ? normalized as DeliveryErrorCode : 'UNKNOWN';
}

export type DeliveryState = 'not_sent' | 'sending' | 'sent' | 'failed' | 'completed';

export function normalizeDeliveryStatus(status: AssignmentDeliveryStatus | null | undefined): DeliveryState | null {
  const normalized = typeof status === 'string' ? status.trim().toLowerCase() : '';
  switch (normalized) {
    case 'not_sent':
    case 'sending':
    case 'sent':
    case 'failed':
    case 'completed':
      return normalized;
    default:
      return null;
  }
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function padTwo(value: number) {
  return value.toString().padStart(2, '0');
}

function startOfDay(value: Date) {
  return new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
}

/** "Today 07:12" / "Tue 07:12" within the last week, "03/10/2026 07:12" before that; '' when unknown. */
export function formatSentAt(sentAt: string | null | undefined, now: Date = new Date()): string {
  const raw = sentAt?.trim();
  if (!raw) return '';
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return '';

  const time = `${padTwo(parsed.getHours())}:${padTwo(parsed.getMinutes())}`;
  const daysAgo = Math.round((startOfDay(now) - startOfDay(parsed)) / 86_400_000);
  if (daysAgo === 0) return `Today ${time}`;
  if (daysAgo > 0 && daysAgo < 7) return `${WEEKDAYS[parsed.getDay()]} ${time}`;
  return `${formatAppDate(parsed)} ${time}`;
}

export type GarminDeliveryAction = {
  label: 'Connect Garmin' | 'Reconnect Garmin';
  path: string;
};

export type DeliveryTone = 'planned' | 'neutral' | 'missed';

export type DeliveryStatusUi = {
  state: Exclude<DeliveryState, 'completed'>;
  tone: DeliveryTone;
  title: string;
  /** Second line: what happens next or what went wrong. '' when there is nothing to add. */
  hint: string;
  /** Only for athletes, and only when they can fix it themselves. */
  action: GarminDeliveryAction | null;
};

export type DeliveryAudience = 'athlete' | 'coach';

const RECONNECT_ACTION: GarminDeliveryAction = { label: 'Reconnect Garmin', path: GARMIN_RECONNECT_PATH };
const CONNECT_ACTION: GarminDeliveryAction = { label: 'Connect Garmin', path: GARMIN_CONNECT_PATH };

/** Athlete-facing reason and fix for a failed send. Never includes backend error text. */
export function describeAthleteDeliveryFailure(code: AssignmentDeliveryErrorCode | null | undefined): { reason: string; action: GarminDeliveryAction | null } {
  switch (normalizeDeliveryErrorCode(code)) {
    case 'GARMIN_PERMISSION_MISSING':
      return {
        reason: "Your Garmin connection doesn't let workouts through. Reconnect Garmin and keep 'Workout import' turned on, then ask your coach to resend it.",
        action: RECONNECT_ACTION,
      };
    case 'GARMIN_RECONNECT_REQUIRED':
      return {
        reason: 'Your Garmin connection needs to be renewed. Reconnect Garmin, then ask your coach to resend it.',
        action: RECONNECT_ACTION,
      };
    case 'GARMIN_NOT_CONNECTED':
      return {
        reason: "Your Garmin account isn't connected. Connect Garmin, then ask your coach to resend it.",
        action: CONNECT_ACTION,
      };
    case 'GARMIN_REJECTED':
      return { reason: "Garmin didn't accept this workout. Ask your coach to resend it.", action: null };
    case 'GARMIN_UNAVAILABLE':
      return { reason: 'Garmin was unavailable. Your coach can resend it.', action: null };
    default:
      return { reason: "The workout didn't reach Garmin. Your coach can resend it.", action: null };
  }
}

export type CoachDeliveryFailure = {
  /** Short badge text. */
  label: string;
  /** What the coach can do about it. */
  detail: string;
};

/** Coach-facing reason for a failed send; may talk about the athlete. */
export function describeCoachDeliveryFailure(code: AssignmentDeliveryErrorCode | null | undefined): CoachDeliveryFailure {
  switch (normalizeDeliveryErrorCode(code)) {
    case 'GARMIN_PERMISSION_MISSING':
      return {
        label: 'Athlete needs to reconnect Garmin',
        detail: "Their Garmin connection has 'Workout import' turned off. Send it again once they've reconnected with it on.",
      };
    case 'GARMIN_RECONNECT_REQUIRED':
      return {
        label: 'Athlete needs to reconnect Garmin',
        detail: "Their Garmin access has expired. Send it again once they've reconnected.",
      };
    case 'GARMIN_NOT_CONNECTED':
      return {
        label: "Athlete hasn't connected Garmin",
        detail: "Send it again once they've connected Garmin.",
      };
    case 'GARMIN_REJECTED':
      return {
        label: 'Garmin rejected this workout',
        detail: 'Check the workout steps, then send it again.',
      };
    case 'GARMIN_UNAVAILABLE':
      return {
        label: 'Garmin was unavailable',
        detail: 'Try sending it again in a few minutes.',
      };
    default:
      return {
        label: "Couldn't send to Garmin",
        detail: 'Try sending it again.',
      };
  }
}

/** One-line coach notice after a send attempt failed, e.g. "Athlete needs to reconnect Garmin. Their Garmin access …". */
export function formatCoachDeliveryFailure(code: AssignmentDeliveryErrorCode | null | undefined): string {
  const failure = describeCoachDeliveryFailure(code);
  return `${failure.label}. ${failure.detail}`;
}

export type DeliverySource = {
  deliveryStatus?: AssignmentDeliveryStatus | null;
  sentAt?: string | null;
  lastDeliveryErrorCode?: AssignmentDeliveryErrorCode | null;
  status?: string | null;
  executionStatus?: unknown;
  garminActivityId?: string | null;
};

/**
 * Delivery line for one scheduled workout, or null when delivery no longer matters: the workout was
 * cancelled, a run is already linked to it, or the backend sent a status this app doesn't know.
 */
export function resolveDeliveryStatusUi(
  source: DeliverySource,
  options: { audience?: DeliveryAudience; now?: Date } = {},
): DeliveryStatusUi | null {
  const audience = options.audience ?? 'athlete';
  const state = normalizeDeliveryStatus(source.deliveryStatus);
  const executionStatus = normalizeExecutionStatus(source.executionStatus);
  const cancelled = (source.status || '').trim().toLowerCase() === 'cancelled' || executionStatus === 'cancelled';
  const hasLinkedRun = Boolean(source.garminActivityId?.trim()) || executionStatus === 'completed' || executionStatus === 'partial';

  if (!state || state === 'completed' || cancelled || hasLinkedRun) {
    return null;
  }

  if (state === 'sent') {
    const when = formatSentAt(source.sentAt, options.now);
    return {
      state,
      tone: 'planned',
      title: when ? `Sent to Garmin · ${when}` : 'Sent to Garmin',
      hint: audience === 'athlete'
        ? 'It reaches your watch the next time it syncs.'
        : "It reaches the athlete's watch the next time it syncs.",
      action: null,
    };
  }

  if (state === 'sending') {
    return { state, tone: 'planned', title: 'Sending to Garmin…', hint: '', action: null };
  }

  if (state === 'not_sent') {
    return {
      state,
      tone: 'neutral',
      title: 'Not sent to Garmin yet.',
      hint: audience === 'athlete' ? 'You can still run it using the steps on this page.' : '',
      action: null,
    };
  }

  if (audience === 'coach') {
    return {
      state,
      tone: 'missed',
      title: "Couldn't send to Garmin",
      hint: formatCoachDeliveryFailure(source.lastDeliveryErrorCode),
      action: null,
    };
  }

  const failure = describeAthleteDeliveryFailure(source.lastDeliveryErrorCode);
  return { state, tone: 'missed', title: "Couldn't send to Garmin", hint: failure.reason, action: failure.action };
}

export type CoachDeliveryBadge = {
  tone: DeliveryTone | 'actual';
  label: string;
  /** Failed sends only: what the coach can do next. */
  detail: string;
  /** Failed sends only: the raw backend text, for the coach's "Technical detail". */
  technicalDetail: string;
};

/** Badge for the coach's Scheduled Workouts list. A failed send shows its reason instead of "Failed". */
export function resolveCoachDeliveryBadge(source: {
  deliveryStatus?: AssignmentDeliveryStatus | null;
  lastDeliveryErrorCode?: AssignmentDeliveryErrorCode | null;
  lastDeliveryError?: string | null;
}): CoachDeliveryBadge {
  const state = normalizeDeliveryStatus(source.deliveryStatus);
  switch (state) {
    case 'not_sent':
      return { tone: 'neutral', label: 'Garmin: Not sent', detail: '', technicalDetail: '' };
    case 'sending':
      return { tone: 'planned', label: 'Garmin: Sending', detail: '', technicalDetail: '' };
    case 'sent':
      return { tone: 'planned', label: 'Garmin: Sent', detail: '', technicalDetail: '' };
    case 'completed':
      return { tone: 'actual', label: 'Garmin: Completed', detail: '', technicalDetail: '' };
    case 'failed': {
      const failure = describeCoachDeliveryFailure(source.lastDeliveryErrorCode);
      return {
        tone: 'missed',
        label: failure.label,
        detail: failure.detail,
        technicalDetail: source.lastDeliveryError?.trim() || '',
      };
    }
    default:
      return { tone: 'neutral', label: `Garmin: ${source.deliveryStatus || 'Unknown'}`, detail: '', technicalDetail: '' };
  }
}
