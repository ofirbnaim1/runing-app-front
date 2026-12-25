// Coach home "Today" inbox (B5): one row per athlete × reason, most urgent first, newest first
// within a reason. Handled rows move to a muted "Show handled" list. Pure, no React, so it runs
// under `node --test`. Backend rules: docs/api-contract.md (B5) in the backend repo.

import { t, tk, tn } from '../i18n/i18n.ts';
import type { CoachAttentionItem, CoachAttentionRace, CoachUpcomingDay, CoachUpcomingItem } from '../api/planning-contracts';
import { daysBetween, formatMonthDay, toLocalIsoDay } from './coachGlass.ts';
import {
  formatAttentionReason,
  getAttentionLink,
  getAttentionReasonInfo,
  getReasonUrgency,
  type AttentionFacts,
  type AttentionLink,
  type AttentionReasonInfo,
} from './needsAttention.ts';

const DAY_KEYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_KEYS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dayWord = (day: string) => t('Day {day}', { day: t(day) });

/** "Sat 17 Oct" (the server's invariant-culture date) as "יום ש׳ 17.10". Unknown text is returned as is. */
function localizeDayAndDate(text: string): string {
  const match = /^(Sun|Mon|Tue|Wed|Thu|Fri|Sat) (\d{1,2}) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)$/.exec(text.trim());
  if (!match) return text;
  return `${dayWord(match[1])} ${match[2]}.${MONTH_KEYS.indexOf(match[3]) + 1}`;
}

/**
 * The backend writes the inbox detail line in English (CoachAttentionCalculator). Known patterns are
 * shown in the app's language; anything else (a run name, the athlete's own note) passes through.
 */
export function localizeAttentionDetail(detail: string | null): string | null {
  if (!detail) return detail;
  let text = detail.trim();
  let more = '';
  const moreMatch = / \+(\d+) more$/.exec(text);
  if (moreMatch) {
    more = ` ${t('+{count} more', { count: moreMatch[1] })}`;
    text = text.slice(0, moreMatch.index);
  }
  let m: RegExpExecArray | null;
  if ((m = /^Last planned (.+)$/.exec(text))) return t('Last planned {date}', { date: localizeDayAndDate(m[1]) }) + more;
  if ((m = /^Last run (.+)$/.exec(text))) return t('Last run {date}', { date: localizeDayAndDate(m[1]) }) + more;
  if ((m = /^No run in (\d+) days$/.exec(text))) return t('No run in {count} days', { count: m[1] }) + more;
  if ((m = /^(\d+)\/(\d+) done$/.exec(text))) return tn(Number(m[1]), '{done} of {due} done', '{done} of {due} done', { done: m[1], due: m[2] }) + more;
  if ((m = /^(\d+)% avg execution$/.exec(text))) return t('{percent}% average execution', { percent: m[1] }) + more;
  if ((m = /^([\d.]+) km in 7 days vs ([\d.]+) km\/wk avg$/.exec(text))) return t('{km} km in 7 days vs a {avg} km weekly average', { km: m[1], avg: m[2] }) + more;
  // race_soon: "10K Tel Aviv, Sun 18 Oct".
  if ((m = /^(.+), ((?:Sun|Mon|Tue|Wed|Thu|Fri|Sat) \d{1,2} [A-Z][a-z]{2})$/.exec(text))) return `${m[1]} · ${localizeDayAndDate(m[2])}` + more;
  // "Sun Easy run, Tue Tempo": day prefixes on each listed workout.
  const listed = text.split(', ').map((part) => {
    const day = /^(Sun|Mon|Tue|Wed|Thu|Fri|Sat) (.+)$/.exec(part);
    return day && DAY_KEYS.includes(day[1]) ? `${dayWord(day[1])} · ${day[2]}` : part;
  });
  return listed.join(', ') + more;
}

/** A race's day as the app writes it: "יום ו׳ 4.12". */
export function formatRaceDay(date: string): string {
  const day = new Date(`${date}T12:00:00`);
  if (Number.isNaN(day.getTime())) return date;
  return `${dayWord(DAY_KEYS[day.getDay()])} ${day.getDate()}.${day.getMonth() + 1}`;
}

/**
 * The tag of a race row: a new race, an edit of one the coach confirmed, or a deleted one. Null keeps the
 * reason's own label (an older backend without races or without `change`).
 */
