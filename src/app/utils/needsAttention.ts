// Coach "Needs attention": a human label and a short action per backend reason, and one urgency
// order for the hub inbox and the roster. Backend rules: docs/api-contract.md (D3, B5) in the backend
// repo. Pure, no React, so it runs under `node --test`.

import { t, tk, tn } from '../i18n/i18n.ts';

/** Most urgent first. The backend sends each athlete's reasons in this order too. */
export const ATTENTION_REASON_ORDER = [
  'delivery_failed',
  // A Garmin athlete only sees sent workouts: drafts from today to 2 days ahead are hidden from them.
  'unsent_workouts',
  'pain_reported',
  // A "yes" in the health questionnaire waits for the coach: the same tier as pain.
  'health_review',
  // The athlete wrote a note in their run feedback ("how was it") that the coach has not reviewed.
  'feedback_note',
  'new_comment',
  'workout_to_review',
  'race_to_approve',
  // The athlete deleted an upcoming race (goal) in the last 14 days; the coach marks it seen.
  'goal_removed',
  // A new athlete sent the intake questionnaire (or an update the coach asked for).
  'intake_submitted',
  'missed_key_session',
  // Away days ("לא אהיה זמין") with scheduled workouts, then a race within 7 days.
  'away_conflict',
  'race_soon',
  'missed_workouts',
  'no_upcoming_plan',
  'load_spike',
  'low_adherence',
  'low_compliance',
  'garmin_reconnect',
  // Still connected through the previous Garmin app: has to approve the club's own one (the Home card).
  'garmin_move_pending',
  // Has an account but the app is not set up yet: one of the three, by what is missing, until it is installed
  // with notifications on. "Not moved" is only for an athlete who was on the old address.
  'app_not_moved',
  'app_not_installed',
  'push_off',
  // The athlete asked Garmin for their export file 3+ days ago and has not imported their past runs yet.
  'history_file_pending',
  // A new athlete (30 days) with the watch connected and no past runs, not asked for them yet.
  'history_missing',
  'no_recent_run',
  // Info only: the athlete approved the club's own Garmin app in the last 7 days.
  'garmin_moved',
  // Info only: the athlete installed the app from coachofir.com with notifications on
  // ("installed" for an athlete who joined after the move and never had another address).
  'app_moved',
  'app_installed',
  // Info only: the athlete imported their past runs in the last 7 days.
  'history_imported',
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
  delivery_failed: { label: tk("Workout didn't reach Garmin"), action: tk('Resend the workout'), tone: 'missed' },
  unsent_workouts: { label: tk('Workouts not sent to the watch'), action: tk('Send to the watch'), tone: 'partial' },
  // Pain is the danger tone: the coral 'missed' colour, always with the words next to it.
  pain_reported: { label: tk('Reported pain'), action: tk('Check in about the pain'), tone: 'missed' },
  health_review: { label: tk('Health declaration to approve'), action: tk('To approve'), tone: 'partial' },
  feedback_note: { label: tk('Workout feedback from the athlete'), action: tk('Session details'), tone: 'planned' },
  new_comment: { label: tk('New message from the athlete'), action: tk('Reply to the athlete'), tone: 'planned' },
  // A planned workout the athlete ran (from 2026-10-19) that no coach marked reviewed yet.
  workout_to_review: { label: tk('Workout to review'), action: tk('Review the workout'), tone: 'planned' },
  race_to_approve: { label: tk('Race to approve'), action: tk('Approve the race'), tone: 'planned' },
  goal_removed: { label: tk('Race deleted'), action: tk('Open the athlete'), tone: 'neutral' },
  intake_submitted: { label: tk('Filled in the intake questionnaire'), action: tk('Intake'), tone: 'planned' },
  missed_key_session: { label: tk('Missed a key session'), action: tk('Check in'), tone: 'missed' },
  away_conflict: { label: tk('Away on scheduled days'), action: tk('Move the workouts'), tone: 'partial' },
  race_soon: { label: tk('Race soon'), action: tk('Open the race plan'), tone: 'planned' },
  missed_workouts: { label: tk('Missed workouts'), action: tk('Check in about the missed runs'), tone: 'missed' },
  no_upcoming_plan: { label: tk('Nothing planned next week'), action: tk('Schedule workouts'), tone: 'planned' },
  load_spike: { label: tk('Big jump in volume'), action: tk('Review their load'), tone: 'partial' },
  low_adherence: { label: tk('Skipping sessions'), action: tk('Talk about the plan'), tone: 'partial' },
  low_compliance: { label: tk('Runs off target'), action: tk('Review the target paces'), tone: 'partial' },
  garmin_reconnect: { label: tk('Garmin disconnected'), action: tk('Ask them to reconnect Garmin'), tone: 'partial' },
  garmin_move_pending: { label: tk('Not on the new Garmin connection yet'), action: tk('Ask them to approve the new Garmin connection'), tone: 'partial' },
  no_recent_run: { label: tk('No run in 7 days'), action: tk('Check in'), tone: 'neutral' },
  garmin_moved: { label: tk('Moved to the new Garmin connection'), action: tk('Nothing to do'), tone: 'neutral' },
  app_not_moved: { label: tk('Not on the new address yet'), action: tk('Ask them to install the app from coachofir.com'), tone: 'partial' },
  app_not_installed: { label: tk('App not installed'), action: tk('Ask them to add the app to the home screen'), tone: 'partial' },
  push_off: { label: tk('Notifications off'), action: tk('Ask them to turn on notifications'), tone: 'partial' },
  app_moved: { label: tk('Moved to the new address'), action: tk('Nothing to do'), tone: 'neutral' },
  app_installed: { label: tk('Installed the app'), action: tk('Nothing to do'), tone: 'neutral' },
  history_file_pending: { label: tk('Waiting for the past runs file'), action: tk('Ask them whether the file arrived by email'), tone: 'partial' },
  history_missing: { label: tk('No past runs'), action: tk('Ask for past runs'), tone: 'partial' },
  history_imported: { label: tk('Past runs imported'), action: tk('The imported runs'), tone: 'neutral' },
};

