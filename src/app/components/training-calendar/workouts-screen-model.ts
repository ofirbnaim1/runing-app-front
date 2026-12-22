// Pure helpers of the athlete "אימונים" screen (week rings, timeline nodes, month cells). No React, no
// clock: callers pass `todayKey`. Status circles are always empty and neutral: the state is the outline
// style plus a small glyph, never a colour. The month view colours a day by its workout type instead.
import { classifyWorkoutKind, isKeyWorkout, isKeyWorkoutTitle, type WorkoutKind } from '../../utils/workoutKinds.ts';
import { weekStartKey, type AthleteWeek, type WeekDay, type WeekEntry } from '../../utils/athleteWeek.ts';

/** done ✓ · partial ½ · missed – (dashed) · planned (outline) · today (accent outline) · unplanned (small) · cancelled (faded). */
export type NodeKind = 'done' | 'partial' | 'missed' | 'planned' | 'today' | 'unplanned' | 'cancelled';

export function getNodeKind(entry: Pick<WeekEntry, 'state'>): NodeKind {
  switch (entry.state) {
    case 'done': return 'done';
    case 'partial': return 'done';
    case 'missed':
    case 'open': return 'missed';
    case 'today': return 'today';
    case 'cancelled': return 'cancelled';
    case 'extra': return 'unplanned';
    default: return 'planned';
  }
}

export { isKeyWorkoutTitle };

const round1 = (value: number) => Math.round(value * 10) / 10;

export type WeekRings = {
  /** All km run this week, planned and unplanned. */
  doneKm: number;
  plannedKm: number;
  /** Runs done: planned ones plus unplanned ones. */
  doneSessions: number;
  /** Planned workouts plus the unplanned runs. */
  sessions: number;
  /** Planned workouts that are not cancelled. */
  plannedSessions: number;
  doneKey: number;
  keySessions: number;
  /** Km of the week's unplanned runs, shown apart under the rings. */
  unplannedKm: number;
  /** Planned km still ahead (never negative). */
  remainingKm: number;
  /** Nothing done yet and the first workout is today: the empty rings read as a start, not a failure. */
  firstWorkoutToday: boolean;
};

const runKm = (entry: WeekEntry) => (entry.actual ? entry.actual.km + entry.moreRuns.reduce((sum, run) => sum + run.km, 0) : 0);

export function buildWeekRings(week: Pick<AthleteWeek, 'days'>): WeekRings {
  const entries = week.days.flatMap((day) => day.entries);
  const planned = entries.filter((entry) => entry.assignedWorkoutId && entry.state !== 'cancelled');
  const isDone = (entry: WeekEntry) => entry.state === 'done' || entry.state === 'partial';
  const key = planned.filter(isKeyWorkout);
  const plannedKm = round1(planned.reduce((sum, entry) => sum + (entry.plannedKm ?? 0), 0));
  const extra = entries.filter((entry) => entry.state === 'extra');
  const unplannedKm = round1(extra.reduce((sum, entry) => sum + runKm(entry), 0));
  const doneKm = round1(planned.reduce((sum, entry) => sum + runKm(entry), 0) + unplannedKm);
  const doneSessions = planned.filter(isDone).length + extra.length;
  const firstPlanned = week.days.find((day) => day.entries.some((entry) => entry.assignedWorkoutId && entry.state !== 'cancelled'));
  return {
    doneKm,
    plannedKm,
    doneSessions,
    sessions: planned.length + extra.length,
    plannedSessions: planned.length,
    doneKey: key.filter(isDone).length,
    keySessions: key.length,
    unplannedKm,
    remainingKm: Math.max(0, round1(plannedKm - doneKm)),
    firstWorkoutToday: planned.filter(isDone).length === 0 && Boolean(firstPlanned?.isToday),
  };
}