export function raceRowLabel(reason: string, races: ReadonlyArray<CoachAttentionRace>): string | null {
  if (!races.length) return null;
  if (reason === 'goal_removed') {
    return races.length > 1 ? t('{count} races deleted', { count: races.length }) : t('Race deleted');
  }
  if (reason !== 'race_to_approve') return null;
  if (races.length > 1) return t('{count} races to approve', { count: races.length });
  if (races[0].change === 'updated') return t('Race updated, to approve');
  if (races[0].change === 'added') return t('New race to approve');
  return null;
}

const RACE_FIELD_LABELS: Record<string, string> = {
  title: tk('Race field: name'),
  date: tk('Race field: date'),
  distance: tk('Race field: distance'),
  goalTime: tk('Race field: goal time'),
  priority: tk('Race field: priority'),
  notes: tk('Notes updated'),
};

export type RaceChangeLine = { field: string; label: string; from: string | null; to: string | null };

/**
 * What the athlete changed in a race since the coach confirmed it, one line per field: "זמן יעד 3:10:00 ← 3:05:00".
 * Notes only say they changed (the text itself is in the race sheet). An empty value reads "—".
 */
export function describeRaceChanges(race: CoachAttentionRace): RaceChangeLine[] {
  if (race.change !== 'updated' || !Array.isArray(race.changes)) return [];
  const value = (field: string, raw: string | null | undefined): string | null => {
    const text = raw?.trim();
    if (!text) return null;
    if (field === 'date') return formatRaceDay(text);
    if (field === 'distance') return t('{distance} km', { distance: text });
    return text;
  };
  return race.changes.filter((change) => change?.field && RACE_FIELD_LABELS[change.field]).map((change) => change.field === 'notes'
    ? { field: 'notes', label: t('Notes updated'), from: null, to: null }
    : { field: change.field, label: t(RACE_FIELD_LABELS[change.field]), from: value(change.field, change.from), to: value(change.field, change.to) });
}

const MAX_LISTED_WORKOUTS = 3;

/** "INT·5×(1.5K+90s)@10K·~12.5KM" without the distance suffix. */
function shortWorkoutName(name: string): string {
  const bare = name.replace(/·~?\d+(?:\.\d+)?KM\+?$/i, '').trim();
  // The athlete's short name ends its total with K alone (·~13.9K, ·21K). Only a third part is a total: EASY·10K is the run itself.
  return bare.split('·').length >= 3 ? bare.replace(/·~?\d+(?:\.\d+)?K\+?$/, '').trim() : bare;
}

/** "היום", "אתמול", "מחר", else "יום ב׳". */
function relativeDay(date: string, now: Date): string {
  const diff = daysBetween(toLocalIsoDay(now), date);
  if (diff === 0) return t('Today');
  if (diff === -1) return t('Yesterday');
  if (diff === 1) return t('Tomorrow');
  return dayWord(DAY_KEYS[new Date(`${date}T12:00:00`).getDay()]);
}

/** "ביום ג׳", but "היום" / "אתמול" / "מחר" as they are. */
function onDay(date: string, now: Date): string {
  const diff = daysBetween(toLocalIsoDay(now), date);
  return diff != null && Math.abs(diff) <= 1 ? relativeDay(date, now) : t('on {day}', { day: relativeDay(date, now) });
}

function isoDayOrNull(value: unknown): string | null {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.trim()) ? value.trim() : null;
}

/**
 * The line under the reason tag, from the server's structured workouts: when + which workout, never the
 * tag again ("אתמול · INT·5×(1.5K+90s)@10K"). One workout per line. Null when the server sent none
 * (an older backend), so the English detail is localized instead.
 */
