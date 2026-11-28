// Pure helpers for the athlete's week screen ("My week", /week): the Sunday-Saturday window, the
// planned workouts and runs of each day with their state, and the week totals. No React and no
// clock: callers pass `todayKey`, so everything is testable. Execution status stays backend-owned
// (`executionStatus`); dates only decide "today" and "ahead" for items the backend has not scored.
import type { AthleteWorkoutListItemDto, WorkoutSummaryListItemDto } from '../api/contracts';
import { normalizeExecutionStatus } from '../api/execution-status.ts';
import { getLocale, t, tn } from '../i18n/i18n.ts';
import { daysBetween, readDayKey, toTodayKey } from './homeToday.ts';
import { isRunningWorkoutSummary } from './runningActivities.ts';
import { WORKOUT_TYPE_LABELS } from '../components/planning/library-folders.ts';
import { normalizeWorkoutType } from '../components/planning/workout-code.ts';

export type WeekEntryState = 'done' | 'partial' | 'missed' | 'today' | 'upcoming' | 'open' | 'cancelled' | 'extra';

export type WeekEntryActual = {
  activityId: string;
  km: number;
  seconds: number;
  /** "5:12" style text from the run, '' when unknown. */
  pace: string;
  /** Average heart rate of the run, null when unknown. */
  avgHr: number | null;
  compliancePercent: number | null;
};

export type WeekEntry = {
  /** Stable key: the assigned workout id, else the activity id. */
  id: string;
  dayKey: string;
  title: string;
  /** Null for a run the coach did not plan. */
  assignedWorkoutId: string | null;
  /** The coach marked it a key session; undefined when the server does not say. */
  isKeySession?: boolean;
  /** The coach marked this workout (or its run) reviewed. */
  reviewed?: boolean;
  state: WeekEntryState;
  plannedKm: number | null;
  plannedSeconds: number | null;
  /** The coach's short step summary ("2 km easy / 3 x 2 km"), '' when none. */
  targetSummary: string;
  actual: WeekEntryActual | null;
  /** Further runs of the same planned day (an athlete who ran twice), in start order after `actual`. */
  moreRuns: WeekEntryActual[];
  /** Set only on a done workout shown on the day it was run: the day the coach planned it for. */
  plannedDayKey?: string;
};

export type WeekDay = {
  dayKey: string;
  /** 0 = Sunday. */
  weekdayIndex: number;
  isToday: boolean;
  isPast: boolean;
  entries: WeekEntry[];
  /** Done workouts planned for this day but run on another one: a faint trace here, the card (`entry.dayKey`) there. */
  movedOut: WeekEntry[];
  /** No planned workout and no run: a rest day. */
  isRest: boolean;
};

export type WeekTotals = {
  /** Planned sessions, cancelled left out. */
  sessions: number;
  doneSessions: number;
  plannedKm: number;
  plannedSeconds: number;
  /** All running km of the week, planned or not. */
  doneKm: number;
  doneSeconds: number;
};

export type AthleteWeek = {
  weekStart: string;
  weekEnd: string;
  days: WeekDay[];
  totals: WeekTotals;
  /** Whether the coach planned anything this week (cancelled aside). */
  hasPlan: boolean;
  /** Whether the week has any plan or run at all. */
  hasAnything: boolean;
};

function parseKey(key: string) {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day);
}

export function addDaysToKey(key: string, delta: number): string {
  const date = parseKey(key);
  date.setDate(date.getDate() + delta);
  return toTodayKey(date);
}

/** Sunday of the week that holds `dayKey` (Israel week); '' for an invalid key. */
export function weekStartKey(dayKey: string): string {
  const key = readDayKey(dayKey);
  if (!key) return '';
  const date = parseKey(key);
  if (Number.isNaN(date.getTime())) return '';
  return addDaysToKey(key, -date.getDay());
}

export function weekDayKeys(weekStart: string): string[] {
  return Array.from({ length: 7 }, (_, index) => addDaysToKey(weekStart, index));
}

