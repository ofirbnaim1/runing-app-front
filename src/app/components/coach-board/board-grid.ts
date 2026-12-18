import { t } from '../../i18n/i18n.ts';
import type { AssignedWorkout } from '../../api/planning-contracts.ts';
import { getTagStatus, normalizeExecutionStatus, EXECUTION_STATUS_LABELS, type ExecutionStatus } from '../../api/execution-status.ts';
import { addDaysIso, buildWeekDays } from '../planning/assignment-board.ts';
import type { AthletePaceContext } from './athlete-estimate.ts';
import type { BoardGoal } from './board-goal.ts';

// B15 coach board: rows are athletes, columns the 7 days of a Sunday week. Pure helpers only;
// the screen loads the week's assignments with dateFrom/dateTo and renders what these return.

export type BoardChipTone = 'actual' | 'partial' | 'missed' | 'planned' | 'neutral';

export type CoachBoardAssignment = {
  assignedWorkoutId: string;
  athleteId: string;
  scheduledDate: string;
  name: string;
  status?: string | null;
  executionStatus?: unknown;
  isKeySession?: boolean;
  createdAt?: string;
  garminActivityId?: string | null;
  /** The athlete-local day of the linked run; a done workout shows on this day. */
  completedOnDate?: string | null;
};

export type CoachBoardAthlete = {
  athleteId: string;
  name: string;
  /** The athlete's paces, for the Library computed for the athletes in focus. */
  pace?: AthletePaceContext;
  /** False when the athlete has no Garmin: their workouts are not waiting for a Garmin send. */
  garminConnected?: boolean;
  /** The nearest goal still ahead (the server's nearestGoal), shown under the name. */
  goal?: BoardGoal | null;
};

export type CoachBoardGroup = {
  groupId: string;
  memberAthleteIds: string[];
};

export type BoardChip<T extends CoachBoardAssignment> = {
  id: string;
  name: string;
  /** The day it shows on: the run day once done, else the planned day. */
  date: string;
  /** The day the coach planned it. Differs from `date` only for a workout run on another day. */
  plannedDate: string;
  athleteId: string;
  /** Status word shown next to the colour. */
  statusLabel: string;
  tone: BoardChipTone;
  isKey: boolean;
  /** Only a still-scheduled workout can be dragged or moved. */
  movable: boolean;
  /** A chip added optimistically that the backend has not confirmed yet. */
  pending: boolean;
  assignment: T;
};

export type BoardCell<T extends CoachBoardAssignment> = {
  athleteId: string;
  date: string;
  chips: Array<BoardChip<T>>;
  /** Workouts planned for this day and run on another one: a faint "moved to" trace each. */
  moved: Array<BoardChip<T>>;
};

export type BoardRow<T extends CoachBoardAssignment> = {
  athleteId: string;
  name: string;
  goal?: BoardGoal | null;
  cells: Array<BoardCell<T>>;
  /** Scheduled workouts in the week, cancelled ones left out. */
  count: number;
};

export type CoachBoard<T extends CoachBoardAssignment> = {
  weekStart: string;
  days: string[];
  rows: Array<BoardRow<T>>;
};

export type CoachBoardFilter = {
  groupId?: string;
  athleteId?: string;
};

/** Optimistic chips carry this id prefix until the backend answers. */
export const PENDING_ID_PREFIX = 'pending:';

export function isPendingId(id: string): boolean {
  return id.startsWith(PENDING_ID_PREFIX);
}

const STATUS_TONES: Record<ExecutionStatus, BoardChipTone> = {
  completed: 'actual',
  partial: 'partial',
  missed: 'missed',
  planned: 'planned',
  unplanned: 'neutral',
  cancelled: 'neutral',
};

