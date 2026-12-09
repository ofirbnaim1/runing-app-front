// Pure helpers of the coach Athletes screen on the phone: the weekly ring (to date, expected tick, behind /
// over / no target / early week / taper / paused), the pulse labels shared with Home, the sections and the
// phone sort. No React, so they run under `node --test`. Backend: GET /api/coach/roster (asOfDate and the
// to-date / history / coachStatus / targetUnit / nextRace fields of each athlete).

import type { CoachAthleteStatus, CoachRosterNextRace, CoachSettableStatus, WeeklyTargetUnit } from '../api/planning-contracts';
import { ltr, t, tk, tn } from '../i18n/i18n.ts';
import { daysBetween, type RosterRow, type TileStats } from './coachGlass.ts';

export type { TileStats };
export type TileRow = RosterRow;

/** Behind = done below the expected-to-date amount by more than this share. */
export const BEHIND_TOLERANCE = 0.1;
/** A race this many days ahead (or fewer) makes a low week expected: the taper. */
export const TAPER_DAYS = 7;
/** "Last run N days ago" turns muted from this many days. */
export const STALE_RUN_DAYS = 5;

export const COACH_SETTABLE_STATUSES: readonly CoachSettableStatus[] = ['injured', 'limited', 'sick', 'vacation'];

const STATUS_LABELS: Readonly<Record<CoachAthleteStatus, string>> = {
  injured: tk('Injured'),
  limited: tk('Limited'),
  sick: tk('Ill'),
  vacation: tk('Vacation'),
  away: tk('Away'),
};

export function statusLabel(status: CoachAthleteStatus): string {
  return t(STATUS_LABELS[status] ?? status);
}

// ---------------------------------------------------------------------------------------------
// Ring

/**
 * `track` purple, `behind` amber, `early` neutral (Sunday / Monday: too soon to judge), `taper` a race is
 * close so a low week is fine, `paused` coach status or away, `none` no target (dashed ring).
 */
export type RingTone = 'track' | 'behind' | 'early' | 'taper' | 'paused' | 'none';

export type RingState = {
  unit: WeeklyTargetUnit;
  done: number;
  target: number | null;
  /** done / target, 0-1 (the full arc once reached). */
  progress: number;
  /** Share above the target (0.09 = "+9%"), 0 when not over. */
  over: number;
  /** Where the done amount should be by now, 0-1; null without a target. */
  expected: number | null;
  tone: RingTone;
  /** "34" / "120′" in the middle; `targetText` under it ("/ 40 ק"מ"). */
  valueText: string;
  targetText: string;
  /** The whole "34 / 40 ק"מ" on one line (the list row, the desktop roster), the numbers isolated LTR; '' without a target. */
  fractionText: string;
  /** "/40" under the value inside the tile ring; '' without a target. */
  targetShort: string;
  /** "+9%" when over, else ''. */
  overText: string;
};

const roundKm = (value: number) => (value >= 10 ? Math.round(value) : Math.round(value * 10) / 10);