function normalize(reason: string | null | undefined): string {
  return (reason ?? '').trim().toLowerCase();
}

/**
 * Label, action and tone of a reason. A reason this build does not know yet (the backend went out
 * first, or an installed app still runs the old bundle) reads "Needs attention", never its raw
 * English code ("intake submitted" on the coach's Home, 2026-11-23).
 */
export function getAttentionReasonInfo(reason: string): AttentionReasonInfo {
  const key = normalize(reason);
  const info = REASON_INFO[key];
  if (info) return { reason: key, label: t(info.label), action: t(info.action), tone: info.tone };
  return { reason: key, label: t('Needs attention'), action: t('Open the athlete'), tone: 'neutral' };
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
        ? tn(facts.missedCount, '{count} missed workout', '{count} missed workouts')
        : info.label;
    case 'low_adherence':
      return isFiniteNumber(facts.adherenceRate) ? t('{label} ({percent}% done)', { label: info.label, percent: Math.round(facts.adherenceRate * 100) }) : info.label;
    case 'low_compliance':
      // An average of the week's scores, not a share of runs on target: "58% on target" read as 58% of the runs.
      return isFiniteNumber(facts.complianceScore) ? t('{label} (average score {percent}%)', { label: info.label, percent: Math.round(facts.complianceScore * 100) }) : info.label;
    default:
      return info.label;
  }
}

/** Every reason, most urgent first, as one line: "Workout didn't reach Garmin · 2 missed workouts". */
export function summarizeAttention(reasons: ReadonlyArray<string> | null | undefined, facts: AttentionFacts = {}): string {
  return sortReasonsByUrgency(reasons).map((reason) => formatAttentionReason(reason, facts)).join(' · ');
}

