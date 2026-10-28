// Coach morning (direction A+): greeting and summary line, the pulse row and the inbox grouped by
// severity with one card per athlete. Pure, no React, so it runs under `node --test`.
// Severity rules: the taxonomy of the coach-morning spec (urgent / important / info).

import { getLang, t, tn } from '../i18n/i18n.ts';
import type { CoachDashboardResponse, CoachNeedsAttentionItem, CoachPulse, CoachPulseAthlete, CoachPulseWorkout, CoachUpcomingDay } from '../api/planning-contracts';
import type { CoachDayAthlete } from '../api/day-report-contracts';
import type { MetricProposalDto } from '../api/athlete-metrics';
import { daysBetween, toLocalIsoDay } from './coachGlass.ts';
import { getReasonUrgency } from './needsAttention.ts';
import type { InboxRow } from './coachInbox.ts';

// ---------------------------------------------------------------------------------------------
// Greeting

export type DayPart = 'morning' | 'afternoon' | 'evening';

/** Morning 04:00–11:59, afternoon 12:00–16:59, evening otherwise. */
export function getDayPart(now: Date): DayPart {
  const hour = now.getHours();
  if (hour >= 4 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 17) return 'afternoon';
  return 'evening';
}

/** "בוקר טוב, אופיר" (no name: "בוקר טוב"). */
export function formatGreeting(now: Date, firstName?: string | null): string {
  const name = firstName?.trim().split(/\s+/)[0] ?? '';
  const part = getDayPart(now);
  if (part === 'morning') return name ? t('Good morning, {name}', { name }) : t('Good morning');
  if (part === 'afternoon') return name ? t('Good afternoon, {name}', { name }) : t('Good afternoon');
  return name ? t('Good evening, {name}', { name }) : t('Good evening');
}

const HEBREW_UNITS = ['', 'א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ז', 'ח', 'ט'];
const HEBREW_TENS = ['', 'י', 'כ', 'ל'];

/** 1–30 in Hebrew numerals: 14 → "י״ד", 15 → "ט״ו", 20 → "כ׳". */
export function hebrewDayNumeral(day: number): string {
  if (!Number.isInteger(day) || day < 1 || day > 30) return String(day);
  let letters = day === 15 ? 'טו' : day === 16 ? 'טז' : HEBREW_TENS[Math.floor(day / 10)] + HEBREW_UNITS[day % 10];
  return letters.length === 1 ? `${letters}׳` : `${letters.slice(0, -1)}״${letters.slice(-1)}`;
}

/** "ראשון · 25 באוקטובר · י״ד בחשוון". English: "Sunday · 25 October · 14 Heshvan". */
export function formatMorningDate(now: Date): string {
  const hebrew = getLang() === 'he';
  const locale = hebrew ? 'he-IL' : 'en-GB';
  const weekday = new Intl.DateTimeFormat(locale, { weekday: 'long' }).format(now).replace(/^יום\s+/, '');
  const gregorian = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long' }).format(now);
  let jewish = '';
  try {
    const parts = new Intl.DateTimeFormat(hebrew ? 'he-u-ca-hebrew' : 'en-u-ca-hebrew', { day: 'numeric', month: 'long' }).formatToParts(now);
    jewish = parts
      .map((part) => (hebrew && part.type === 'day' ? hebrewDayNumeral(Number(part.value)) : part.value))
      .join('');
  } catch {
    jewish = '';
  }
  return [weekday, gregorian, jewish].filter(Boolean).join(' · ');
}

// ---------------------------------------------------------------------------------------------
// Severity

export type Severity = 'urgent' | 'important' | 'info';
export const SEVERITIES: readonly Severity[] = ['urgent', 'important', 'info'];
const SEVERITY_RANK: Record<Severity, number> = { urgent: 0, important: 1, info: 2 };

