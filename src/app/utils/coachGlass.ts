import type { AthleteFeedbackDto, AthleteTrainingProfileDto, TrainingLoadWeekDto, WorkoutComplianceSummaryDto } from '../api/contracts';
import type { ExecutionStatus } from '../api/execution-status';
import type {
  AthleteWeeklySummaryResponse,
  CoachAthleteStatus,
  CoachRosterAthlete,
  CoachRosterHistoryWeek,
  CoachRosterNextRace,
  CoachRosterNextWorkout,
  CoachRosterWeekDay,
  WeeklyTargetUnit,
  UpdateAthleteHrZonesRequest,
  WeeklySummaryActivityItem,
  WeeklySummaryPlannedItem,
} from '../api/planning-contracts';
import { getLocale, t, tk, tn } from '../i18n/i18n.ts';
import { compareAttention, getAttentionReasonInfo, sortReasonsByUrgency } from './needsAttention.ts';

// Pure helpers for the Glass coach screens (Hub, Athletes roster, Athlete view): week navigation,
// roster join / filter / sort, the coach HR zone editor and the training-load bars. No React, so
// they run under `node --test`. Backend rules: docs/api-contract.md (D3, D5) in the backend repo.

// ---------------------------------------------------------------------------------------------
// Errors

/** 404 / 501: the endpoint is not deployed yet (or the athlete is out of scope). Render a neutral state. */
export function isEndpointUnavailable(error: unknown): boolean {
  const status = (error as { response?: { status?: unknown } } | null)?.response?.status;
  return status === 404 || status === 501;
}

// ---------------------------------------------------------------------------------------------
// Weeks (Sunday first). Dates are ISO yyyy-MM-dd strings; arithmetic runs in UTC so the result
// never depends on the browser time zone.

const WEEKDAYS = [tk('Sun'), tk('Mon'), tk('Tue'), tk('Wed'), tk('Thu'), tk('Fri'), tk('Sat')] as const;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

function parseIsoDate(iso: string | null | undefined): Date | null {
  const match = ISO_DATE.exec((iso ?? '').trim().slice(0, 10));
  if (!match) return null;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return Number.isNaN(date.getTime()) ? null : date;
}

function formatUtcIso(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
}