/** `?week=2026-10-18` (any day of the week) to its Sunday; today's week when missing or invalid. */
export function readWeekParam(value: string | null | undefined, todayKey: string): string {
  return weekStartKey(value ?? '') || weekStartKey(todayKey);
}

/** Whole weeks from the current week: 0 this week, 1 next week, -1 last week. */
export function weekOffset(weekStart: string, todayKey: string): number {
  return Math.round(daysBetween(weekStartKey(todayKey), weekStart) / 7);
}

export function formatWeekTitle(weekStart: string, todayKey: string): string {
  const offset = weekOffset(weekStart, todayKey);
  if (offset === 0) return t('This week');
  if (offset === 1) return t('Next week');
  if (offset === -1) return t('Last week');
  return t('Week of {date}', { date: formatShortDay(weekStart) });
}

export function formatShortDay(dayKey: string): string {
  const date = parseKey(dayKey);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(getLocale(), { day: 'numeric', month: 'short' }).format(date);
}

export function formatWeekRange(weekStart: string): string {
  return `${formatShortDay(weekStart)} – ${formatShortDay(addDaysToKey(weekStart, 6))}`;
}

export function formatWeekdayName(dayKey: string): string {
  const date = parseKey(dayKey);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(getLocale(), { weekday: 'long' }).format(date);
}

function positive(value: number | null | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
}

function stateOf(item: AthleteWorkoutListItemDto, dayKey: string, todayKey: string): WeekEntryState {
  const status = normalizeExecutionStatus(item.executionStatus);
  if (status === 'completed') return 'done';
  if (status === 'partial') return 'partial';
  if (status === 'missed') return 'missed';
  if (status === 'cancelled') return 'cancelled';
  // Unscored: a linked run still counts as done; otherwise the date says what is ahead.
  if (status === null && (item.activityId || item.completedAt)) return 'done';
  if (dayKey === todayKey) return 'today';
  return dayKey > todayKey ? 'upcoming' : 'open';
}

function toActual(run: WorkoutSummaryListItemDto): WeekEntryActual {
  // The whole run, warm-up to cool-down: the main-part figures are for the analysis screens only.
  const km = positive(run.totalDistanceKm) ?? positive(run.actualRunDistanceKm) ?? 0;
  const seconds = positive(run.totalTimeSeconds) ?? positive(run.actualRunDurationSeconds) ?? 0;
  const score = run.complianceScore;
  return {
    activityId: run.activityId,
    km,
    seconds,
    pace: (run.avgPace || '').trim(),
    avgHr: positive(run.avgHr) ? Math.round(run.avgHr) : null,
    compliancePercent: typeof score === 'number' && Number.isFinite(score) ? Math.round(Math.min(Math.max(score, 0), 1) * 100) : null,
  };
}

function runDayKey(run: WorkoutSummaryListItemDto): string {
  return readDayKey(run.localDate || run.activityDate || run.date);
}