/** Share of a ring, 0..1 (capped at 100%). */
export function ringFraction(done: number, total: number): number {
  if (!(total > 0)) return 0;
  return Math.min(Math.max(done / total, 0), 1);
}

/** Planned workouts of a day first, then the unplanned runs ("באותו יום רצת"). */
export function splitDayEntries(day: Pick<WeekDay, 'entries'>): { planned: WeekEntry[]; extra: WeekEntry[] } {
  return {
    planned: day.entries.filter((entry) => entry.state !== 'extra'),
    extra: day.entries.filter((entry) => entry.state === 'extra'),
  };
}

/**
 * A workout still ahead: planned for today or later and not run yet. It shows "מתוכנן", never numbers
 * (an estimate read as done): the day card's tag, and the month cell's line under its name.
 */
export function entryAwaitsRun(entry: Pick<WeekEntry, 'state' | 'actual'>): boolean {
  return !entry.actual && (entry.state === 'today' || entry.state === 'upcoming');
}

/** The day has a workout still ahead: its card says "מתוכנן" at the top. */
export function dayAwaitsRun(day: Pick<WeekDay, 'entries'> | null | undefined): boolean {
  return Boolean(day?.entries.some(entryAwaitsRun));
}

/** The one node a month cell shows: its first planned workout, else its first run. Null for a rest day. */
export function getMonthCellNode(day: Pick<WeekDay, 'entries'>): { kind: NodeKind; more: boolean } | null {
  const { planned, extra } = splitDayEntries(day);
  const main = planned[0] ?? extra[0];
  if (!main) return null;
  return { kind: getNodeKind(main), more: day.entries.length > 1 };
}

/** Workout type of a month day: the name decides; a run the coach did not plan is "unplanned". */
export type DayKind = WorkoutKind | 'unplanned';

/** Order of the types in the month's distance bar and its legend. */
export const DAY_KIND_ORDER: readonly DayKind[] = ['easy', 'long', 'intervals', 'threshold', 'race', 'other', 'unplanned'];

export function getDayKind(entry: Pick<WeekEntry, 'state' | 'title'>): DayKind {
  return entry.state === 'extra' ? 'unplanned' : classifyWorkoutKind(entry.title);
}

export type MonthDayCell = {
  kind: DayKind;
  node: NodeKind;
  /** Km run that day (all runs); the planned km while nothing is run yet. */
  km: number;
  /** True while the km is the plan, not a run. */
  plannedOnly: boolean;
  /** Share of the plan run on a partial day (0..1), else null. */
  share: number | null;
  /** An unplanned run next to the day's planned workout. */
  extraRun: boolean;
};

export type MonthDot = { id: string; kind: DayKind; node: NodeKind };

/**
 * The dots of a month cell (W2): one per workout of the day, planned workouts first, then the unplanned
 * runs; at most `max`. The cell itself never shows text, so nothing is cut at 100% zoom.
 */
export function getMonthDayDots(day: Pick<WeekDay, 'entries'>, max = 3): MonthDot[] {
  const { planned, extra } = splitDayEntries(day);
  return [...planned, ...extra]
    .slice(0, max)
    .map((entry) => ({ id: entry.id, kind: getDayKind(entry), node: getNodeKind(entry) }));
}

/** One day of a month week card: its first live planned workout, else its first run. Null for a rest day. */
export function getMonthDayCell(day: Pick<WeekDay, 'entries'>): MonthDayCell | null {
  const { planned, extra } = splitDayEntries(day);
  const main = planned.find((entry) => entry.state !== 'cancelled') ?? planned[0] ?? extra[0];
  if (!main) return null;
  const ranKm = round1(day.entries.reduce((sum, entry) => sum + runKm(entry), 0));
  const share = main.state === 'partial' && main.plannedKm
    ? Math.min(Math.max(runKm(main) / main.plannedKm, 0), 1)
    : null;
  return {
    kind: getDayKind(main),
    node: getNodeKind(main),
    km: ranKm > 0 ? ranKm : round1(main.plannedKm ?? 0),
    plannedOnly: !(ranKm > 0),
    share,
    extraRun: planned.length > 0 && extra.length > 0,
  };
}

