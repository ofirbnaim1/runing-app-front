// Pure helpers of the athlete "אימונים" screen (week rings, timeline nodes, month cells). No React, no
// clock: callers pass `todayKey`. Status circles are always empty and neutral: the state is the outline
// style plus a small glyph, never a colour.
import { classifyWorkoutKind } from '../../utils/workoutKinds.ts';
import type { AthleteWeek, WeekDay, WeekEntry } from '../../utils/athleteWeek.ts';

/** done ✓ · partial ½ · missed – (dashed) · planned (outline) · today (accent outline) · unplanned (small) · cancelled (faded). */
export type NodeKind = 'done' | 'partial' | 'missed' | 'planned' | 'today' | 'unplanned' | 'cancelled';

export function getNodeKind(entry: Pick<WeekEntry, 'state'>): NodeKind {
  switch (entry.state) {
    case 'done': return 'done';
    case 'partial': return 'partial';
    case 'missed':
    case 'open': return 'missed';
    case 'today': return 'today';
    case 'cancelled': return 'cancelled';
    case 'extra': return 'unplanned';
    default: return 'planned';
  }
}

/** A key workout is a quality, long or race session; the API has no type on the list, so the name decides. */
export function isKeyWorkoutTitle(title: string | null | undefined): boolean {
  const kind = classifyWorkoutKind(title);
  return kind === 'intervals' || kind === 'threshold' || kind === 'long' || kind === 'race';
}

const round1 = (value: number) => Math.round(value * 10) / 10;

export type WeekRings = {
  /** Km run on planned workouts only (an unplanned run never closes a ring). */
  doneKm: number;
  plannedKm: number;
  doneSessions: number;
  sessions: number;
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
  const key = planned.filter((entry) => isKeyWorkoutTitle(entry.title));
  const plannedKm = round1(planned.reduce((sum, entry) => sum + (entry.plannedKm ?? 0), 0));
  const doneKm = round1(planned.reduce((sum, entry) => sum + runKm(entry), 0));
  const unplannedKm = round1(entries.filter((entry) => entry.state === 'extra').reduce((sum, entry) => sum + runKm(entry), 0));
  const doneSessions = planned.filter(isDone).length;
  const firstPlanned = week.days.find((day) => day.entries.some((entry) => entry.assignedWorkoutId && entry.state !== 'cancelled'));
  return {
    doneKm,
    plannedKm,
    doneSessions,
    sessions: planned.length,
    doneKey: key.filter(isDone).length,
    keySessions: key.length,
    unplannedKm,
    remainingKm: Math.max(0, round1(plannedKm - doneKm)),
    firstWorkoutToday: doneSessions === 0 && Boolean(firstPlanned?.isToday),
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

/** The one node a month cell shows: its first planned workout, else its first run. Null for a rest day. */
export function getMonthCellNode(day: Pick<WeekDay, 'entries'>): { kind: NodeKind; more: boolean } | null {
  const { planned, extra } = splitDayEntries(day);
  const main = planned[0] ?? extra[0];
  if (!main) return null;
  return { kind: getNodeKind(main), more: day.entries.length > 1 };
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
  return status === 'completed' ? 'done' : status;
}

export type MonthGroup<T> = { monthKey: string; items: T[]; km: number };

/** History rows by calendar month, newest first ("אוקטובר 2026 · 9 ריצות · 86 ק"מ"). */
export function groupByMonth<T>(items: readonly T[], dayKeyOf: (item: T) => string, kmOf: (item: T) => number): MonthGroup<T>[] {
  const sorted = [...items].sort((a, b) => dayKeyOf(b).localeCompare(dayKeyOf(a)));
  const groups: MonthGroup<T>[] = [];
  for (const item of sorted) {
    const monthKey = dayKeyOf(item).slice(0, 7);
    let group = groups[groups.length - 1];
    if (!group || group.monthKey !== monthKey) {
      group = { monthKey, items: [], km: 0 };
      groups.push(group);
    }
    group.items.push(item);
    group.km = round1(group.km + Math.max(0, kmOf(item)));
  }
  return groups;
}