const DAY_KEYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const HOUR = 3_600_000;
/** An unanswered message turns urgent after this long. */
export const REPLY_URGENT_AFTER_HOURS = 12;
/** "No run in N days" turns important at this many days. */
export const NO_RUN_IMPORTANT_DAYS = 10;

/**
 * Facts the severity of a reason depends on: the workouts' dates (newer servers), else the server's raw
 * detail (English, day names), and the last run.
 */
export type SeverityFacts = {
  rawDetail?: string | null;
  workoutDates?: ReadonlyArray<string | null | undefined> | null;
  occurredAt?: string | null;
  lastRunDate?: string | null;
};

/** Days from today of each listed workout (0 = today), from the dates when sent, else from the English day names. */
function workoutDayOffsets(facts: SeverityFacts, now: Date): { has: (offset: number) => boolean } {
  const dates = (facts.workoutDates ?? []).filter((date): date is string => typeof date === 'string' && date.length >= 10);
  if (dates.length > 0) {
    const today = toLocalIsoDay(now);
    const offsets = new Set(dates.map((date) => daysBetween(today, date.slice(0, 10))));
    return { has: (offset) => offsets.has(offset) };
  }
  const weekdays = listedWeekdays(facts.rawDetail);
  return { has: (offset) => weekdays.has((now.getDay() + offset + 7) % 7) };
}

/** The weekdays the server's workout list names ("Sun Easy run, Tue Tempo" → Sun, Tue). */
function listedWeekdays(rawDetail: string | null | undefined): Set<number> {
  const days = new Set<number>();
  (rawDetail ?? '').split(', ').forEach((part) => {
    const index = DAY_KEYS.indexOf(part.trim().slice(0, 3));
    if (index >= 0 && /^[A-Z][a-z]{2} /.test(part.trim())) days.add(index);
  });
  return days;
}

/**
 * The tier of one reason now. Safety and what broke today are urgent; what needs an answer today
 * is important; the rest is for information (collapsed).
 */
export function getReasonSeverity(reason: string, facts: SeverityFacts = {}, now: Date = new Date()): Severity {
  const weekday = now.getDay();
  switch (reason) {
    case 'pain_reported':
    case 'health_review':
    case 'missed_key_session':
      return 'urgent';
    case 'delivery_failed': {
      const days = workoutDayOffsets(facts, now);
      return days.has(0) || days.has(1) ? 'urgent' : 'important';
    }
    case 'new_comment': {
      const at = facts.occurredAt ? Date.parse(facts.occurredAt) : NaN;
      return !Number.isNaN(at) && now.getTime() - at >= REPLY_URGENT_AFTER_HOURS * HOUR ? 'urgent' : 'important';
    }
    case 'away_conflict':
    case 'unsent_workouts':
      return workoutDayOffsets(facts, now).has(0) ? 'urgent' : 'important';
    case 'feedback_note':
    case 'workout_to_review':
    case 'test_run_requested':
    case 'race_to_approve':
    case 'missed_workouts':
    case 'race_soon':
    case 'load_spike':
      return 'important';
    case 'no_upcoming_plan':
      // From Thursday next week has to be planned.
      return weekday >= 4 ? 'important' : 'info';
    case 'no_recent_run': {
      const days = facts.lastRunDate ? daysBetween(facts.lastRunDate.slice(0, 10), toLocalIsoDay(now)) : null;
      const fromDetail = /No run in (\d+) days/.exec(facts.rawDetail ?? '');
      const count = days ?? (fromDetail ? Number(fromDetail[1]) : null);
      return count != null && count >= NO_RUN_IMPORTANT_DAYS ? 'important' : 'info';
    }
    default:
      return 'info';
  }
}

// ---------------------------------------------------------------------------------------------
// Grouped inbox

export type MorningItem =
  | { kind: 'attention'; key: string; severity: Severity; row: InboxRow; threadKey: string | null }
  | { kind: 'proposal'; key: string; severity: Severity; proposal: MetricProposalDto };