/** The one-word caption of a reason's primary action in the Today list ("Message", "Reply"). */
export function getAttentionShortAction(reason: string | null | undefined): string {
  switch (normalize(reason)) {
    case 'delivery_failed': return t('Resend');
    case 'unsent_workouts': return t('Send');
    case 'pain_reported': return t('Pain report');
    case 'health_review':
    case 'race_to_approve': return t('To approve');
    case 'feedback_note': return t('Session details');
    case 'new_comment': return t('Reply');
    case 'workout_to_review': return t('Session details');
    case 'intake_submitted': return t('Intake');
    case 'history_missing': return t('Ask');
    case 'missed_key_session':
    case 'missed_workouts': return t('Message');
    case 'no_upcoming_plan': return t('Schedule');
    case 'garmin_reconnect': return t('Remind');
    case 'away_conflict': return t('Move');
    case 'race_soon': return t('Race-day plan');
    case 'no_recent_run':
    case 'app_not_moved':
    case 'app_not_installed':
    case 'history_file_pending':
    case 'push_off': return t('Message');
    case 'app_moved':
    case 'app_installed': return t('Open');
    // Its own key: "Check" is the payment method (צ'ק) in Hebrew.
    case 'load_spike':
    case 'low_adherence':
    case 'low_compliance': return t('Look into');
    default: return t('Open');
  }
}

/** `state`: route state the target page needs (the run page reads the athlete's email from it). */
export type AttentionLink = { to: string; label: string; state?: Record<string, unknown> };

/** The workout an item points at (workout_to_review): the assignment id, its linked run and the athlete's email. */
export type AttentionTarget = { workoutId?: string | null; activityId?: string | null; athleteEmail?: string | null; threadKey?: string | null; raceDate?: string | null };

/** The backend thread key ("w:{assignedWorkoutId}" / "a:{activityId}") as the conversations tab's kind and id. */
export function parseThreadKey(threadKey: string | null | undefined): { kind: 'assignment' | 'activity'; id: string } | null {
  const match = /^([wa]):(.+)$/.exec((threadKey ?? '').trim());
  if (!match) return null;
  return { kind: match[1] === 'w' ? 'assignment' : 'activity', id: match[2] };
}

/**
 * Hook for the conversations inbox (C2): every "message" row of the Today list opens its thread
 * through this one function. Today it is the athlete page, focused on the conversation; at
 * integration point it at the inbox route and nothing else in Today changes.
 */
export function getConversationLink(athleteId: string, threadKey?: string | null): string {
  const base = `/planning/athlete-view?athleteId=${encodeURIComponent(athleteId)}&focus=conversation`;
  // With the thread key the athlete page opens that thread itself, not only the list.
  return parseThreadKey(threadKey) ? `${base}&thread=${encodeURIComponent(threadKey!.trim())}` : base;
}

/**
 * Where the coach acts on an athlete's most urgent reason: a failed delivery opens the athlete's
 * scheduled workouts (list view) to resend it; nothing planned opens the scheduling screen
 * with that athlete selected; anything else opens the athlete (their runs, feedback and load).
 */