export type MonthOverview = {
  /** Planned km run (planned workouts only). */
  doneKm: number;
  /** Planned km of the whole month. */
  plannedKm: number;
  /** Planned workouts done / planned workouts up to today. */
  doneSessions: number;
  sessions: number;
  /** Km run in the month by type (unplanned runs included), largest types first in DAY_KIND_ORDER. */
  byKind: Array<{ kind: DayKind; km: number }>;
};

/** The month card on top of the week cards: km against the whole plan and how the km split by type. */
export function summarizeMonthPlan(weeks: ReadonlyArray<Pick<AthleteWeek, 'days'>>, monthKey: string, todayKey: string): MonthOverview {
  const month = monthKey.slice(0, 7);
  const days = weeks.flatMap((week) => week.days).filter((day) => day.dayKey.slice(0, 7) === month);
  const entries = days.flatMap((day) => day.entries);
  const planned = entries.filter((entry) => entry.assignedWorkoutId && entry.state !== 'cancelled');
  const sofar = summarizeMonth(weeks, month, todayKey);
  const totals = new Map<DayKind, number>();
  for (const entry of entries) {
    const km = runKm(entry);
    if (km > 0) totals.set(getDayKind(entry), (totals.get(getDayKind(entry)) ?? 0) + km);
  }
  return {
    doneKm: round1(planned.reduce((sum, entry) => sum + runKm(entry), 0)),
    plannedKm: round1(planned.reduce((sum, entry) => sum + (entry.plannedKm ?? 0), 0)),
    doneSessions: sofar.doneSessions,
    sessions: sofar.sessions,
    byKind: DAY_KIND_ORDER.filter((kind) => (totals.get(kind) ?? 0) > 0).map((kind) => ({ kind, km: round1(totals.get(kind) ?? 0) })),
  };
}

/** Month summary: planned km run so far and planned workouts done, up to today. */
export function summarizeMonth(weeks: ReadonlyArray<Pick<AthleteWeek, 'days'>>, monthKey: string, todayKey: string) {
  const month = monthKey.slice(0, 7);
  const days = weeks.flatMap((week) => week.days).filter((day) => day.dayKey.slice(0, 7) === month && day.dayKey <= todayKey);
  const planned = days.flatMap((day) => day.entries).filter((entry) => entry.assignedWorkoutId && entry.state !== 'cancelled');
  return {
    doneKm: round1(planned.reduce((sum, entry) => sum + runKm(entry), 0)),
    doneSessions: planned.filter((entry) => entry.state === 'done' || entry.state === 'partial').length,
    sessions: planned.length,
  };
}

/** The node of a history row, from the backend execution status. */
export function nodeKindFromStatus(status: 'completed' | 'partial' | 'missed' | 'planned' | 'unplanned' | 'cancelled'): NodeKind {
  return status === 'completed' || status === 'partial' ? 'done' : status;
}

// A milky pastel per calendar month (cycles every six months), so the month lines of the list read apart.
const MONTH_ACCENTS = ['#9fe3c4', '#ffc39a', '#c9bff0', '#9ec5ff', '#f2a7e4', '#f5d58a'];

/** "2026-10" -> its accent colour (October is pink, September blue). */
export function monthAccent(monthKey: string): string {
  const month = Number(monthKey.slice(5, 7));
  return MONTH_ACCENTS[(Number.isFinite(month) ? month : 0) % MONTH_ACCENTS.length];
}

export type WeekGroup<T> = { weekStart: string; items: T[]; km: number };
export type MonthGroup<T> = { monthKey: string; items: T[]; km: number; weeks: WeekGroup<T>[] };