/** The week's days, Sunday first, each with its planned workouts (and their run) and free runs. */
export function buildAthleteWeek(input: {
  weekStart: string;
  todayKey: string;
  planned: ReadonlyArray<AthleteWorkoutListItemDto>;
  runs: ReadonlyArray<WorkoutSummaryListItemDto>;
}): AthleteWeek {
  const { weekStart, todayKey } = input;
  const keys = weekDayKeys(weekStart);
  const weekEnd = keys[6];
  const inWeek = (key: string) => Boolean(key) && key >= weekStart && key <= weekEnd;

  const runs = Array.from(
    new Map(input.runs.filter(isRunningWorkoutSummary).filter((run) => run.activityId?.trim()).map((run) => [run.activityId, run] as const)).values(),
  );
  const runById = new Map(runs.map((run) => [run.activityId, run] as const));
  const usedRuns = new Set<string>();

  const byDay = new Map<string, WeekEntry[]>(keys.map((key) => [key, []]));
  const entryByPlannedKey = new Map<string, WeekEntry>();
  const entryById = new Map<string, WeekEntry>();
  const traces: WeekEntry[] = [];

  for (const item of input.planned) {
    if (!item.assignedWorkoutId) continue;
    const linkedRun = item.activityId ? runById.get(item.activityId) : undefined;
    const plannedKey = readDayKey(item.scheduledDate);
    const runKey = linkedRun ? runDayKey(linkedRun) : '';
    // A done workout sits on the day it was run (a trace stays on the planned day); anything else on its planned day.
    const status = normalizeExecutionStatus(item.executionStatus);
    const moved = Boolean(linkedRun && plannedKey && runKey && runKey !== plannedKey && (status === 'completed' || status === 'partial'));
    const dayKey = moved ? runKey : plannedKey || runKey;
    const showsHere = inWeek(dayKey);
    if (!showsHere && !(moved && inWeek(plannedKey))) continue;
    if (linkedRun && showsHere) usedRuns.add(linkedRun.activityId);
    const meters = positive(item.distanceMeters);
    const entry: WeekEntry = {
      ...(moved ? { plannedDayKey: plannedKey } : {}),
      id: item.assignedWorkoutId,
      dayKey,
      title: item.title,
      assignedWorkoutId: item.assignedWorkoutId,
      isKeySession: item.isKeySession,
      state: stateOf(item, dayKey, todayKey),
      plannedKm: meters ? meters / 1000 : null,
      plannedSeconds: positive(item.durationSeconds),
      targetSummary: (item.targetSummary || '').trim(),
      actual: linkedRun ? toActual(linkedRun) : null,
      moreRuns: [],
      reviewed: Boolean(item.coachReviewedAtUtc || linkedRun?.coachReviewedAtUtc),
    };
    if (moved && inWeek(plannedKey)) traces.push(entry);
    if (!showsHere) continue;
    byDay.get(dayKey)?.push(entry);
    entryById.set(entry.id, entry);
    if (item.plannedWorkoutKey) entryByPlannedKey.set(item.plannedWorkoutKey, entry);
  }

  for (const run of runs) {
    if (usedRuns.has(run.activityId)) continue;
    const dayKey = runDayKey(run);
    if (!inWeek(dayKey)) continue;
    // A further run of a planned day (same plan, not the one the plan is linked to) goes on that plan's card.
    const owner =
      (run.assignedWorkoutId ? entryById.get(run.assignedWorkoutId) : undefined) ??
      (run.plannedWorkoutKey ? entryByPlannedKey.get(run.plannedWorkoutKey) : undefined);
    if (owner) {
      usedRuns.add(run.activityId);
      if (owner.actual) owner.moreRuns.push(toActual(run));
      else owner.actual = toActual(run);
      if (run.coachReviewedAtUtc) owner.reviewed = true;
      continue;
    }
    // A run the backend linked to a plan outside this list is not a free run.
    if (run.assignedWorkoutId || run.plannedWorkoutKey) continue;
    byDay.get(dayKey)?.push({
      id: run.activityId,
      dayKey,
      title: run.workoutName,
      assignedWorkoutId: null,
      state: 'extra',
      plannedKm: null,
      plannedSeconds: null,
      targetSummary: '',
      actual: toActual(run),
      moreRuns: [],
      reviewed: Boolean(run.coachReviewedAtUtc),
    });
  }

  const days: WeekDay[] = keys.map((dayKey, index) => {
    const entries = (byDay.get(dayKey) ?? []).sort((left, right) => Number(left.state === 'extra') - Number(right.state === 'extra'));
    return {
      dayKey,
      weekdayIndex: index,
      isToday: dayKey === todayKey,
      isPast: dayKey < todayKey,
      entries,
      movedOut: traces.filter((entry) => entry.plannedDayKey === dayKey),
      isRest: entries.length === 0,
    };
  });

  // Planned counts stay with the planned day: a workout run in another week still counts as planned (and done) here,
  // and one run here from another week is that week's plan, not this one's. Km run follow the run (`allRuns` below).
  const planned = [
    ...days.flatMap((day) => day.entries).filter((entry) => !entry.plannedDayKey || inWeek(entry.plannedDayKey)),
    ...traces.filter((entry) => !inWeek(entry.dayKey)),
  ].filter((entry) => entry.assignedWorkoutId && entry.state !== 'cancelled');
  const allRuns = days.flatMap((day) => day.entries).flatMap((entry) => (entry.actual ? [entry.actual, ...entry.moreRuns] : []));
  const totals: WeekTotals = {
    sessions: planned.length,
    doneSessions: planned.filter((entry) => entry.state === 'done' || entry.state === 'partial').length,
    plannedKm: Math.round(planned.reduce((sum, entry) => sum + (entry.plannedKm ?? 0), 0) * 10) / 10,
    plannedSeconds: planned.reduce((sum, entry) => sum + (entry.plannedSeconds ?? 0), 0),
    doneKm: Math.round(allRuns.reduce((sum, entry) => sum + entry.km, 0) * 10) / 10,
    doneSeconds: allRuns.reduce((sum, entry) => sum + entry.seconds, 0),
  };

  return {
    weekStart,
    weekEnd,
    days,
    totals,
    hasPlan: planned.length > 0,
    hasAnything: days.some((day) => day.entries.length > 0),
  };
}

