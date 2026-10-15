import { getLocale, t, tk } from '../../i18n/i18n.ts';
import { normalizeExecutionStatus, type ExecutionStatus } from '../../api/execution-status.ts';

// Pure helpers for the Glass "Scheduled workouts" week board: week maths on yyyy-MM-dd strings,
// grouping of assignments into one card per batch (or single assignment) and the execution summary
// shown on each card ("12/14 done", "9 done · 3 partial"). Execution status is read from the
// backend `executionStatus`; nothing is derived from dates.

export type BoardAssignment = {
  assignedWorkoutId: string;
  assignmentBatchId?: string | null;
  isMultiAthleteBatch?: boolean;
  plannedWorkoutId?: string | null;
  athleteId: string;
  groupId?: string | null;
  scheduledDate: string;
  name: string;
  executionStatus?: unknown;
  compliance?: { scorePercent?: number | null } | null;
};

export type ExecutionSummaryTone = 'actual' | 'partial' | 'missed' | 'planned' | 'neutral';

export type ExecutionSummary = {
  /** Assignments in the card, cancelled ones included. */
  total: number;
  /** Assignments that are not cancelled. */
  active: number;
  counts: Record<ExecutionStatus, number>;
  /** Items without a recognised executionStatus (older backend). */
  unknown: number;
  label: string;
  tone: ExecutionSummaryTone;
  /** Mean compliance.scorePercent over items that have one, rounded; null when none. */
  averageCompliancePercent: number | null;
};

export type BoardGroup<T extends BoardAssignment> = {
  key: string;
  name: string;
  scheduledDate: string;
  groupId: string | null;
  items: T[];
};

export type BoardDay<T extends BoardAssignment> = {
  date: string;
  groups: Array<BoardGroup<T>>;
};

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})/;

