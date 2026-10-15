// Coach "Needs attention": a human label and a short action per backend reason, and one urgency
// order for the hub inbox and the roster. Backend rules: docs/api-contract.md (D3, B5) in the backend
// repo. Pure, no React, so it runs under `node --test`.

/** Most urgent first. The backend sends each athlete's reasons in this order too. */
export const ATTENTION_REASON_ORDER = [
  'delivery_failed',
  'pain_reported',
  'missed_key_session',
  'missed_workouts',
  'no_upcoming_plan',
  'load_spike',
  'low_adherence',
  'low_compliance',
  'garmin_reconnect',
  'no_recent_run',
] as const;

export type AttentionTone = 'missed' | 'partial' | 'planned' | 'neutral';

export type AttentionReasonInfo = {
  reason: string;
  /** What is wrong, in plain words: "Workout didn't reach Garmin". */
  label: string;
  /** What the coach can do about it: "Resend the workout". */
  action: string;
  tone: AttentionTone;
};

const REASON_INFO: Record<string, Omit<AttentionReasonInfo, 'reason'>> = {
  delivery_failed: { label: "Workout didn't reach Garmin", action: 'Resend the workout', tone: 'missed' },
  // Pain is the danger tone: the coral 'missed' colour, always with the words next to it.
  pain_reported: { label: 'Reported pain', action: 'Check in about the pain', tone: 'missed' },
  missed_key_session: { label: 'Missed a key session', action: 'Check in', tone: 'missed' },
  missed_workouts: { label: 'Missed workouts', action: 'Check in about the missed runs', tone: 'missed' },
  no_upcoming_plan: { label: 'Nothing planned next week', action: 'Schedule workouts', tone: 'planned' },
  load_spike: { label: 'Big jump in volume', action: 'Review their load', tone: 'partial' },
  low_adherence: { label: 'Skipping sessions', action: 'Talk about the plan', tone: 'partial' },
  low_compliance: { label: 'Runs off target', action: 'Review the target paces', tone: 'partial' },
  garmin_reconnect: { label: 'Garmin disconnected', action: 'Ask them to reconnect Garmin', tone: 'partial' },
  no_recent_run: { label: 'No run in 7 days', action: 'Check in', tone: 'neutral' },
};

function normalize(reason: string | null | undefined): string {
  return (reason ?? '').trim().toLowerCase();
}

/** Label, action and tone of a reason; an unknown reason keeps its words ("something new"). */
export function getAttentionReasonInfo(reason: string): AttentionReasonInfo {
  const key = normalize(reason);
  const info = REASON_INFO[key];
  if (info) return { reason: key, ...info };
  return { reason: key, label: key.replace(/_/g, ' ') || 'Needs attention', action: 'Open the athlete', tone: 'neutral' };
}

/** Position in the urgency order; unknown reasons come after every known one. */
export function getReasonUrgency(reason: string): number {
  const index = (ATTENTION_REASON_ORDER as readonly string[]).indexOf(normalize(reason));
  return index === -1 ? ATTENTION_REASON_ORDER.length : index;
}

/** Distinct reasons, most urgent first (unknown ones keep their order at the end). */
export function sortReasonsByUrgency(reasons: ReadonlyArray<string> | null | undefined): string[] {
  const seen = new Set<string>();
  const list: string[] = [];
  (reasons ?? []).forEach((reason) => {
    const key = normalize(reason);
    if (!key || seen.has(key)) return;
    seen.add(key);
    list.push(key);
  });
  return list
    .map((reason, index) => ({ reason, index }))
    .sort((a, b) => getReasonUrgency(a.reason) - getReasonUrgency(b.reason) || a.index - b.index)
    .map((item) => item.reason);
}

export function getMostUrgentReason(reasons: ReadonlyArray<string> | null | undefined): string | null {
  return sortReasonsByUrgency(reasons)[0] ?? null;
}

/**
 * Compares two athletes' reasons: anyone with a reason before anyone without, then the most
 * urgent reason first, then more reasons first. 0 when they tie (callers break ties by name).
 */
export function compareAttention(left: ReadonlyArray<string> | null | undefined, right: ReadonlyArray<string> | null | undefined): number {
  const a = sortReasonsByUrgency(left);
  const b = sortReasonsByUrgency(right);
  if (a.length === 0 || b.length === 0) return (a.length === 0 ? 1 : 0) - (b.length === 0 ? 1 : 0);
  return getReasonUrgency(a[0]) - getReasonUrgency(b[0]) || b.length - a.length;
}

/** Sorted copy: most urgent first, then most reasons, then by name. */
export function sortByAttention<T>(
  items: ReadonlyArray<T>,
  getReasons: (item: T) => ReadonlyArray<string> | null | undefined,
  getName: (item: T) => string,
): T[] {
  return [...items].sort((left, right) => compareAttention(getReasons(left), getReasons(right)) || getName(left).localeCompare(getName(right)));
}

export type AttentionFacts = {
  missedCount?: number | null;
  /** Weekly adherence (done / due), 0-1. */
  adherenceRate?: number | null;
  /** Weekly execution (on target), 0-1. */
  complianceScore?: number | null;
};

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** The reason's label with the number behind it when known: "2 missed workouts", "Skipping sessions (50% done)". */
export function formatAttentionReason(reason: string, facts: AttentionFacts = {}): string {
  const info = getAttentionReasonInfo(reason);
  switch (info.reason) {
    case 'missed_workouts':
      return isFiniteNumber(facts.missedCount) && facts.missedCount > 0
        ? `${facts.missedCount} missed ${facts.missedCount === 1 ? 'workout' : 'workouts'}`
        : info.label;
    case 'low_adherence':
      return isFiniteNumber(facts.adherenceRate) ? `${info.label} (${Math.round(facts.adherenceRate * 100)}% done)` : info.label;
    case 'low_compliance':
      return isFiniteNumber(facts.complianceScore) ? `${info.label} (${Math.round(facts.complianceScore * 100)}% on target)` : info.label;
    default:
      return info.label;
  }
}

/** Every reason, most urgent first, as one line: "Workout didn't reach Garmin · 2 missed workouts". */
export function summarizeAttention(reasons: ReadonlyArray<string> | null | undefined, facts: AttentionFacts = {}): string {
  return sortReasonsByUrgency(reasons).map((reason) => formatAttentionReason(reason, facts)).join(' · ');
}

export type AttentionLink = { to: string; label: string };

/**
 * Where the coach acts on an athlete's most urgent reason: a failed delivery opens the athlete's
 * scheduled workouts (list view) to resend it; nothing planned opens the athlete, where "Assign
 * workout" schedules for them; anything else opens the athlete (their runs, feedback and load).
 */
export function getAttentionLink(reason: string | null | undefined, athleteId: string): AttentionLink {
  const id = encodeURIComponent(athleteId);
  switch (normalize(reason)) {
    case 'delivery_failed':
      return { to: `/planning/assignments?athleteId=${id}&view=list`, label: 'Resend' };
    case 'no_upcoming_plan':
      return { to: `/planning/athlete-view?athleteId=${id}`, label: 'Schedule' };
    default:
      return { to: `/planning/athlete-view?athleteId=${id}`, label: 'Open' };
  }
}