/** Colour and word for a chip: the backend execution status, else the assignment status. */
export function describeChipStatus(assignment: Pick<CoachBoardAssignment, 'status' | 'executionStatus'>): { label: string; tone: BoardChipTone } {
  const raw = normalizeExecutionStatus(assignment.executionStatus);
  // Done or not done only: a partial run is a done chip, in the done colour.
  const execution = raw ? getTagStatus(raw) : null;
  if (execution) return { label: t(EXECUTION_STATUS_LABELS[execution]), tone: STATUS_TONES[execution] };
  if (assignment.status === 'cancelled') return { label: t('Cancelled'), tone: 'neutral' };
  if (assignment.status === 'completed') return { label: t('Completed'), tone: 'actual' };
  return { label: t('Planned'), tone: 'planned' };
}

/**
 * The day a workout shows on the board: the day its linked run was run, else the planned day. Display only;
 * moving, load warnings and proposals keep working on `scheduledDate`.
 */
export function boardShownDate(assignment: Pick<CoachBoardAssignment, 'scheduledDate' | 'garminActivityId' | 'completedOnDate'>): string {
  const planned = (assignment.scheduledDate || '').slice(0, 10);
  if (!assignment.garminActivityId) return planned;
  const ran = (assignment.completedOnDate || '').slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(ran) ? ran : planned;
}

export function toBoardChip<T extends CoachBoardAssignment>(assignment: T): BoardChip<T> {
  const status = describeChipStatus(assignment);
  const pending = isPendingId(assignment.assignedWorkoutId);
  return {
    id: assignment.assignedWorkoutId,
    name: assignment.name,
    date: boardShownDate(assignment),
    plannedDate: (assignment.scheduledDate || '').slice(0, 10),
    athleteId: assignment.athleteId,
    statusLabel: pending ? t('Saving') : status.label,
    tone: status.tone,
    isKey: assignment.isKeySession === true,
    movable: !pending && (assignment.status ?? 'assigned') === 'assigned',
    pending,
    assignment,
  };
}