/** Planned workouts that need a detail fetch (structure, notes, paces): not cancelled, capped. */
export function plannedIdsForDetails(week: AthleteWeek, limit = 14): string[] {
  return week.days
    .flatMap((day) => day.entries)
    .filter((entry) => entry.assignedWorkoutId && entry.state !== 'cancelled')
    .map((entry) => entry.assignedWorkoutId as string)
    .slice(0, limit);
}

/** The day to scroll to: today when it is inside the shown week, else null (stay at the top). */
export function pickAnchorDay(week: AthleteWeek): string | null {
  return week.days.find((day) => day.isToday)?.dayKey ?? null;
}

export type WeekGoal = { name: string; days: number };

/** Race countdown for the hero, only while the goal date is ahead (today counts). */
export function buildWeekGoal(goalName: string | null | undefined, goalDate: string | null | undefined, todayKey: string): WeekGoal | null {
  const key = readDayKey(goalDate);
  if (!key) return null;
  const days = daysBetween(todayKey, key);
  if (days < 0) return null;
  return { name: (goalName || '').trim(), days };
}

export function formatGoalCountdown(days: number): string {
  if (days === 0) return t('Race day is today');
  if (days === 1) return t('Race day is tomorrow');
  return t('{count} days to go', { count: days });
}

/** Workout type to a colour token (CSS variable); unknown types get the neutral planned colour. */
export function typeAccentVar(workoutType: string | null | undefined): string {
  switch ((workoutType || '').trim().toLowerCase()) {
    case 'threshold':
    case 'tempo':
    case 'intervals':
    case 'repetitions':
    case 'hills':
      return 'var(--g-partial)';
    case 'long':
    case 'progression':
      return 'var(--g-accent)';
    case 'race':
      return 'var(--g-missed)';
    default:
      return 'var(--g-planned)';
  }
}

/** A workout type's name exactly as the Library writes it (one wording app-wide); '' for unknown types. */
export function workoutTypeLabel(workoutType: string | null | undefined): string {
  const type = normalizeWorkoutType((workoutType || '').trim().toLowerCase());
  return type ? t(WORKOUT_TYPE_LABELS[type]) : '';
}

/** The hero's one-line message: what this week asks of the athlete, or how it went. */
export function buildWeekHeadline(week: Pick<AthleteWeek, 'totals' | 'hasPlan'>, offset: number): string {
  const { sessions, doneSessions } = week.totals;
  if (!week.hasPlan) return t('Nothing planned yet');
  if (offset > 0) return t('A look at the week ahead');
  if (offset < 0) {
    return doneSessions >= sessions
      ? t('You finished the whole week. Well done!')
      : t('{done} of {total} workouts done', { done: doneSessions, total: sessions });
  }
  if (doneSessions >= sessions) return t('You finished the whole week. Well done!');
  if (doneSessions === 0) return tn(sessions, '{count} workout is waiting for you', '{count} workouts are waiting for you');
  return t('{done} of {total} workouts done', { done: doneSessions, total: sessions });
}