export function getAttentionLink(reason: string | null | undefined, athleteId: string, target?: AttentionTarget): AttentionLink {
  const id = encodeURIComponent(athleteId);
  switch (normalize(reason)) {
    case 'workout_to_review':
      // The latest workout waiting for review opens the run's page (where the coach marks it reviewed); without the
      // run id (older backend) its planned page; without either, the athlete.
      if (target?.activityId && target.athleteEmail) {
        return { to: `/workout/${encodeURIComponent(target.activityId)}`, label: t('Review the workout'), state: { athleteEmail: target.athleteEmail, source: 'coach-inbox' } };
      }
      return target?.workoutId && target.athleteEmail
        ? { to: `/workouts/scheduled/${encodeURIComponent(target.workoutId)}?athleteEmail=${encodeURIComponent(target.athleteEmail)}`, label: t('Review the workout') }
        : { to: `/planning/athlete-view?athleteId=${id}`, label: t('Review the workout') };
    case 'low_compliance':
      // The lowest-scored run of the week opens, where the plan meets what was run; without it (older backend) the
      // athlete. 2026-12-25: the row opened the athlete's workouts and the coach could not tell what to look at.
      if (target?.activityId && target.athleteEmail) {
        return { to: `/workout/${encodeURIComponent(target.activityId)}`, label: t('Session details'), state: { athleteEmail: target.athleteEmail, source: 'coach-inbox' } };
      }
      return { to: `/planning/athlete-view?athleteId=${id}`, label: t('Open') };
    case 'feedback_note':
      // The run page shows the athlete's feedback card; without the run (older backend) the athlete.
      return target?.activityId && target.athleteEmail
        ? { to: `/workout/${encodeURIComponent(target.activityId)}`, label: t('Session details'), state: { athleteEmail: target.athleteEmail, source: 'coach-inbox' } }
        : { to: `/planning/athlete-view?athleteId=${id}`, label: t('Session details') };
    case 'health_review':
      // The health declarations screen opens that athlete's row, with the certificate and "Approved".
      return { to: `/planning/health-declarations?athleteId=${id}`, label: t('To approve') };
    case 'delivery_failed':
      return { to: `/planning/assignments?athleteId=${id}&view=list`, label: t('Resend') };
    case 'unsent_workouts':
      // The board, on that athlete, where the drafts are sent to Garmin.
      return { to: `/planning/assignments?athleteId=${id}`, label: t('Send to the watch') };
    case 'no_upcoming_plan':
      return { to: `/planning/assignments?athleteId=${id}`, label: t('Schedule') };
    case 'pain_reported':
      // The athlete page opens on the board with the pain card (body map, note) in view.
      return { to: `/planning/athlete-view?athleteId=${id}&focus=pain`, label: t('See the pain report') };
    case 'away_conflict':
      // The board, on that athlete, where the workouts move off the away days.
      return { to: `/planning/assignments?athleteId=${id}`, label: t('Move the workouts') };
    case 'race_to_approve':
      // The athlete page opens the suggested race itself, with "Confirm race"; confirming returns to where the coach came from.
      return { to: `/planning/athlete-view?athleteId=${id}&focus=race`, label: t('Approve the race') };
    case 'history_imported':
      // The athlete page opens on the previous weeks with only the imported runs, their count and days on top: the
      // coach could not tell which runs the import added (2026-12-15).
      return { to: `/planning/athlete-view?athleteId=${id}&focus=imported`, label: t('The imported runs') };
    case 'history_missing':
      // The athlete page opens the past-runs window, where the coach sends the request (or imports the file).
      return { to: `/planning/athlete-view?athleteId=${id}&focus=history`, label: t('Ask for past runs') };
    case 'intake_submitted':
      // The athlete page opens on the intake tab, with the answers and the flags.
      return { to: `/planning/athlete-view?athleteId=${id}&tab=intake`, label: t('Intake') };
    case 'race_soon':
      // The race workout and its race-day plan live on the board: with the race's day (newer backend) the board
      // opens on it with the race-day plan already open; without it, on that athlete.
      return /^\d{4}-\d{2}-\d{2}$/.test(target?.raceDate ?? '')
        ? { to: `/planning/assignments?athleteId=${id}&date=${target!.raceDate}&focus=race`, label: t('Open the race plan') }
        : { to: `/planning/assignments?athleteId=${id}`, label: t('Open the race plan') };
    case 'new_comment':
      return { to: getConversationLink(athleteId, target?.threadKey), label: t('Open the conversation') };
    case 'missed_key_session':
    case 'missed_workouts':
    case 'no_recent_run':
      // The athlete page lists the workouts with unread messages and opens the conversation itself.
      return { to: getConversationLink(athleteId), label: t('Open the conversation') };
    default:
      return { to: `/planning/athlete-view?athleteId=${id}`, label: t('Open') };
  }
}