/** One athlete's card: the most severe item first, its primary action on the card. */
export type MorningCard = {
  key: string;
  athleteId: string;
  name: string;
  severity: Severity;
  items: MorningItem[];
  /** The primary item's time, for the order inside a tier. */
  occurredAt: string | null;
};

export type MorningGroups = Record<Severity, MorningCard[]>;

function timeOf(value: string | null | undefined): number | null {
  if (!value) return null;
  const time = Date.parse(value);
  return Number.isNaN(time) ? null : time;
}

function itemTime(item: MorningItem): string | null {
  return item.kind === 'attention' ? item.row.occurredAt : item.proposal.createdAt ?? null;
}

function itemUrgency(item: MorningItem): number {
  return getReasonUrgency(item.kind === 'attention' ? item.row.reason : 'race_to_approve');
}

/**
 * Open rows and pending proposals as one card per athlete, in three tiers. Inside a tier: urgent
 * cards oldest first (waiting longest), the others newest first; cards without a time last.
 */
export function groupMorningInbox(
  rows: ReadonlyArray<InboxRow>,
  needsAttention: ReadonlyArray<CoachNeedsAttentionItem> | null | undefined,
  proposals: ReadonlyArray<MetricProposalDto> = [],
  now: Date = new Date(),
): MorningGroups {
  const sources = new Map((needsAttention ?? []).map((athlete) => [athlete.athleteId, athlete]));
  const cards = new Map<string, MorningCard>();
  const cardFor = (athleteId: string, name: string) => {
    let card = cards.get(athleteId);
    if (!card) {
      card = { key: `card::${athleteId}`, athleteId, name, severity: 'info', items: [], occurredAt: null };
      cards.set(athleteId, card);
    }
    return card;
  };

  rows.filter((row) => !row.handled).forEach((row) => {
    const source = sources.get(row.athleteId);
    const raw = source?.attentionItems?.find((item) => (item?.reason ?? '').toLowerCase() === row.reason);
    const severity = getReasonSeverity(row.reason, { rawDetail: raw?.detail, workoutDates: raw?.workouts?.map((workout) => workout?.date), occurredAt: row.occurredAt, lastRunDate: source?.lastRunDate }, now);
    cardFor(row.athleteId, row.name).items.push({ kind: 'attention', key: row.key, severity, row, threadKey: raw?.threadKey?.trim() || null });
  });
  proposals.forEach((proposal) => {
    const name = proposal.athleteName?.trim() || t('Athlete');
    cardFor(proposal.athleteId, name).items.push({ kind: 'proposal', key: `proposal::${proposal.proposalId}`, severity: 'important', proposal });
  });

  const groups: MorningGroups = { urgent: [], important: [], info: [] };
  cards.forEach((card) => {
    card.items.sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] || itemUrgency(a) - itemUrgency(b));
    card.severity = card.items[0].severity;
    card.occurredAt = itemTime(card.items[0]);
    groups[card.severity].push(card);
  });
  SEVERITIES.forEach((severity) => {
    groups[severity].sort((left, right) => {
      const a = timeOf(left.occurredAt);
      const b = timeOf(right.occurredAt);
      if (a !== b) {
        if (a === null) return 1;
        if (b === null) return -1;
        return severity === 'urgent' ? a - b : b - a;
      }
      return itemUrgency(left.items[0]) - itemUrgency(right.items[0]) || left.name.localeCompare(right.name);
    });
  });
  return groups;
}

export function countCards(groups: MorningGroups): number {
  return groups.urgent.length + groups.important.length + groups.info.length;
}