/** Athletes shown as rows: the group's members (or one athlete), sorted by name. */
export function filterBoardAthletes<A extends CoachBoardAthlete>(
  athletes: readonly A[],
  filter: CoachBoardFilter,
  groups: readonly CoachBoardGroup[],
): A[] {
  let rows = [...athletes];
  if (filter.groupId) {
    const group = groups.find((item) => item.groupId === filter.groupId);
    const members = new Set(group?.memberAthleteIds ?? []);
    rows = rows.filter((athlete) => members.has(athlete.athleteId));
  }
  if (filter.athleteId) rows = rows.filter((athlete) => athlete.athleteId === filter.athleteId);
  return rows.sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Builds the grid for the week starting `weekStart` (a Sunday). Cancelled workouts are left out;
 * assignments of athletes not in the rows, or outside the week, are ignored. Chips keep their
 * creation order inside a cell. A done workout sits on the day it was run and leaves a trace on
 * its planned day; `neighbours` are done workouts planned in the weeks around, so a run from
 * this week planned for another one shows here too.
 */
export function buildCoachBoard<T extends CoachBoardAssignment>(
  athletes: readonly CoachBoardAthlete[],
  assignments: readonly T[],
  weekStart: string,
  neighbours: readonly T[] = [],
): CoachBoard<T> {
  const days = buildWeekDays(weekStart);
  const daySet = new Set(days);
  const byCell = new Map<string, Array<BoardChip<T>>>();
  const movedByCell = new Map<string, Array<BoardChip<T>>>();
  const seen = new Set<string>();
  const ordered = [...assignments, ...neighbours]
    .filter((item) => (seen.has(item.assignedWorkoutId) ? false : (seen.add(item.assignedWorkoutId), true)))
    .sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
  const push = (map: Map<string, Array<BoardChip<T>>>, key: string, chip: BoardChip<T>) => {
    const list = map.get(key) ?? [];
    list.push(chip);
    map.set(key, list);
  };
  ordered.forEach((assignment) => {
    if (assignment.status === 'cancelled' || normalizeExecutionStatus(assignment.executionStatus) === 'cancelled') return;
    const chip = toBoardChip(assignment);
    if (daySet.has(chip.date)) push(byCell, boardCellKey(assignment.athleteId, chip.date), chip);
    if (chip.plannedDate !== chip.date && daySet.has(chip.plannedDate)) push(movedByCell, boardCellKey(assignment.athleteId, chip.plannedDate), chip);
  });

  const rows = athletes.map((athlete) => {
    const cells = days.map((date) => ({
      athleteId: athlete.athleteId,
      date,
      chips: byCell.get(boardCellKey(athlete.athleteId, date)) ?? [],
      moved: movedByCell.get(boardCellKey(athlete.athleteId, date)) ?? [],
    }));
    return {
      athleteId: athlete.athleteId,
      name: athlete.name,
      goal: athlete.goal ?? null,
      cells,
      count: cells.reduce((sum, cell) => sum + cell.chips.length, 0),
    };
  });

  return { weekStart, days, rows };
}

/**
 * Done workouts planned in the week before or after that were run inside this week: the board borrows
 * them so they show on their run day. Neighbour weeks only (a run more than a week off its plan stays
 * with its own week).
 */
export function borrowedDoneWorkouts<T extends CoachBoardAssignment>(neighbourWeeks: readonly T[], weekStart: string): T[] {
  const days = new Set(buildWeekDays(weekStart));
  return neighbourWeeks.filter((item) => !days.has((item.scheduledDate || '').slice(0, 10)) && days.has(boardShownDate(item)));
}

/** The query range for one board week: Sunday to Saturday, both inclusive. */
export function boardWeekRange(weekStart: string): { dateFrom: string; dateTo: string } {
  return { dateFrom: weekStart, dateTo: addDaysIso(weekStart, 6) };
}

export function boardCellKey(athleteId: string, date: string): string {
  return `${athleteId}|${date}`;
}

export function parseBoardCellKey(key: string | null | undefined): { athleteId: string; date: string } | null {
  if (!key) return null;
  const index = key.lastIndexOf('|');
  if (index <= 0) return null;
  const athleteId = key.slice(0, index);
  const date = key.slice(index + 1);
  return /^\d{4}-\d{2}-\d{2}$/.test(date) ? { athleteId, date } : null;
}

export type AssignmentsView = 'board' | 'athletes' | 'list';

export type AssignmentsFilters = {
  status: string;
  athleteId: string;
  groupId: string;
  dateFrom: string;
  dateTo: string;
};

/**
 * The GET /api/coach/assignments query for a view. Both week views load only the visible week
 * (dateFrom/dateTo, a key condition on the club index, so no wider read). The athlete board filters
 * its rows by group membership on the client, so it leaves `groupId` (workouts scheduled to a group)
 * out. The list keeps the coach's own filters and date range.
 */
export function buildAssignmentsQuery(
  clubId: string,
  view: AssignmentsView,
  filters: AssignmentsFilters,
  weekStart: string,
): { clubId: string; athleteId?: string; groupId?: string; dateFrom?: string; dateTo?: string; status?: string } {
  const query: { clubId: string; athleteId?: string; groupId?: string; dateFrom?: string; dateTo?: string; status?: string } = { clubId };
  if (filters.athleteId) query.athleteId = filters.athleteId;
  if (filters.status) query.status = filters.status;
  if (view === 'list') {
    if (filters.groupId) query.groupId = filters.groupId;
    if (filters.dateFrom) query.dateFrom = filters.dateFrom;
    if (filters.dateTo) query.dateTo = filters.dateTo;
    return query;
  }
  if (view === 'board' && filters.groupId) query.groupId = filters.groupId;
  return { ...query, ...boardWeekRange(weekStart) };
}

/** Completed workouts count as "to review" from this day on (same date as the server's WorkoutReviewFromDate). */
export const WORKOUT_REVIEW_FROM_DATE = '2026-10-19';

/** A planned workout with a linked run that the coach has not marked as reviewed yet. */
export function isAwaitingReview(assignment: AssignedWorkout): boolean {
  return assignment.status !== 'cancelled'
    && Boolean(assignment.garminActivityId)
    && !assignment.coachReviewedAtUtc
    && assignment.scheduledDate >= WORKOUT_REVIEW_FROM_DATE;
}