function finite(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** Days of the week already counted (1 = Sunday only ... 7 = the whole week). */
export function daysIntoWeek(weekStart: string, asOfDate: string | null | undefined): number {
  const days = asOfDate ? daysBetween(weekStart, asOfDate) : null;
  if (days === null) return 7;
  return Math.min(7, Math.max(1, days + 1));
}

export function daysUntil(dateIso: string | null | undefined, todayIso: string): number | null {
  return dateIso ? daysBetween(todayIso, dateIso) : null;
}

/** The race is in this week's taper window (today counts). */
export function isTaperWeek(race: CoachRosterNextRace | null | undefined, todayIso: string): boolean {
  const days = daysUntil(race?.date, todayIso);
  return days !== null && days >= 0 && days <= TAPER_DAYS;
}

/**
 * The weekly ring. km: the coach's target (else the km on the board); minutes: weeklyTargetMinutes. The
 * expected tick follows the plan to date (else the share of days gone by). Amber only when behind the tick
 * by more than 10%, never on Sunday / Monday, in a taper week, or while paused.
 */
export function buildRing(row: TileRow, { weekStart, asOfDate, todayIso }: { weekStart: string; asOfDate: string | null | undefined; todayIso: string }): RingState {
  const { tile } = row;
  const minutes = tile.targetUnit === 'minutes';
  const done = minutes ? Math.max(0, tile.weekDurationMinutes ?? 0) : Math.max(0, row.weekDistanceKm ?? 0);
  const rawTarget = minutes
    ? tile.weeklyTargetMinutes
    : finite(row.weekTargetKm) && row.weekTargetKm > 0 ? row.weekTargetKm : tile.plannedWeekKm;
  const target = finite(rawTarget) && rawTarget > 0 ? rawTarget : null;

  const plannedWeek = minutes ? tile.plannedWeekMinutes : tile.plannedWeekKm;
  const plannedToDate = minutes ? tile.plannedToDateMinutes : tile.plannedToDateKm;
  const days = daysIntoWeek(weekStart, asOfDate);
  const expected = target === null ? null
    : finite(plannedWeek) && plannedWeek > 0 && finite(plannedToDate) ? Math.min(1, Math.max(0, plannedToDate / plannedWeek))
    : days / 7;

  const progress = target === null ? 0 : Math.min(1, done / target);
  const over = target !== null && done > target ? done / target - 1 : 0;
  const behind = target !== null && expected !== null && expected > 0 && done < expected * target * (1 - BEHIND_TOLERANCE);

  let tone: RingTone;
  if (tile.coachStatus) tone = 'paused';
  else if (target === null) tone = 'none';
  else if (behind && isTaperWeek(tile.nextRace, todayIso)) tone = 'taper';
  else if (behind && days <= 2) tone = 'early';
  else tone = behind ? 'behind' : 'track';

  const valueText = minutes ? `${Math.round(done)}m` : String(roundKm(done));
  // The "/ 40" and "9.5 / 40" runs are isolated left-to-right: in a Hebrew line the bidi algorithm
  // otherwise flips them to "40 / 9.5" and the coach reads the target out of the done amount (2026-12-09).
  const targetText = target === null
    ? t('No target')
    : minutes ? ltr(`/ ${Math.round(target)}m`) : t('{value} km', { value: ltr(`/ ${roundKm(target)}`) });
  const fractionText = target === null
    ? ''
    : minutes ? ltr(`${Math.round(done)} / ${Math.round(target)}m`) : t('{value} km', { value: ltr(`${valueText} / ${roundKm(target)}`) });
  const targetShort = target === null ? '' : `/${minutes ? Math.round(target) : roundKm(target)}`;
  const overPercent = Math.round(over * 100);
  return { unit: minutes ? 'minutes' : 'km', done, target, progress, over, expected, tone, valueText, targetText, fractionText, targetShort, overText: overPercent > 0 ? `+${overPercent}%` : '' };
}

// ---------------------------------------------------------------------------------------------
// Labels (the same wording as the Home pulse)

/** "Done 4/5", "Done —" while nothing is due. */
export function doneLabel(row: RosterRow): string {
  return finite(row.dueCount) && row.dueCount > 0
    ? t('Done {done}/{due}', { done: row.doneCount ?? 0, due: row.dueCount })
    : t('Done —');
}

/** "Pace in range 82%", "Pace in range —" without a scored run. */
export function paceLabel(row: RosterRow): string {
  return finite(row.weekCompliance)
    ? t('Pace in range {percent}', { percent: `${Math.round(row.weekCompliance * 100)}%` })
    : t('Pace in range —');
}

/** "Last run today / yesterday / N days ago"; `stale` from STALE_RUN_DAYS. */
export function lastRunLabel(lastRunDate: string | null | undefined, todayIso: string): { text: string; stale: boolean } {
  const days = lastRunDate ? daysBetween(lastRunDate, todayIso) : null;
  if (days === null) return { text: t('No runs yet'), stale: true };
  if (days <= 0) return { text: t('Last run today'), stale: false };
  if (days === 1) return { text: t('Last run yesterday'), stale: false };
  return { text: tn(days, 'Last run {count} day ago', 'Last run {count} days ago'), stale: days >= STALE_RUN_DAYS };
}

/** The value half of the peek's "done" tile: "3 of 5", or a dash without due workouts. */
export function doneValue(row: RosterRow): string {
  return finite(row.dueCount) && row.dueCount > 0 ? t('{done} of {due}', { done: row.doneCount ?? 0, due: row.dueCount }) : '—';
}

/** The value half of the peek's pace tile: "82%", or a dash without a scored run. */
export function paceValue(row: RosterRow): string {
  return finite(row.weekCompliance) ? `${Math.round(row.weekCompliance * 100)}%` : '—';
}

/** The value half of the last-run tile ("today" / "yesterday" / "3 days ago" / "No runs yet"); `stale` as lastRunLabel. */
export function lastRunValue(lastRunDate: string | null | undefined, todayIso: string): { text: string; stale: boolean } {
  const days = lastRunDate ? daysBetween(lastRunDate, todayIso) : null;
  if (days === null) return { text: t('No runs yet'), stale: true };
  if (days <= 0) return { text: t('today'), stale: false };
  if (days === 1) return { text: t('yesterday'), stale: false };
  return { text: tn(days, '{count} day ago', '{count} days ago'), stale: days >= STALE_RUN_DAYS };
}

/** "10K in 3 days" / "10K today" / "10K tomorrow"; null when no race is ahead. */
export function raceLabel(race: CoachRosterNextRace | null | undefined, todayIso: string): string | null {
  const days = daysUntil(race?.date, todayIso);
  if (!race || days === null || days < 0) return null;
  const title = race.title?.trim() || t('Race');
  if (days === 0) return t('{race} today', { race: title });
  if (days === 1) return t('{race} tomorrow', { race: title });
  return tn(days, '{race} in {count} day', '{race} in {count} days', { race: title });
}

/** "Injured until 3.11" / "Away until 3.11" / "Sick". */
export function pausedLabel(tile: TileStats): string | null {
  if (!tile.coachStatus) return null;
  const label = statusLabel(tile.coachStatus);
  const match = /^\d{4}-(\d{2})-(\d{2})/.exec(tile.coachStatusUntil ?? '');
  return match ? t('{status} until {date}', { status: label, date: `${Number(match[2])}.${Number(match[1])}` }) : label;
}

// ---------------------------------------------------------------------------------------------
// Trend (peek only)

export type Trend = {
  /** This week to date minus last week at the same weekday, in the ring unit; null without data. */
  delta: number | null;
  text: string;
  /** The 4 weeks before plus this week to date (last bar), oldest first, in the ring unit. */
  bars: Array<{ weekStart: string; value: number; current: boolean }>;
};

export function buildTrend(row: TileRow, weekStart: string): Trend {
  const minutes = row.tile.targetUnit === 'minutes';
  const now = minutes ? row.tile.weekDurationMinutes ?? 0 : row.weekDistanceKm ?? 0;
  const before = minutes ? row.tile.prevWeekToDateMinutes : row.tile.prevWeekToDateKm;
  const delta = finite(before) ? (minutes ? Math.round(now - before) : Math.round((now - before) * 10) / 10) : null;
  let text: string;
  if (delta === null) text = t('No comparison with last week');
  else if (delta === 0) text = t('Same as last week at this point');
  else {
    const amount = minutes ? t('{value}m', { value: Math.abs(delta) }) : t('{value} km', { value: Math.abs(delta) });
    text = delta > 0
      ? t('{amount} more than last week at this point', { amount })
      : t('{amount} less than last week at this point', { amount });
  }
  const bars = row.tile.recentWeeks.map((week) => ({
    weekStart: week.weekStart,
    value: minutes ? week.durationMinutes : week.distanceKm,
    current: false,
  }));
  bars.push({ weekStart, value: now, current: true });
  return { delta, text, bars };
}

// ---------------------------------------------------------------------------------------------
// Sections and the phone sort

export type TileSection = 'attention' | 'onTrack' | 'paused' | 'noData';
export const TILE_SECTIONS: readonly TileSection[] = ['attention', 'onTrack', 'paused', 'noData'];

const SECTION_LABELS: Readonly<Record<TileSection, string>> = {
  attention: tk('Need attention'),
  onTrack: tk('On track'),
  paused: tk('On a break'),
  noData: tk('No data'),
};

export function sectionLabel(section: TileSection): string {
  return t(SECTION_LABELS[section]);
}

/** Paused first (its alarms are muted), then open reasons, then no data at all, else on track. */
export function tileSection(row: TileRow): TileSection {
  if (row.tile.coachStatus) return 'paused';
  if (row.flags.length > 0) return 'attention';
  const noRuns = !row.lastRunDate && !(row.weekDistanceKm ?? 0) && row.tile.recentWeeks.every((week) => !week.distanceKm);
  if (!row.hasStats || (noRuns && !(row.tile.plannedWeekKm ?? 0) && !(row.plannedCount ?? 0))) return 'noData';
  return 'onTrack';
}

/** Rows grouped in TILE_SECTIONS order (empty sections dropped), the order inside kept. */
export function groupTiles(rows: ReadonlyArray<TileRow>): Array<{ section: TileSection; rows: TileRow[] }> {
  return TILE_SECTIONS
    .map((section) => ({ section, rows: rows.filter((row) => tileSection(row) === section) }))
    .filter((group) => group.rows.length > 0);
}

// ---------------------------------------------------------------------------------------------
// Status sheet

export type StatusDraft = {
  status: CoachSettableStatus | '';
  until: string;
  unit: WeeklyTargetUnit;
  minutes: string;
};

export function toStatusDraft(tile: TileStats): StatusDraft {
  return {
    status: tile.coachStatusSource === 'coach' && tile.coachStatus && tile.coachStatus !== 'away' ? tile.coachStatus : '',
    until: tile.coachStatusSource === 'coach' ? tile.coachStatusUntil ?? '' : '',
    unit: tile.targetUnit,
    minutes: tile.weeklyTargetMinutes ? String(tile.weeklyTargetMinutes) : '',
  };
}

/** Quick end dates: in a week, in two weeks, in a month (today + N days). */
export function addDaysIso(iso: string, days: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return iso;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + days));
  return date.toISOString().slice(0, 10);
}

/** The request body, or an error (Hebrew via t) when the minutes are missing / out of range. */
export function validateStatusDraft(draft: StatusDraft, todayIso: string):
  { ok: true; body: { coachStatus: CoachSettableStatus | ''; coachStatusUntil: string | null; targetUnit: WeeklyTargetUnit; weeklyTargetMinutes: number | null } }
  | { ok: false; error: string } {
  let weeklyTargetMinutes: number | null = null;
  if (draft.unit === 'minutes') {
    const value = Number(draft.minutes.trim());
    if (!draft.minutes.trim() || !Number.isInteger(value) || value < 1 || value > 1500) {
      return { ok: false, error: t('Enter weekly minutes between 1 and 1500.') };
    }
    weeklyTargetMinutes = value;
  }
  const until = draft.status ? draft.until.trim() : '';
  if (until && until < todayIso) return { ok: false, error: t('The end date has already passed.') };
  return { ok: true, body: { coachStatus: draft.status, coachStatusUntil: until || null, targetUnit: draft.unit, weeklyTargetMinutes } };
}