function parseIsoDate(value: string): Date | null {
  const match = ISO_DATE.exec((value || '').trim());
  if (!match) return null;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * yyyy-MM-dd of a UTC-midnight date made by parseIsoDate. Board maths keeps day keys in UTC so the
 * browser time zone never shifts a day; read the UTC fields, never toISOString() on a local date.
 */
export function toIsoDate(date: Date): string {
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${date.getUTCFullYear()}-${month}-${day}`;
}

/** Local calendar date of `now` as yyyy-MM-dd. */
export function todayIsoDate(now: Date = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

export function addDaysIso(value: string, days: number): string {
  const date = parseIsoDate(value);
  if (!date) return value;
  date.setUTCDate(date.getUTCDate() + days);
  return toIsoDate(date);
}

/** Monday of the ISO week that contains `value`. */
export function startOfIsoWeek(value: string): string {
  const date = parseIsoDate(value);
  if (!date) return value;
  const offset = (date.getUTCDay() + 6) % 7;
  date.setUTCDate(date.getUTCDate() - offset);
  return toIsoDate(date);
}

export function buildWeekDays(weekStart: string): string[] {
  return Array.from({ length: 7 }, (_, index) => addDaysIso(weekStart, index));
}

/**
 * One board card per multi-athlete batch, workout and day, otherwise one per assignment. A copied
 * week is a single batch of many workouts and days, so the workout and the day split it into cards.
 */
export function assignmentBoardKey(
  assignment: Pick<BoardAssignment, 'assignedWorkoutId' | 'assignmentBatchId' | 'isMultiAthleteBatch' | 'plannedWorkoutId' | 'scheduledDate'>,
): string {
  if (assignment.isMultiAthleteBatch && assignment.assignmentBatchId) {
    const parts = [`batch:${assignment.assignmentBatchId}`];
    if (assignment.plannedWorkoutId) parts.push(assignment.plannedWorkoutId);
    const day = (assignment.scheduledDate || '').slice(0, 10);
    if (day) parts.push(day);
    return parts.join(':');
  }
  return `single:${assignment.assignedWorkoutId}`;
}

/**
 * Batches whose loaded items share one workout and one day: the only ones where "for all athletes"
 * actions (move, cancel) mean one session. A copied week's batch spans workouts and days.
 */
export function findUniformBatchIds(
  assignments: ReadonlyArray<Pick<BoardAssignment, 'assignmentBatchId' | 'isMultiAthleteBatch' | 'plannedWorkoutId' | 'scheduledDate'>>,
): Set<string> {
  const signatures = new Map<string, Set<string>>();
  assignments.forEach((assignment) => {
    if (!assignment.isMultiAthleteBatch || !assignment.assignmentBatchId) return;
    const signature = `${assignment.plannedWorkoutId ?? ''}|${(assignment.scheduledDate || '').slice(0, 10)}`;
    const current = signatures.get(assignment.assignmentBatchId) ?? new Set<string>();
    current.add(signature);
    signatures.set(assignment.assignmentBatchId, current);
  });
  return new Set([...signatures].filter(([, set]) => set.size === 1).map(([batchId]) => batchId));
}

export type BoardCardMove<T> =
  | { kind: 'single'; assignment: T }
  | { kind: 'batch'; assignment: T };

/**
 * What "Move to…" on a board card moves: the one scheduled workout, or the whole batch when the
 * card is one workout on one day for several athletes. Null when something in the card is no
 * longer scheduled (done or cancelled) or the card is part of a copied week's mixed batch.
 */
export function resolveBoardCardMove<T extends BoardAssignment & { status?: string | null }>(
  group: Pick<BoardGroup<T>, 'items'>,
  uniformBatchIds: ReadonlySet<string>,
): BoardCardMove<T> | null {
  const items = group.items;
  if (items.length === 0 || items.some((item) => item.status !== 'assigned')) return null;
  if (items.length === 1) return { kind: 'single', assignment: items[0] };
  const batchId = items[0].assignmentBatchId;
  const sameBatch = Boolean(batchId) && items.every((item) => item.isMultiAthleteBatch && item.assignmentBatchId === batchId);
  return sameBatch && uniformBatchIds.has(batchId as string) ? { kind: 'batch', assignment: items[0] } : null;
}

function emptyCounts(): Record<ExecutionStatus, number> {
  return { completed: 0, partial: 0, missed: 0, planned: 0, unplanned: 0, cancelled: 0 };
}

export function summarizeAssignmentExecution(items: ReadonlyArray<Pick<BoardAssignment, 'executionStatus' | 'compliance'>>): ExecutionSummary {
  const counts = emptyCounts();
  let unknown = 0;
  let complianceTotal = 0;
  let complianceCount = 0;

  items.forEach((item) => {
    const status = normalizeExecutionStatus(item.executionStatus);
    if (status) counts[status] += 1;
    else unknown += 1;

    const score = item.compliance?.scorePercent;
    if (typeof score === 'number' && Number.isFinite(score)) {
      complianceTotal += score;
      complianceCount += 1;
    }
  });

  const total = items.length;
  const active = total - counts.cancelled;
  const done = counts.completed + counts.partial;
  let label: string;
  let tone: ExecutionSummaryTone;

  if (total === 0) {
    label = t('No athletes');
    tone = 'neutral';
  } else if (active === 0) {
    label = t('Cancelled');
    tone = 'neutral';
  } else if (counts.partial > 0) {
    label = t('{completed} done · {partial} partial', { completed: counts.completed, partial: counts.partial });
    tone = 'partial';
  } else if (done > 0) {
    label = t('{done}/{active} done', { done, active });
    tone = 'actual';
  } else if (counts.missed > 0) {
    label = active === 1 ? t('Missed') : t('{missed}/{active} missed', { missed: counts.missed, active });
    tone = 'missed';
  } else {
    label = t('Scheduled');
    tone = 'planned';
  }

  return {
    total,
    active,
    counts,
    unknown,
    label,
    tone,
    averageCompliancePercent: complianceCount > 0 ? Math.round(complianceTotal / complianceCount) : null,
  };
}

/** Groups assignments of the week starting `weekStart` into 7 days of board cards (input order kept). */
export function buildAssignmentBoard<T extends BoardAssignment>(assignments: readonly T[], weekStart: string): Array<BoardDay<T>> {
  const days = buildWeekDays(weekStart);
  const byDay = new Map<string, Map<string, BoardGroup<T>>>(days.map((day) => [day, new Map()]));

  assignments.forEach((assignment) => {
    const date = (assignment.scheduledDate || '').slice(0, 10);
    const groups = byDay.get(date);
    if (!groups) return;
    const key = assignmentBoardKey(assignment);
    const existing = groups.get(key);
    if (existing) {
      existing.items.push(assignment);
      return;
    }
    groups.set(key, {
      key,
      name: assignment.name,
      scheduledDate: date,
      groupId: assignment.groupId ?? null,
      items: [assignment],
    });
  });

  return days.map((date) => ({ date, groups: [...(byDay.get(date)?.values() ?? [])] }));
}

const WEEKDAYS = [tk('Sun'), tk('Mon'), tk('Tue'), tk('Wed'), tk('Thu'), tk('Fri'), tk('Sat')];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function monthName(date: Date): string {
  if (getLocale() === 'en-US') return MONTHS[date.getUTCMonth()];
  return new Intl.DateTimeFormat(getLocale(), { month: 'short', timeZone: 'UTC' }).format(date);
}

/** { weekday: 'Mon', day: 12, month: 'Oct' } for a yyyy-MM-dd date; null when unparseable. */
export function describeBoardDay(value: string): { weekday: string; day: number; month: string } | null {
  const date = parseIsoDate(value);
  if (!date) return null;
  return { weekday: t(WEEKDAYS[date.getUTCDay()]), day: date.getUTCDate(), month: monthName(date) };
}

/** "Oct 12 – 18", or "Sep 28 – Oct 4" when the week spans two months. */
export function formatWeekRange(weekStart: string): string {
  const start = describeBoardDay(weekStart);
  const end = describeBoardDay(addDaysIso(weekStart, 6));
  if (!start || !end) return weekStart;
  return start.month === end.month
    ? t('{month} {start} – {end}', { month: start.month, start: start.day, end: end.day })
    : t('{startMonth} {startDay} – {endMonth} {endDay}', { startMonth: start.month, startDay: start.day, endMonth: end.month, endDay: end.day });
}