/** "2 דחופים, 4 חשובים מחכים לך" or "הכול מטופל", then " · 13/18 רצו היום" when known. */
export function formatMorningSummary(groups: MorningGroups, ranToday?: { done: number; total: number } | null): string {
  const parts: string[] = [];
  if (groups.urgent.length) parts.push(tn(groups.urgent.length, '{count} urgent', '{count} urgent'));
  if (groups.important.length) parts.push(tn(groups.important.length, '{count} important', '{count} important'));
  const waiting = groups.urgent.length + groups.important.length;
  const head = parts.length
    ? t(waiting === 1 ? '{items} is waiting for you' : '{items} waiting for you', { items: parts.join(', ') })
    : groups.info.length
      ? tn(groups.info.length, '{count} for your information', '{count} for your information')
      : t('Everything is handled');
  const ran = ranToday && ranToday.total > 0 ? t('{done}/{total} ran today', { done: ranToday.done, total: ranToday.total }) : '';
  return ran ? `${head} · ${ran}` : head;
}

// ---------------------------------------------------------------------------------------------
// Pulse

export type PulseTileKey = 'mainPart' | 'key' | 'fast' | 'onTrack';

export type PulseTile = {
  key: PulseTileKey;
  label: string;
  /** The big number ("86%", "11"); null when there is nothing to measure yet. */
  value: string | null;
  /** After the big number ("/13"). */
  suffix?: string;
  /** The small line under the number (mobile). */
  sub: string;
  /** The extra words on desktop (names, rep counts). */
  subWide?: string;
  /** 0–1 for the thin meter, with `target` as its mark. */
  meter?: number;
  target?: number;
  /** "Too fast" over its alert line: a gold frame. */
  alert?: boolean;
  /** Tapping opens the athletes below target (only when there are any). */
  canOpen: boolean;
  /** The delta's direction vs the 4-week average, for the arrow's colour. */
  trend?: 'up' | 'down' | 'flat';
};

const pct = (value: number) => `${Math.round(value * 100)}%`;
export const FAST_ALERT_RATE = 0.1;
const FAST_ALERT_ATHLETES = 2;

function firstNames(athletes: ReadonlyArray<CoachPulseAthlete>, limit = 2): string {
  const names = athletes.map((athlete) => athlete.displayName.trim().split(/\s+/)[0]).filter(Boolean);
  const shown = names.slice(0, limit).join(', ');
  return names.length > limit ? `${shown} ${t('+{count} more', { count: names.length - limit })}` : shown;
}

/** The athletes under a tile, weakest first. */
export function getPulseAthletes(pulse: CoachPulse, key: PulseTileKey): CoachPulseAthlete[] {
  const athletes = pulse.athletes ?? [];
  switch (key) {
    case 'mainPart':
      return athletes.filter((athlete) => athlete.repsTotal > 0 && (athlete.mainPartCompliance ?? 1) < pulse.target);
    case 'key':
      return athletes.filter((athlete) => athlete.keyMissed > 0).sort((a, b) => b.keyMissed - a.keyMissed);
    case 'fast':
      return athletes
        .filter((athlete) => athlete.repsFast > 0)
        .sort((a, b) => b.repsFast / Math.max(1, b.repsTotal) - a.repsFast / Math.max(1, a.repsTotal) || b.repsFast - a.repsFast);
    case 'onTrack':
      return athletes.filter((athlete) => athlete.keyDue > 0 && !athlete.onTrack);
    default:
      return [];
  }
}

