import { PENDING_ID_PREFIX } from './board-grid.ts';
import { t, tk } from '../../i18n/i18n.ts';
import { formatDayLabel } from '../planning/schedule-weeks.ts';

// B15 coach board: what a drop means, and the optimistic change it makes to the loaded list.
// The backend moves a workout to another day only (PUT assignments/{id}/schedule takes a date),
// so a chip stays in its athlete's row. A Library workout dropped on a cell is scheduled for that
// athlete and day (POST workout-templates/{id}/assignments).

export type DragPayload =
  | { kind: 'chip'; assignmentId: string; athleteId: string; fromDate: string; name: string; plannedWorkoutId?: string | null }
  | { kind: 'template'; templateId: string; name: string }
  // A week-autofill ghost chip: not saved yet, moves to another free day of the same athlete.
  | { kind: 'ghost'; athleteId: string; fromDate: string; name: string };

export type DropTarget = { athleteId: string; date: string };

export type BoardDropAssignment = {
  assignedWorkoutId: string;
  athleteId: string;
  scheduledDate: string;
  plannedWorkoutId?: string | null;
  status?: string | null;
};

export type BoardDropResult =
  | { kind: 'move'; assignmentId: string; fromDate: string; toDate: string }
  | { kind: 'schedule'; templateId: string; athleteId: string; date: string }
  | { kind: 'ghost'; athleteId: string; fromDate: string; toDate: string }
  | { kind: 'none' }
  | { kind: 'invalid'; reason: string };

/** English keys: render with t(). */
export const OTHER_ATHLETE_REASON = tk('A workout stays with its athlete. Drop it on another day in the same row.');
export const DUPLICATE_DAY_REASON = tk('This workout is already on that day.');

/** Resolves a drop on a cell. `assignments` is the loaded week, used to block duplicates. */
export function resolveBoardDrop(
  payload: DragPayload | null,
  target: DropTarget | null,
  assignments: readonly BoardDropAssignment[] = [],
): BoardDropResult {
  if (!payload || !target) return { kind: 'none' };
  if (payload.kind === 'template') {
    return { kind: 'schedule', templateId: payload.templateId, athleteId: target.athleteId, date: target.date };
  }
  if (target.athleteId !== payload.athleteId) return { kind: 'invalid', reason: OTHER_ATHLETE_REASON };
  if (target.date === payload.fromDate) return { kind: 'none' };
  if (payload.kind === 'ghost') return { kind: 'ghost', athleteId: payload.athleteId, fromDate: payload.fromDate, toDate: target.date };
  // The backend refuses a second active copy of the same workout for the athlete on that day.
  const duplicate = Boolean(payload.plannedWorkoutId) && assignments.some((item) =>
    item.assignedWorkoutId !== payload.assignmentId
    && item.athleteId === payload.athleteId
    && item.plannedWorkoutId === payload.plannedWorkoutId
    && (item.scheduledDate || '').slice(0, 10) === target.date
    && (item.status ?? 'assigned') !== 'cancelled');
  if (duplicate) return { kind: 'invalid', reason: DUPLICATE_DAY_REASON };
  return { kind: 'move', assignmentId: payload.assignmentId, fromDate: payload.fromDate, toDate: target.date };
}

/** The drop preview: what dropping here would do, in a few words. */
export function describeDropPreview(result: BoardDropResult): { valid: boolean; label: string } {
  switch (result.kind) {
    case 'move':
      return { valid: true, label: t('Move to {day}', { day: formatDayLabel(result.toDate) }) };
    case 'schedule':
      return { valid: true, label: t('Schedule on {day}', { day: formatDayLabel(result.date) }) };
    case 'ghost':
      return { valid: true, label: t('Move to {day}', { day: formatDayLabel(result.toDate) }) };
    case 'invalid':
      return { valid: false, label: t(result.reason) };
    default:
      return { valid: false, label: '' };
  }
}

/** Moves one assignment to `toDate` in a copy of the list (the optimistic step). */
export function applyMove<T extends BoardDropAssignment>(assignments: readonly T[], assignmentId: string, toDate: string): T[] {
  return assignments.map((item) => (item.assignedWorkoutId === assignmentId ? { ...item, scheduledDate: toDate } : item));
}

/** Puts the assignment back on `fromDate` (rollback after an error, or Undo). */
export function rollbackMove<T extends BoardDropAssignment>(assignments: readonly T[], assignmentId: string, fromDate: string): T[] {
  return applyMove(assignments, assignmentId, fromDate);
}

/** Swaps the server copy in after a move, keeping the rest of the list. */
export function replaceAssignment<T extends BoardDropAssignment>(assignments: readonly T[], updated: T): T[] {
  return assignments.map((item) => (item.assignedWorkoutId === updated.assignedWorkoutId ? updated : item));
}

let pendingCounter = 0;

/** A placeholder chip for a schedule drop, shown until the backend answers. */
export function createPendingAssignment(input: { templateId: string; name: string; athleteId: string; date: string }, now: Date = new Date()) {
  pendingCounter += 1;
  return {
    assignedWorkoutId: `${PENDING_ID_PREFIX}${input.templateId}:${input.athleteId}:${input.date}:${pendingCounter}`,
    athleteId: input.athleteId,
    scheduledDate: input.date,
    name: input.name,
    status: 'assigned',
    sourceTemplateId: input.templateId,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };
}

/** Replaces the placeholder with the created assignments (or just drops it when `created` is empty). */
export function resolvePending<T extends BoardDropAssignment>(assignments: readonly T[], pendingId: string, created: readonly T[]): T[] {
  const index = assignments.findIndex((item) => item.assignedWorkoutId === pendingId);
  const rest = assignments.filter((item) => item.assignedWorkoutId !== pendingId);
  if (created.length === 0) return rest;
  const known = new Set(rest.map((item) => item.assignedWorkoutId));
  const fresh = created.filter((item) => !known.has(item.assignedWorkoutId));
  if (index < 0) return [...rest, ...fresh];
  return [...rest.slice(0, index), ...fresh, ...rest.slice(index)];
}

/** Removes the given assignments (Undo of a schedule drop after the cancel succeeded). */
export function removeAssignments<T extends BoardDropAssignment>(assignments: readonly T[], ids: readonly string[]): T[] {
  const drop = new Set(ids);
  return assignments.filter((item) => !drop.has(item.assignedWorkoutId));
}

export type BoardUndo =
  | { kind: 'move'; assignmentId: string; fromDate: string; toDate: string; name: string }
  | { kind: 'schedule'; assignmentIds: string[]; name: string };

/** The toast after a successful drop. */
export function describeBoardChange(undo: BoardUndo, athleteName: string): string {
  if (undo.kind === 'move') return t('Moved {name} to {day}.', { name: undo.name, day: formatDayLabel(undo.toDate) });
  return t('Scheduled {name} for {athlete}. Send it to Garmin with the button above.', { name: undo.name, athlete: athleteName });
}

/** The toast after Undo worked. */
export function describeUndone(undo: BoardUndo): string {
  return undo.kind === 'move'
    ? t('{name} is back on {day}.', { name: undo.name, day: formatDayLabel(undo.fromDate) })
    : t('{name} was removed.', { name: undo.name });
}