/** The device's local calendar day as yyyy-MM-dd. */
export function toLocalIsoDay(date: Date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function shiftIsoDate(iso: string, days: number): string {
  const date = parseIsoDate(iso);
  if (!date) return iso;
  date.setUTCDate(date.getUTCDate() + days);
  return formatUtcIso(date);
}

/** Sunday of the week that contains `iso`. */
export function getWeekStart(iso: string): string {
  const date = parseIsoDate(iso);
  if (!date) return iso;
  date.setUTCDate(date.getUTCDate() - date.getUTCDay());
  return formatUtcIso(date);
}

export function shiftWeek(weekStart: string, deltaWeeks: number): string {
  return shiftIsoDate(getWeekStart(weekStart), deltaWeeks * 7);
}

/** Next is allowed only up to the current week (future weeks have no data). */
export function canGoToNextWeek(weekStart: string, currentWeekStart: string): boolean {
  return getWeekStart(weekStart) < getWeekStart(currentWeekStart);
}

/** "Oct 11 – Oct 17" (or "Dec 28 – Jan 3, 2027" across a year). */
export function formatWeekRange(weekStart: string): string {
  const start = parseIsoDate(getWeekStart(weekStart));
  if (!start) return '';
  const end = new Date(start.getTime());
  end.setUTCDate(end.getUTCDate() + 6);
  const sameYear = start.getUTCFullYear() === end.getUTCFullYear();
  const options: Intl.DateTimeFormatOptions = sameYear
    ? { month: 'short', day: 'numeric', timeZone: 'UTC' }
    : { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' };
  const formatter = new Intl.DateTimeFormat(getLocale(), options);
  return `${formatter.format(start)} – ${formatter.format(end)}`;
}

/** "Mon 12" */
export function formatShortDay(iso: string): string {
  const date = parseIsoDate(iso);
  return date ? `${t(WEEKDAYS[date.getUTCDay()])} ${date.getUTCDate()}` : '';
}

/** "Oct 6" */
export function formatMonthDay(iso: string): string {
  const date = parseIsoDate(iso);
  return date
    ? new Intl.DateTimeFormat(getLocale(), { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(date)
    : '';
}

export function daysBetween(fromIso: string, toIso: string): number | null {
  const from = parseIsoDate(fromIso);
  const to = parseIsoDate(toIso);
  if (!from || !to) return null;
  return Math.round((to.getTime() - from.getTime()) / 86_400_000);
}

/** "Today", "Yesterday", "3 days ago", else "Oct 6". Null when there is no run. */
export function formatLastRun(lastRunDate: string | null | undefined, todayIso: string): string | null {
  if (!lastRunDate) return null;
  const days = daysBetween(lastRunDate, todayIso);
  if (days === null) return null;
  if (days <= 0) return t('Today');
  if (days === 1) return t('Yesterday');
  if (days < 7) return tn(days, '{count} day ago', '{count} days ago');
  return formatMonthDay(lastRunDate);
}

// ---------------------------------------------------------------------------------------------
// Numbers

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** 0–1 score -> whole percent, or null when there is no score. */
export function toCompliancePercent(score: number | null | undefined): number | null {
  return isFiniteNumber(score) ? Math.round(score * 100) : null;
}

export function formatCompliance(score: number | null | undefined): string | null {
  const percent = toCompliancePercent(score);
  return percent === null ? null : `${percent}%`;
}

/** Percent from a compliance summary: scorePercent, else score × 100. */
export function readCompliancePercent(compliance: WorkoutComplianceSummaryDto | null | undefined): number | null {
  if (!compliance) return null;
  if (isFiniteNumber(compliance.scorePercent)) return Math.round(compliance.scorePercent);
  return toCompliancePercent(compliance.score);
}

export type ScoreTone = 'actual' | 'partial' | 'missed';

/** Below 60% (backend low_compliance threshold) coral, below 80% (completed threshold) amber. */
export function getComplianceTone(score: number | null | undefined): ScoreTone | null {
  if (!isFiniteNumber(score)) return null;
  if (score < 0.6) return 'missed';
  if (score < 0.8) return 'partial';
  return 'actual';
}

export function formatKm(value: number | null | undefined, digits = 1): string | null {
  return isFiniteNumber(value) ? value.toFixed(digits) : null;
}

// ---------------------------------------------------------------------------------------------
// Attention reasons and Garmin status

// Labels, actions and the urgency order live in utils/needsAttention.

export function describeAttentionReason(reason: string): string {
  return getAttentionReasonInfo(reason).label;
}

export function getAttentionReasonTone(reason: string): 'missed' | 'partial' | 'planned' | 'neutral' {
  return getAttentionReasonInfo(reason).tone;
}

export type GarminBadge = { label: string; tone: 'actual' | 'partial' | 'neutral' };

export function describeGarminStatus(status: string | null | undefined): GarminBadge | null {
  switch ((status ?? '').trim().toLowerCase()) {
    case 'connected':
      return { label: t('Connected'), tone: 'actual' };
    case 'needs_reconnect':
      return { label: t('Reconnect'), tone: 'partial' };
    case 'not_connected':
      return { label: t('Not linked'), tone: 'neutral' };
    default:
      return null;
  }
}

// ---------------------------------------------------------------------------------------------
// Roster

export type RosterView = 'all' | 'attention' | 'paused';
/**
 * `attention` = needs attention first (most urgent reason, then most reasons), the default order.
 * `adherence` = done of due, `compliance` = execution (on target).
 */
export type RosterSortKey = 'attention' | 'name' | 'group' | 'vdot' | 'week' | 'adherence' | 'compliance' | 'lastRun';

export const DEFAULT_ROSTER_SORT: RosterSortKey = 'attention';

/** `label` is an English key: render it with t(label). */
export const ROSTER_SORT_OPTIONS: ReadonlyArray<{ value: RosterSortKey; label: string }> = [
  { value: 'attention', label: tk('Attention first') },
  { value: 'name', label: tk('Name') },
  { value: 'group', label: tk('Group') },
  { value: 'vdot', label: tk('VDOT') },
  { value: 'week', label: tk('This week') },
  { value: 'adherence', label: tk('Done') },
  { value: 'compliance', label: tk('On target') },
  { value: 'lastRun', label: tk('Last run') },
];
export type SortDirection = 'asc' | 'desc';

export type RosterSourceAthlete = {
  athleteId: string;
  displayName?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  email?: string | null;
};

export type RosterSourceGroup = {
  groupId: string;
  name: string;
  memberAthleteIds?: string[] | null;
  status?: string | null;
};

export type RosterRow = {
  athleteId: string;
  name: string;
  email: string;
  groupName: string;
  groupIds: string[];
  /** True when the D3 roster returned this athlete; otherwise the weekly columns are unknown. */
  hasStats: boolean;
  vdot: number | null;
  /** The peek's tiles: threshold and easy pace (s/km) and the easy HR band at 70% of max HR. */
  thresholdPaceSeconds: number | null;
  easyPaceSeconds: number | null;
  easyHrLow: number | null;
  easyHrHigh: number | null;
  weekDistanceKm: number | null;
  weekTargetKm: number | null;
  weekTargetProgress: number | null;
  /** Execution: how well the done runs hit their targets (0-1). */
  weekCompliance: number | null;
  /** Adherence: done / due (0-1), null while nothing is due. */
  weekAdherence: number | null;
  doneCount: number | null;
  plannedCount: number | null;
  missedCount: number | null;
  dueCount: number | null;
  lastRunDate: string | null;
  garminStatus: string | null;
  /** Open (unhandled) reasons. */
  flags: string[];
  /** B5: reasons the coach marked handled, most urgent first; never also in `flags`. */
  handledReasons: string[];
  /** B6: the week strip days, Sunday first; empty on an older backend. */
  weekDays: CoachRosterWeekDay[];
  /** The phone tiles and peek (utils/athleteTiles.ts). */
  tile: TileStats;
};

/** The roster numbers the phone screen reads; null / empty on an older backend. */
export type TileStats = {
  plannedWeekKm: number | null;
  plannedToDateKm: number | null;
  prevWeekToDateKm: number | null;
  weekDurationMinutes: number | null;
  plannedWeekMinutes: number | null;
  plannedToDateMinutes: number | null;
  prevWeekToDateMinutes: number | null;
  recentWeeks: CoachRosterHistoryWeek[];
  coachStatus: CoachAthleteStatus | null;
  coachStatusUntil: string | null;
  coachStatusSource: 'coach' | 'athlete' | null;
  targetUnit: WeeklyTargetUnit;
  weeklyTargetMinutes: number | null;
  nextRace: CoachRosterNextRace | null;
  nextWorkout: CoachRosterNextWorkout | null;
};

function readTileStats(stats: CoachRosterAthlete | undefined): TileStats {
  const minutes = stats?.targetUnit === 'minutes';
  return {
    plannedWeekKm: numberOrNull(stats?.plannedWeekKm),
    plannedToDateKm: numberOrNull(stats?.plannedToDateKm),
    prevWeekToDateKm: numberOrNull(stats?.prevWeekToDateKm),
    weekDurationMinutes: numberOrNull(stats?.weekDurationMinutes),
    plannedWeekMinutes: numberOrNull(stats?.plannedWeekMinutes),
    plannedToDateMinutes: numberOrNull(stats?.plannedToDateMinutes),
    prevWeekToDateMinutes: numberOrNull(stats?.prevWeekToDateMinutes),
    recentWeeks: Array.isArray(stats?.recentWeeks) ? stats.recentWeeks.filter((week) => week && typeof week.weekStart === 'string') : [],
    coachStatus: stats?.coachStatus || null,
    coachStatusUntil: stats?.coachStatusUntil || null,
    coachStatusSource: stats?.coachStatusSource || null,
    targetUnit: minutes ? 'minutes' : 'km',
    weeklyTargetMinutes: minutes ? numberOrNull(stats?.weeklyTargetMinutes) : null,
    nextRace: stats?.nextRace?.date ? stats.nextRace : null,
    nextWorkout: stats?.nextWorkout?.date ? stats.nextWorkout : null,
  };
}

export function athleteDisplayName(athlete: RosterSourceAthlete): string {
  return athlete.displayName?.trim()
    || `${athlete.firstName ?? ''} ${athlete.lastName ?? ''}`.trim()
    || athlete.email?.trim()
    || t('Athlete');
}

function numberOrNull(value: number | null | undefined): number | null {
  return isFiniteNumber(value) ? value : null;
}

/** Handled reasons from `handledReasons` and handled `attentionItems`; a reason still open wins. */
function readHandledReasons(stats: CoachRosterAthlete | undefined, flags: ReadonlyArray<string>): string[] {
  const open = new Set(sortReasonsByUrgency(flags));
  const fromItems = (Array.isArray(stats?.attentionItems) ? stats.attentionItems : [])
    .filter((item) => item?.handled === true)
    .map((item) => item.reason);
  const listed = Array.isArray(stats?.handledReasons) ? stats.handledReasons : [];
  return sortReasonsByUrgency([...listed, ...fromItems]).filter((reason) => !open.has(reason));
}

/**
 * Joins the athlete list (the source of truth for who is in the club, and what the edit dialog
 * needs) with the D3 roster stats. With no roster (endpoint not deployed), group membership comes
 * from the planning groups and every weekly column stays null, never a made-up 0.
 */
export function buildRosterRows(
  athletes: ReadonlyArray<RosterSourceAthlete>,
  roster: ReadonlyArray<CoachRosterAthlete> | null | undefined,
  groups: ReadonlyArray<RosterSourceGroup> = [],
): RosterRow[] {
  const statsById = new Map((roster ?? []).map((row) => [row.athleteId, row]));
  const activeGroups = [...groups]
    .filter((group) => group.status !== 'archived')
    .sort((a, b) => a.name.localeCompare(b.name));

  return athletes.map((athlete) => {
    const stats = statsById.get(athlete.athleteId);
    const fallbackGroups = activeGroups.filter((group) => (group.memberAthleteIds ?? []).includes(athlete.athleteId));
    const groupIds = stats?.groupIds?.length ? [...stats.groupIds] : fallbackGroups.map((group) => group.groupId);
    const groupName = stats?.groupName?.trim() || fallbackGroups[0]?.name.trim() || '';
    const flags = Array.isArray(stats?.flags) ? stats.flags.filter(Boolean) : [];

    return {
      athleteId: athlete.athleteId,
      name: athleteDisplayName(athlete),
      email: athlete.email?.trim() || stats?.email?.trim() || '',
      groupName,
      groupIds,
      hasStats: Boolean(stats),
      vdot: numberOrNull(stats?.vdot),
      thresholdPaceSeconds: numberOrNull(stats?.thresholdPaceSeconds),
      easyPaceSeconds: numberOrNull(stats?.easyPaceSeconds),
      easyHrLow: numberOrNull(stats?.easyHrLow),
      easyHrHigh: numberOrNull(stats?.easyHrHigh),
      weekDistanceKm: numberOrNull(stats?.weekDistanceKm),
      weekTargetKm: numberOrNull(stats?.weekTargetKm),
      weekTargetProgress: numberOrNull(stats?.weekTargetProgress),
      weekCompliance: numberOrNull(stats?.weekCompliance),
      weekAdherence: numberOrNull(stats?.weekAdherence),
      doneCount: numberOrNull(stats?.doneCount),
      plannedCount: numberOrNull(stats?.plannedCount),
      missedCount: numberOrNull(stats?.missedCount),
      dueCount: numberOrNull(stats?.dueCount),
      lastRunDate: stats?.lastRunDate || null,
      garminStatus: stats?.garminStatus || null,
      flags,
      handledReasons: readHandledReasons(stats, flags),
      weekDays: Array.isArray(stats?.weekDays) ? stats.weekDays.filter((day) => day && typeof day.date === 'string') : [],
      tile: readTileStats(stats),
    };
  });
}

export function filterRosterRows(
  rows: ReadonlyArray<RosterRow>,
  { search = '', view = 'all', groupId = '' }: { search?: string; view?: RosterView; groupId?: string },
): RosterRow[] {
  const query = search.trim().toLowerCase();
  return rows.filter((row) => {
    if (groupId && !row.groupIds.includes(groupId)) return false;
    if (view === 'attention' && row.flags.length === 0) return false;
    if (view === 'paused' && !row.tile.coachStatus) return false;
    if (query && !`${row.name} ${row.email} ${row.groupName}`.toLowerCase().includes(query)) return false;
    return true;
  });
}

function rosterSortValue(row: RosterRow, key: RosterSortKey): string | number | null {
  switch (key) {
    case 'name':
      return row.name.toLowerCase();
    case 'group':
      return row.groupName ? row.groupName.toLowerCase() : null;
    case 'vdot':
      return row.vdot;
    case 'week':
      return row.weekTargetProgress;
    case 'adherence':
      return row.weekAdherence;
    case 'compliance':
      return row.weekCompliance;
    case 'lastRun':
      return row.lastRunDate;
    default:
      return null;
  }
}

/**
 * Sorts a copy; rows without a value always go last, ties fall back to the name. `attention`
 * puts the most urgent reason first ('asc'); athletes without a reason stay last either way.
 */
export function sortRosterRows(rows: ReadonlyArray<RosterRow>, key: RosterSortKey, direction: SortDirection = 'asc'): RosterRow[] {
  const factor = direction === 'asc' ? 1 : -1;
  if (key === 'attention') {
    return [...rows].sort((left, right) => {
      if ((left.flags.length === 0) !== (right.flags.length === 0)) return left.flags.length === 0 ? 1 : -1;
      return compareAttention(left.flags, right.flags) * factor || left.name.localeCompare(right.name);
    });
  }
  return [...rows].sort((left, right) => {
    const a = rosterSortValue(left, key);
    const b = rosterSortValue(right, key);
    if (a === null && b !== null) return 1;
    if (b === null && a !== null) return -1;
    if (a !== null && b !== null && a !== b) {
      const compared = typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b));
      if (compared !== 0) return compared * factor;
    }
    return left.name.localeCompare(right.name);
  });
}

/** The column's first-click direction: numbers and dates high-first, text A–Z, most urgent first. */
export function defaultSortDirection(key: RosterSortKey): SortDirection {
  return key === 'name' || key === 'group' || key === 'attention' ? 'asc' : 'desc';
}

// ---------------------------------------------------------------------------------------------
// Coach HR zone editor (PUT /api/coach/athletes/{id}/hr-zones): exactly 5 zones, Z1 first, each
// lowBpm <= highBpm, lowBpm = previous highBpm + 1, every value 30-250.

export const ZONE_BPM_RANGE = { min: 30, max: 250 } as const;
export const ZONE_COUNT = 5;

export type ZoneEditorRow = { zone: number; low: string; high: string };
export type ZoneEditorValidation = {
  payload: UpdateAthleteHrZonesRequest | null;
  /** One message per row (index 0 = Z1), '' when the row is valid. */
  rowErrors: string[];
};

function bpmText(value: number | null | undefined): string {
  return isFiniteNumber(value) ? String(Math.round(value)) : '';
}

/** Prefill from the stored override, else the computed zones (open ends become empty inputs). */
export function toZoneEditorRows(profile: AthleteTrainingProfileDto | null | undefined): ZoneEditorRow[] {
  const custom = profile?.customZones?.zones;
  const computed = profile?.zones?.zones;
  const source = Array.isArray(custom) && custom.length > 0 ? custom : Array.isArray(computed) ? computed : [];
  return Array.from({ length: ZONE_COUNT }, (_, index) => {
    const zone = source.find((item) => item?.zone === index + 1) ?? source[index];
    return { zone: index + 1, low: bpmText(zone?.lowBpm), high: bpmText(zone?.highBpm) };
  });
}

function parseWholeBpm(raw: string): number | null {
  const text = raw.trim();
  return /^\d+$/.test(text) ? Number(text) : null;
}

/**
 * Updates one bound and keeps the zones contiguous: a new high moves the next zone's low to
 * high + 1, a new low moves the previous zone's high to low - 1.
 */
export function updateZoneEditorRow(rows: ReadonlyArray<ZoneEditorRow>, index: number, field: 'low' | 'high', value: string): ZoneEditorRow[] {
  const next = rows.map((row) => ({ ...row }));
  if (!next[index]) return next;
  next[index][field] = value;
  const parsed = parseWholeBpm(value);
  if (parsed !== null) {
    if (field === 'high' && next[index + 1]) next[index + 1].low = String(parsed + 1);
    if (field === 'low' && index > 0 && next[index - 1]) next[index - 1].high = String(parsed - 1);
  }
  return next;
}

export function validateZoneEditor(rows: ReadonlyArray<ZoneEditorRow>): ZoneEditorValidation {
  const rowErrors = Array.from({ length: ZONE_COUNT }, () => '');
  if (rows.length !== ZONE_COUNT) {
    return { payload: null, rowErrors: rowErrors.map(() => t('Exactly 5 zones are required.')) };
  }

  const values = rows.map((row) => ({ low: parseWholeBpm(row.low), high: parseWholeBpm(row.high) }));
  values.forEach((value, index) => {
    const label = `Z${index + 1}`;
    if (value.low === null || value.high === null) {
      rowErrors[index] = t('{label}: enter whole bpm values for both bounds.', { label });
      return;
    }
    if ([value.low, value.high].some((bpm) => bpm < ZONE_BPM_RANGE.min || bpm > ZONE_BPM_RANGE.max)) {
      rowErrors[index] = t('{label}: values must be between {min} and {max} bpm.', { label, min: ZONE_BPM_RANGE.min, max: ZONE_BPM_RANGE.max });
      return;
    }
    if (value.low > value.high) {
      rowErrors[index] = t('{label}: the low bound must not be above the high bound.', { label });
      return;
    }
    const previous = values[index - 1];
    if (index > 0 && previous?.high !== null && previous?.high !== undefined && value.low !== previous.high + 1) {
      rowErrors[index] = t('{label}: must start at {start} bpm (Z{prev} high + 1).', { label, start: previous.high + 1, prev: index });
    }
  });

  if (rowErrors.some(Boolean)) return { payload: null, rowErrors };
  return {
    payload: {
      zones: values.map((value, index) => ({ zone: index + 1, lowBpm: value.low as number, highBpm: value.high as number })),
    },
    rowErrors,
  };
}

const COACH_METHOD_LABEL: Record<string, string> = {
  custom: tk('Set by coach'),
  lthr: tk('From LTHR'),
  hrr: tk('Karvonen (heart-rate reserve)'),
  max_hr: tk('% of max HR'),
  estimated: tk('Estimated from age'),
  none: tk('Not available'),
};

export function describeCoachZoneMethod(method: string | null | undefined): string {
  return t(COACH_METHOD_LABEL[(method ?? '').trim().toLowerCase()] ?? tk('Calculated'));
}

// ---------------------------------------------------------------------------------------------
// Training load (TRIMP per week)

export type TrainingLoadBar = {
  weekStart: string;
  label: string;
  trimp: number;
  runCount: number;
  activitiesWithoutHr: number;
  isCurrentWeek: boolean;
  /** Share of the busiest week, 0-100 (a non-zero week is at least 4 so it stays visible). */
  heightPercent: number;
};

export function buildTrainingLoadBars(weeks: ReadonlyArray<TrainingLoadWeekDto> | null | undefined): TrainingLoadBar[] {
  const list = Array.isArray(weeks) ? weeks : [];
  const values = list.map((week) => (isFiniteNumber(week.trimp) && week.trimp > 0 ? week.trimp : 0));
  const max = Math.max(0, ...values);
  return list.map((week, index) => ({
    weekStart: week.weekStart,
    label: formatMonthDay(week.weekStart),
    trimp: values[index],
    runCount: isFiniteNumber(week.runCount) ? week.runCount : 0,
    activitiesWithoutHr: isFiniteNumber(week.activitiesWithoutHr) ? week.activitiesWithoutHr : 0,
    isCurrentWeek: Boolean(week.isCurrentWeek),
    heightPercent: max > 0 && values[index] > 0 ? Math.max(4, Math.round((values[index] / max) * 100)) : 0,
  }));
}

export function hasAnyTrainingLoad(bars: ReadonlyArray<TrainingLoadBar>): boolean {
  return bars.some((bar) => bar.trimp > 0);
}

// ---------------------------------------------------------------------------------------------
// Athlete week (planned vs actual) from the D3 weekly summary

export type WeekWorkoutRow = {
  assignedWorkoutId: string;
  /** The day the row shows on: the day of its linked run once done, else its planned day. */
  date: string;
  /** The day the coach planned it; differs from `date` when the run happened on another day. */
  plannedDate: string;
  name: string;
  status: ExecutionStatus | null;
  plannedDistanceKm: number | null;
  activityId: string | null;
  actualDistanceKm: number | null;
  compliancePercent: number | null;
  stepsHit: number | null;
  stepsTotal: number | null;
  /** B14-lite: the athlete's feedback on the linked run, null without one. */
  athleteFeedback: AthleteFeedbackDto | null;
};

/**
 * The day a linked workout was really run (owner 2026-11-28: a done workout shows on the day it was run, not the
 * planned one): the backend's completedOnDate, else the linked run's own day. Null while nothing is linked.
 */
export function doneOnDate(
  item: Pick<WeeklySummaryPlannedItem, 'activityId'> & { completedOnDate?: string | null },
  activity?: Pick<WeeklySummaryActivityItem, 'localDate'> | null,
): string | null {
  if (!item.activityId) return null;
  const day = (item.completedOnDate || activity?.localDate || '').slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null;
}

export function buildWeekWorkoutRows(summary: AthleteWeeklySummaryResponse | null | undefined): WeekWorkoutRow[] {
  const days = Array.isArray(summary?.days) ? summary.days : [];
  const activitiesById = new Map<string, WeeklySummaryActivityItem>();
  days.forEach((day) => (day.activities ?? []).forEach((activity) => activitiesById.set(activity.activityId, activity)));

  return days.flatMap((day) => (day.planned ?? []).map((item: WeeklySummaryPlannedItem) => {
    const activity = item.activityId ? activitiesById.get(item.activityId) : undefined;
    const plannedDate = (item.scheduledDate || day.date).slice(0, 10);
    return {
      assignedWorkoutId: item.assignedWorkoutId,
      date: doneOnDate(item, activity) ?? plannedDate,
      plannedDate,
      name: item.name,
      status: item.executionStatus ?? null,
      plannedDistanceKm: numberOrNull(item.plannedDistanceKm),
      activityId: item.activityId || null,
      actualDistanceKm: numberOrNull(activity?.distanceKm),
      compliancePercent: readCompliancePercent(item.compliance),
      stepsHit: numberOrNull(item.compliance?.stepsHit),
      stepsTotal: numberOrNull(item.compliance?.stepsTotal),
      athleteFeedback: activity?.athleteFeedback ?? null,
    };
  }));
}

/** Runs of the week not linked to any plan: the candidates of the manual link picker. */
export function getUnplannedRuns(summary: AthleteWeeklySummaryResponse | null | undefined): WeeklySummaryActivityItem[] {
  const days = Array.isArray(summary?.days) ? summary.days : [];
  return days.flatMap((day) => (day.activities ?? [])
    .filter((activity) => activity.executionStatus === 'unplanned' || (!activity.assignedWorkoutId && activity.executionStatus == null))
    .map((activity) => ({ ...activity, localDate: activity.localDate || day.date })));
}

/** A coach can link a run to a workout that has none, once its day has started. */
export function canLinkRun(row: WeekWorkoutRow, todayIso: string): boolean {
  if (row.activityId) return false;
  if (row.status === 'cancelled') return false;
  return row.status === 'missed' || row.date <= todayIso;
}

/** The seven days of a week (Sunday first), each with the week rows that fall on it; empty days keep an empty list. */
export function groupWeekRowsByDay<TRow extends { date: string }>(weekStart: string, rows: ReadonlyArray<TRow>): Array<{ date: string; rows: TRow[] }> {
  const start = getWeekStart(weekStart);
  return Array.from({ length: 7 }, (_, offset) => {
    const date = shiftIsoDate(start, offset);
    return { date, rows: rows.filter((row) => row.date === date) };
  });
}