/** The 3 tiles of the phone, plus "on track" on a wide screen. */
export function buildPulseTiles(pulse: CoachPulse, { wide = false }: { wide?: boolean } = {}): PulseTile[] {
  const tiles: PulseTile[] = [];
  const noReps = !(pulse.repsTotal > 0) || pulse.mainPartCompliance == null;

  // 1 · main-part pace.
  if (noReps) {
    tiles.push({ key: 'mainPart', label: t('Main-part pace'), value: null, sub: t('No quality sessions yet'), canOpen: false });
  } else {
    const compliance = pulse.mainPartCompliance!;
    const baseline = pulse.mainPartComplianceBaseline;
    let sub = t('Target {percent}', { percent: pct(pulse.target) });
    let trend: PulseTile['trend'];
    if (baseline != null) {
      const delta = Math.round(compliance * 100) - Math.round(baseline * 100);
      trend = delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat';
      sub = delta === 0 ? t('Same as the 4 weeks before') : t('{arrow} {points} vs 4 weeks', { arrow: delta > 0 ? '▲' : '▼', points: Math.abs(delta) });
    }
    tiles.push({
      key: 'mainPart',
      label: t('Main-part pace'),
      value: pct(compliance),
      sub,
      subWide: t('{hit}/{total} reps', { hit: pulse.repsHit, total: pulse.repsTotal }),
      meter: compliance,
      target: pulse.target,
      trend,
      canOpen: getPulseAthletes(pulse, 'mainPart').length > 0,
    });
  }

  // 2 · key sessions done of due.
  const missed = Math.max(0, pulse.keyDue - pulse.keyDone);
  if (pulse.keyDue > 0) {
    const missedAthletes = getPulseAthletes(pulse, 'key');
    tiles.push({
      key: 'key',
      label: t('Key sessions'),
      value: String(pulse.keyDone),
      suffix: `/${pulse.keyDue}`,
      sub: missed > 0 ? tn(missed, '{count} not done', '{count} not done') : t('All done'),
      subWide: missed > 0 ? firstNames(missedAthletes) : undefined,
      meter: pulse.keyDone / pulse.keyDue,
      canOpen: missedAthletes.length > 0,
    });
  } else {
    tiles.push({
      key: 'key',
      label: t('Key sessions'),
      value: null,
      sub: pulse.keyPlanned > 0 ? tn(pulse.keyPlanned, '{count} planned this week', '{count} planned this week') : t('No key sessions this week'),
      canOpen: false,
    });
  }

  // 3 · too fast.
  if (noReps) {
    tiles.push({ key: 'fast', label: t('Too fast'), value: null, sub: t('No quality sessions yet'), canOpen: false });
  } else {
    const rate = pulse.fastRate ?? 0;
    const fastAthletes = getPulseAthletes(pulse, 'fast');
    tiles.push({
      key: 'fast',
      label: t('Too fast'),
      value: pct(rate),
      sub: pulse.fastAthleteCount > 0 ? tn(pulse.fastAthleteCount, '{count} athlete', '{count} athletes') : t('Nobody too fast'),
      subWide: fastAthletes.length ? firstNames(fastAthletes) : undefined,
      alert: rate > FAST_ALERT_RATE || pulse.fastAthleteCount > FAST_ALERT_ATHLETES,
      canOpen: fastAthletes.length > 0,
    });
  }

  // 4 · on track (desktop).
  if (wide) {
    const off = Math.max(0, pulse.trackedCount - pulse.onTrackCount);
    tiles.push(pulse.trackedCount > 0
      ? {
        key: 'onTrack',
        label: t('On track'),
        value: String(pulse.onTrackCount),
        suffix: `/${pulse.trackedCount}`,
        sub: off > 0 ? tn(off, '{count} off track', '{count} off track') : t('Everyone on track'),
        meter: pulse.onTrackCount / pulse.trackedCount,
        canOpen: off > 0,
      }
      : { key: 'onTrack', label: t('On track'), value: null, sub: t('No key sessions due yet'), canOpen: false });
  }
  return tiles;
}

/** One square per rep of a workout's main part: hit, too fast, too slow. */
export type RepSquare = 'hit' | 'fast' | 'slow';

export function getRepSquares(workout: Pick<CoachPulseWorkout, 'repsHit' | 'repsTotal' | 'repsFast'>): RepSquare[] {
  const total = workout.repsTotal ?? 0;
  if (total <= 0) return [];
  const hit = Math.min(total, Math.max(0, workout.repsHit ?? 0));
  const fast = Math.min(total - hit, Math.max(0, workout.repsFast ?? 0));
  return [
    ...Array<RepSquare>(hit).fill('hit'),
    ...Array<RepSquare>(fast).fill('fast'),
    ...Array<RepSquare>(total - hit - fast).fill('slow'),
  ];
}