/** History rows by calendar month, newest first, and by week inside each month ("אוקטובר 2026 · 9 ריצות · 86 ק"מ"). */
export function groupByMonth<T>(items: readonly T[], dayKeyOf: (item: T) => string, kmOf: (item: T) => number): MonthGroup<T>[] {
  const sorted = [...items].sort((a, b) => dayKeyOf(b).localeCompare(dayKeyOf(a)));
  const groups: MonthGroup<T>[] = [];
  for (const item of sorted) {
    const monthKey = dayKeyOf(item).slice(0, 7);
    let group = groups[groups.length - 1];
    if (!group || group.monthKey !== monthKey) {
      group = { monthKey, items: [], km: 0, weeks: [] };
      groups.push(group);
    }
    const km = Math.max(0, kmOf(item));
    group.items.push(item);
    group.km = round1(group.km + km);
    // Weeks start on Sunday; a week across two months shows in both, each with its own runs.
    const weekStart = weekStartKey(dayKeyOf(item));
    let week = group.weeks[group.weeks.length - 1];
    if (!week || week.weekStart !== weekStart) {
      week = { weekStart, items: [], km: 0 };
      group.weeks.push(week);
    }
    week.items.push(item);
    week.km = round1(week.km + km);
  }
  return groups;
}

export type WeekDayGroupKey = 'past' | 'today' | 'future';
export type WeekDayGroup = { key: WeekDayGroupKey; days: WeekDay[]; restDays: WeekDay[]; km: number };

/**
 * The week view in three parts: the days before today (km actually run), today, and the days after it
 * (km still planned, cancelled plans left out). Rest days leave the rows and are listed once per part.
 * A past or future week has one part only. Empty parts are dropped.
 */
export function groupWeekDays(week: Pick<AthleteWeek, 'days'>): WeekDayGroup[] {
  const groups: WeekDayGroup[] = [];
  for (const day of week.days) {
    const key: WeekDayGroupKey = day.isToday ? 'today' : day.isPast ? 'past' : 'future';
    let group = groups[groups.length - 1];
    if (!group || group.key !== key) {
      group = { key, days: [], restDays: [], km: 0 };
      groups.push(group);
    }
    if (day.entries.length === 0 && key !== 'today') group.restDays.push(day);
    else group.days.push(day);
    const km = key === 'future'
      ? day.entries.reduce((sum, entry) => sum + (entry.state === 'cancelled' || entry.state === 'extra' ? 0 : entry.plannedKm ?? 0), 0)
      : day.entries.reduce((sum, entry) => sum + (entry.actual ? entry.actual.km + entry.moreRuns.reduce((more, item) => more + item.km, 0) : 0), 0);
    group.km = round1(group.km + km);
  }
  return groups;
}

type AwaySpan = { eventId: string; date: string; endDate?: string | null };
const spanCovers = (span: AwaySpan, dayKey: string) =>
  dayKey >= span.date && dayKey <= (span.endDate && span.endDate > span.date ? span.endDate : span.date);

/**
 * Days the athlete marked as unavailable, folded like rest days: each span becomes one row in the first
 * part it touches, and its days without a workout leave that part. Days with a workout keep their row.
 */
export function foldAwayDays<T extends AwaySpan>(groups: readonly WeekDayGroup[], spans: readonly T[]): Array<WeekDayGroup & { away: T[] }> {
  const placed = new Set<string>();
  const covered = (day: WeekDay) => spans.some((span) => spanCovers(span, day.dayKey));
  return groups.map((group) => {
    const keys = [...group.days, ...group.restDays].map((day) => day.dayKey);
    const away = spans.filter((span) => !placed.has(span.eventId) && keys.some((key) => spanCovers(span, key)));
    away.forEach((span) => placed.add(span.eventId));
    return {
      ...group,
      away,
      days: group.days.filter((day) => day.entries.length > 0 || !covered(day)),
      restDays: group.restDays.filter((day) => !covered(day)),
    };
  });
}