export function describeAttentionWorkouts(reason: string, item: Pick<CoachAttentionItem, 'workouts' | 'note' | 'count'>, now: Date = new Date()): string | null {
  const workouts = (Array.isArray(item.workouts) ? item.workouts : [])
    .filter((workout) => workout && textOrNull(workout.name))
    .map((workout) => ({ date: isoDayOrNull(workout.date), name: shortWorkoutName(workout.name.trim()) }));
  if (reason === 'pain_reported') {
    const note = textOrNull(item.note);
    if (note) return note;
    const run = workouts[0];
    if (!run) return null;
    return run.date ? `${t('After the run of {day}', { day: relativeDay(run.date, now) })} · ${run.name}` : run.name;
  }
  if (reason === 'feedback_note') {
    // "אתמול · <the athlete's words>": the note is the message itself.
    const note = textOrNull(item.note);
    const run = workouts[0];
    if (!note) return run ? (run.date ? `${relativeDay(run.date, now)} · ${run.name}` : run.name) : null;
    return run?.date ? `${relativeDay(run.date, now)} · ${note}` : note;
  }
  if (workouts.length === 0) return null;
  if (reason === 'workout_to_review') {
    const latest = workouts.reduce((last, workout) => ((workout.date ?? '') >= (last.date ?? '') ? workout : last));
    const count = typeof item.count === 'number' && item.count > 0 ? item.count : workouts.length;
    if (count > 1 && latest.date) return `${t('{count} runs · the latest {day}', { count, day: onDay(latest.date, now) })}\n${latest.name}`;
    return latest.date ? `${relativeDay(latest.date, now)} · ${latest.name}` : latest.name;
  }
  const when = (date: string) => {
    if (reason !== 'delivery_failed' && reason !== 'unsent_workouts') return relativeDay(date, now);
    const past = (daysBetween(toLocalIsoDay(now), date) ?? 0) < 0;
    return t(past ? 'Was planned for {day}' : 'Planned for {day}', { day: relativeDay(date, now) });
  };
  const lines = workouts.slice(0, MAX_LISTED_WORKOUTS).map((workout) => (workout.date ? `${when(workout.date)} · ${workout.name}` : workout.name));
  if (workouts.length > MAX_LISTED_WORKOUTS) lines.push(t('+{count} more', { count: workouts.length - MAX_LISTED_WORKOUTS }));
  return lines.join('\n');
}

/** One reason of one athlete, normalised. */
export type AttentionEntry = {
  reason: string;
  occurredAt: string | null;
  detail: string | null;
  handled: boolean;
  /** workout_to_review: the latest waiting workout and its linked run. */
  workoutId?: string | null;
  activityId?: string | null;
  /** workout_to_review: the day the latest waiting workout was run (yyyy-MM-dd). */
  runDate?: string | null;
  /** new_comment: the latest unread thread, so "reply" opens it. */
  threadKey?: string | null;
  /** race_to_approve: the races themselves, soonest first. */
  races?: ReadonlyArray<CoachAttentionRace>;
};

/** What the dashboard (`needsAttention[]`) and the roster (`athletes[]`, with `flags` as reasons) send. */
export type AttentionSource = {
  /** Unhandled reasons (the roster calls them `flags`). */
  reasons?: ReadonlyArray<string> | null;
  attentionItems?: ReadonlyArray<CoachAttentionItem> | null;
  handledReasons?: ReadonlyArray<string> | null;
};

function normalizeKey(reason: unknown): string {
  return typeof reason === 'string' ? reason.trim().toLowerCase() : '';
}