/** "3 fast, 1 slow" / "all in range" / "not done" / "no step result". */
export function describePulseWorkout(workout: CoachPulseWorkout): string {
  const status = String(workout.executionStatus ?? '').toLowerCase();
  if (status === 'missed') return t('Not done');
  const total = workout.repsTotal ?? 0;
  if (total <= 0) return status === 'planned' || status === 'upcoming' ? t('Still to run') : t('No step result');
  const fast = Math.max(0, workout.repsFast ?? 0);
  const slow = Math.max(0, total - (workout.repsHit ?? 0) - fast);
  const parts: string[] = [];
  if (fast) parts.push(t('{count} fast', { count: fast }));
  if (slow) parts.push(t('{count} slow', { count: slow }));
  return parts.length ? parts.join(', ') : t('All in range');
}

/** The workout the sheet's "execution report" opens: the weakest one with reps, else the first missed. */
export function getWeakestWorkout(athlete: CoachPulseAthlete): CoachPulseWorkout | null {
  const withReps = athlete.workouts
    .filter((workout) => (workout.repsTotal ?? 0) > 0)
    .sort((a, b) => (a.repsHit ?? 0) / (a.repsTotal ?? 1) - (b.repsHit ?? 0) / (b.repsTotal ?? 1));
  return withReps[0] ?? athlete.workouts.find((workout) => String(workout.executionStatus).toLowerCase() === 'missed') ?? athlete.workouts[0] ?? null;
}

// ---------------------------------------------------------------------------------------------
// "Today" attendance grid: one avatar per athlete, problems first.

export type AttendanceState = 'missed' | 'partial' | 'completed' | 'planned' | 'unplanned' | 'rest';
const ATTENDANCE_ORDER: readonly AttendanceState[] = ['missed', 'partial', 'completed', 'planned', 'unplanned', 'rest'];

export function getAttendanceState(athlete: Pick<CoachDayAthlete, 'status' | 'unplannedRuns'>): AttendanceState {
  switch (athlete.status) {
    case 'missed':
    case 'partial':
    case 'completed':
      return athlete.status;
    case 'pending':
      return 'planned';
    default:
      return athlete.unplannedRuns?.length ? 'unplanned' : 'rest';
  }
}

/** Missed, partial, done, planned, unplanned, rest; by name inside each status. */
export function sortAttendance<T extends Pick<CoachDayAthlete, 'status' | 'unplannedRuns' | 'displayName'>>(athletes: readonly T[]): T[] {
  const rank = (athlete: T) => ATTENDANCE_ORDER.indexOf(getAttendanceState(athlete));
  return [...athletes].sort((a, b) => rank(a) - rank(b) || a.displayName.localeCompare(b.displayName, getLang()));
}

const formatKm = (value: number) => (value >= 10 ? Math.round(value).toString() : value.toFixed(1).replace(/\.0$/, ''));

/** The line under an avatar: compliance when done, else the km (planned, or run without a plan). */
export function describeAttendance(athlete: Pick<CoachDayAthlete, 'status' | 'unplannedRuns' | 'complianceScore' | 'plannedKm' | 'actualKm'>): string {
  const state = getAttendanceState(athlete);
  if ((state === 'completed' || state === 'partial') && athlete.complianceScore != null) {
    return `${Math.round(athlete.complianceScore * 100)}%`;
  }
  if (state === 'completed' || state === 'partial' || state === 'unplanned') {
    const run = state === 'unplanned' ? athlete.unplannedRuns.reduce((sum, item) => sum + (item.distanceKm ?? 0), 0) : athlete.actualKm;
    return run > 0 ? t('{km} km', { km: formatKm(run) }) : '';
  }
  if (state === 'rest') return t('Rest');
  return athlete.plannedKm > 0 ? t('{km} km', { km: formatKm(athlete.plannedKm) }) : '';
}

// ---------------------------------------------------------------------------------------------
// The team's week: two meters, one stacked bar and a trend sentence.