function textOrNull(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

/**
 * Every reason of an athlete, most urgent first, one entry per reason. `attentionItems` wins; a
 * reason only in `reasons` is open and one only in `handledReasons` is handled, so an older
 * backend (no items) still gives a list.
 */
export function readAttentionEntries(source: AttentionSource | null | undefined, now: Date = new Date()): AttentionEntry[] {
  const entries: AttentionEntry[] = [];
  const seen = new Set<string>();
  const add = (entry: AttentionEntry) => {
    if (!entry.reason || seen.has(entry.reason)) return;
    seen.add(entry.reason);
    entries.push(entry);
  };

  (Array.isArray(source?.attentionItems) ? source.attentionItems : []).forEach((item) => {
    if (!item || typeof item !== 'object') return;
    const workoutId = textOrNull(item.workoutId);
    const activityId = textOrNull(item.activityId);
    const threadKey = textOrNull(item.threadKey);
    const runDate = textOrNull(item.runDate);
    const reason = normalizeKey(item.reason);
    const races = Array.isArray(item.races) ? item.races.filter((race) => race?.eventId) : [];
    add({
      reason,
      occurredAt: textOrNull(item.occurredAt),
      detail: races.length
        ? (reason === 'goal_removed' ? races : races.slice(0, 1)).map((race) => `${race.title} · ${formatRaceDay(race.date)}`).join(', ')
        : describeAttentionWorkouts(reason, item, now) ?? localizeAttentionDetail(textOrNull(item.detail)),
      handled: item.handled === true,
      // "Workout to review" (the latest workout waiting for the coach) and "runs off target" (the lowest-scored one).
      ...(workoutId ? { workoutId } : {}),
      ...(activityId ? { activityId } : {}),
      ...(runDate && DATE_ONLY.test(runDate) ? { runDate } : {}),
      ...(threadKey ? { threadKey } : {}),
      ...(races.length ? { races } : {}),
    });
  });
  (Array.isArray(source?.reasons) ? source.reasons : []).forEach((reason) => {
    add({ reason: normalizeKey(reason), occurredAt: null, detail: null, handled: false });
  });
  (Array.isArray(source?.handledReasons) ? source.handledReasons : []).forEach((reason) => {
    add({ reason: normalizeKey(reason), occurredAt: null, detail: null, handled: true });
  });

  return entries
    .map((entry, index) => ({ entry, index }))
    .sort((a, b) => getReasonUrgency(a.entry.reason) - getReasonUrgency(b.entry.reason) || a.index - b.index)
    .map(({ entry }) => entry);
}

/** Handled reasons of an athlete, most urgent first. */
export function getHandledReasons(source: AttentionSource | null | undefined): string[] {
  return readAttentionEntries(source).filter((entry) => entry.handled).map((entry) => entry.reason);
}

// ---------------------------------------------------------------------------------------------
// Inbox rows

export type InboxAthlete = AttentionSource & AttentionFacts & {
  athleteId: string;
  displayName?: string | null;
  email?: string | null;
};

export type InboxRow = {
  /** athleteId + reason: stable across reloads. */
  key: string;
  athleteId: string;
  name: string;
  reason: string;
  /** The reason in words, with the number behind it when known: "2 missed workouts". */
  label: string;
  info: AttentionReasonInfo;
  detail: string | null;
  occurredAt: string | null;
  /** workout_to_review: the day the run was run, shown instead of when it was linked. */
  runDate: string | null;
  handled: boolean;
  /** Where the primary action goes (the action text is `info.action`). */
  link: AttentionLink;
  /** race_to_approve: each race on its own, soonest first; empty on an older backend. */
  races: ReadonlyArray<CoachAttentionRace>;
};

/** Local handled state by row key, applied on top of the server's (optimistic updates and undo). */
export type HandledOverrides = Readonly<Record<string, boolean>>;

/** A health declaration to approve, a key session to review and a race to approve close only when the coach acts on them, so "mark handled" is not offered for them. */
export function canMarkReasonHandled(reason: string | null | undefined): boolean {
  const key = normalizeKey(reason);
  return key !== 'health_review' && key !== 'workout_to_review' && key !== 'race_to_approve';
}

/** The backend sends no text for it, so the row says what is waiting. */
function defaultDetail(reason: string): string | null {
  return reason === 'health_review' ? t('A "yes" answer in the medical questionnaire') : null;
}

export function inboxKey(athleteId: string, reason: string): string {
  return `${athleteId}::${normalizeKey(reason)}`;
}

function occurredAtTime(value: string | null): number | null {
  if (!value) return null;
  const time = Date.parse(value);
  return Number.isNaN(time) ? null : time;
}

/** Most urgent reason first, then the newest event (rows without a time last), then by name. */
export function compareInboxRows(left: InboxRow, right: InboxRow): number {
  const urgency = getReasonUrgency(left.reason) - getReasonUrgency(right.reason);
  if (urgency !== 0) return urgency;
  const a = occurredAtTime(left.occurredAt);
  const b = occurredAtTime(right.occurredAt);
  if (a !== b) {
    if (a === null) return 1;
    if (b === null) return -1;
    return b - a;
  }
  return left.name.localeCompare(right.name) || left.athleteId.localeCompare(right.athleteId);
}

/** Every row (open and handled), sorted. `overrides` replaces the server's handled flag per row. */
export function buildInboxRows(athletes: ReadonlyArray<InboxAthlete> | null | undefined, overrides: HandledOverrides = {}, now: Date = new Date()): InboxRow[] {
  const rows: InboxRow[] = [];
  (athletes ?? []).forEach((athlete) => {
    if (!athlete?.athleteId) return;
    const name = athlete.displayName?.trim() || t('Athlete');
    readAttentionEntries(athlete, now).forEach((entry) => {
      const key = inboxKey(athlete.athleteId, entry.reason);
      rows.push({
        key,
        athleteId: athlete.athleteId,
        name,
        reason: entry.reason,
        label: raceRowLabel(entry.reason, entry.races ?? []) ?? formatAttentionReason(entry.reason, athlete),
        info: getAttentionReasonInfo(entry.reason),
        detail: entry.detail ?? defaultDetail(entry.reason),
        races: entry.races ?? [],
        occurredAt: entry.occurredAt,
        runDate: entry.runDate ?? null,
        handled: typeof overrides[key] === 'boolean' ? overrides[key] : entry.handled,
        link: getAttentionLink(entry.reason, athlete.athleteId, { workoutId: entry.workoutId, activityId: entry.activityId, athleteEmail: athlete.email, threadKey: entry.threadKey, raceDate: entry.date }),
      });
    });
  });
  return rows.sort(compareInboxRows);
}

/** The list without a race the coach just approved or deleted; with its last race the reason goes too. */
export function withoutRace<T extends InboxAthlete>(athletes: ReadonlyArray<T>, athleteId: string, eventId: string): T[] {
  return athletes.flatMap((athlete) => {
    if (athlete.athleteId !== athleteId) return [athlete];
    const items = (athlete.attentionItems ?? []).flatMap((item) => {
      if (item.reason !== 'race_to_approve') return [item];
      const races = (item.races ?? []).filter((race) => race.eventId !== eventId);
      return races.length ? [{ ...item, races }] : [];
    });
    const raceLeft = items.some((item) => item.reason === 'race_to_approve');
    const reasons = (athlete.reasons ?? []).filter((reason) => raceLeft || reason !== 'race_to_approve');
    return items.length || reasons.length ? [{ ...athlete, attentionItems: items, reasons }] : [];
  });
}

export function splitInbox(rows: ReadonlyArray<InboxRow>): { open: InboxRow[]; handled: InboxRow[] } {
  return {
    open: rows.filter((row) => !row.handled),
    handled: rows.filter((row) => row.handled),
  };
}

/** Athletes with at least one open row. */
export function countAthletesWithOpenRows(rows: ReadonlyArray<InboxRow>): number {
  return new Set(rows.filter((row) => !row.handled).map((row) => row.athleteId)).size;
}

/** "Marked handled: Dana · Reported pain" */
export function describeHandledToast(row: Pick<InboxRow, 'name' | 'label'>): string {
  return t('Marked handled: {name} · {label}', { name: row.name, label: row.label });
}

// ---------------------------------------------------------------------------------------------
// Relative time

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

function daysAgoLabel(days: number, iso: string): string {
  if (days <= 0) return t('Today');
  if (days === 1) return t('Yesterday');
  if (days < 7) return tn(days, '{count} day ago', '{count} days ago');
  return formatMonthDay(iso);
}

/**
 * "Just now", "12 min ago", "3 h ago", "Yesterday", "3 days ago", else "Oct 6". A date without
 * a time counts in local days ("Today"). Null when there is no usable time.
 */
/** The row's time: a key session to review shows the day it was run ("Ran on 25.11"), not when it was linked. */
export function formatInboxRowTime(row: Pick<InboxRow, 'reason' | 'occurredAt' | 'runDate'>, now: Date = new Date()): string | null {
  if (row.reason === 'workout_to_review' && row.runDate && DATE_ONLY.test(row.runDate)) {
    const [, month, day] = row.runDate.split('-').map(Number);
    return t('Ran on {date}', { date: `${day}.${month}` });
  }
  return formatRelativeTime(row.occurredAt, now);
}

export function formatRelativeTime(occurredAt: string | null | undefined, now: Date = new Date()): string | null {
  const value = (occurredAt ?? '').trim();
  if (!value) return null;
  const todayIso = toLocalIsoDay(now);

  if (DATE_ONLY.test(value)) {
    const days = daysBetween(value, todayIso);
    if (days === null) return null;
    return days < 0 ? formatMonthDay(value) : daysAgoLabel(days, value);
  }

  const time = Date.parse(value);
  if (Number.isNaN(time)) return null;
  const eventIso = toLocalIsoDay(new Date(time));
  const elapsed = now.getTime() - time;
  if (elapsed < -5 * MINUTE) return formatMonthDay(eventIso);
  if (elapsed < MINUTE) return t('Just now');
  if (elapsed < HOUR) return tn(Math.floor(elapsed / MINUTE), '{count} min ago', '{count} min ago');
  if (elapsed < 24 * HOUR) return tn(Math.floor(elapsed / HOUR), '{count} h ago', '{count} h ago');
  const days = daysBetween(eventIso, todayIso);
  return days === null ? null : daysAgoLabel(Math.max(1, days), eventIso);
}

// ---------------------------------------------------------------------------------------------
// Empty state: what is coming up next

const NOT_UPCOMING = new Set(['completed', 'partial', 'missed', 'cancelled', 'unplanned']);

/** The next sessions still to run (today's done ones left out), at most `limit`. */
export function getNextSessions(days: ReadonlyArray<CoachUpcomingDay> | null | undefined, limit = 3): CoachUpcomingItem[] {
  const items = (days ?? []).flatMap((day) => (Array.isArray(day?.items) ? day.items : [])
    .map((item) => ({ ...item, scheduledDate: item.scheduledDate || day.date })));
  return items
    .filter((item) => !NOT_UPCOMING.has(normalizeKey(item.executionStatus)))
    .sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate))
    .slice(0, Math.max(0, limit));
}