export type WeekSegmentKey = 'completed' | 'partial' | 'missed' | 'upcoming';
export type WeekSegment = { key: WeekSegmentKey; count: number; label: string };

export function buildWeekSegments(data: Pick<CoachDashboardResponse, 'completedCount' | 'doneCount' | 'partialCount' | 'missedCount' | 'upcomingCount'>): WeekSegment[] {
  const partial = data.partialCount ?? 0;
  const completed = data.completedCount ?? Math.max(0, (data.doneCount ?? 0) - partial);
  const missed = data.missedCount ?? 0;
  const upcoming = data.upcomingCount ?? 0;
  const segments: WeekSegment[] = [
    { key: 'completed', count: completed, label: t('{count} completed', { count: completed }) },
    { key: 'partial', count: partial, label: t('{count} partial', { count: partial }) },
    { key: 'missed', count: missed, label: t('{count} missed', { count: missed }) },
    { key: 'upcoming', count: upcoming, label: t('{count} expected', { count: upcoming }) },
  ];
  return segments.filter((segment) => segment.count > 0);
}

/** A change of under 3 points reads as "similar". */
export const TREND_STEADY_POINTS = 3;

function trendPart(label: string, current: number | null | undefined, previous: number | null | undefined): string | null {
  if (current == null || previous == null) return null;
  const now = Math.round(current * 100);
  const before = Math.round(previous * 100);
  if (Math.abs(now - before) < TREND_STEADY_POINTS) return t('{metric} similar to last week ({percent}%)', { metric: label, percent: now });
  return now > before
    ? t('{metric} rose from {from}% to {to}%', { metric: label, from: before, to: now })
    : t('{metric} fell from {from}% to {to}%', { metric: label, from: before, to: now });
}

/**
 * "Adherence rose from 84% to 90%; execution quality similar to last week (82%)". Ratios only: the km of
 * a week in progress cannot be compared with a whole week.
 */
export function describeWeekTrend(data: Pick<CoachDashboardResponse, 'teamAdherence' | 'teamCompliance' | 'previousWeek'>): string | null {
  const previous = data.previousWeek;
  if (!previous) return null;
  const parts = [
    trendPart(t('Adherence'), data.teamAdherence, previous.teamAdherence),
    trendPart(t('Execution quality'), data.teamCompliance, previous.teamCompliance),
  ].filter((part): part is string => part != null);
  return parts.length ? parts.join('; ') : null;
}

// ---------------------------------------------------------------------------------------------
// "What's next": 7 days from today, a count per day.

export type StripDay = {
  date: string;
  weekday: string;
  day: number;
  count: number;
  races: number;
  away: number;
  withoutPlan: number;
  isToday: boolean;
};

function addIsoDays(iso: string, delta: number): string {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + delta);
  return date.toISOString().slice(0, 10);
}

export function buildUpcomingStrip(upcoming: readonly CoachUpcomingDay[] | null | undefined, today: string, days = 7): StripDay[] {
  const byDate = new Map((upcoming ?? []).map((day) => [day.date, day]));
  const hebrew = getLang() === 'he';
  const weekday = new Intl.DateTimeFormat(hebrew ? 'he' : 'en', { weekday: hebrew ? 'narrow' : 'short', timeZone: 'UTC' });
  return Array.from({ length: days }, (_, index) => {
    const date = addIsoDays(today, index);
    const entry = byDate.get(date);
    const at = new Date(`${date}T00:00:00Z`);
    return {
      date,
      // Hebrew "narrow" already carries the geresh ("א׳"), like the athlete's week.
      weekday: weekday.format(at),
      day: at.getUTCDate(),
      count: entry?.items.length ?? 0,
      races: entry?.races?.length ?? 0,
      away: entry?.awayAthleteIds?.length ?? 0,
      withoutPlan: entry?.athletesWithoutPlan ?? 0,
      isToday: index === 0,
    };
  });
}
