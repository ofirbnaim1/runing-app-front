import type {
  AssignedWorkout,
  CreateWorkoutAssignmentRequest,
  UpdateAssignmentContentRequest,
  WorkoutTemplate,
} from '../../api/planning-contracts.ts';
import { t } from '../../i18n/i18n.ts';
import { formatDayLabel } from '../planning/schedule-weeks.ts';

// S7-06: what the menu of a workout on the board does, as plain data. The screen sends these through
// the existing endpoints: content PUT (replace), schedule POST (duplicate), cancel (remove).

type Owner = { clubId: string; coachEmail: string };

export type BoardMenuAction = 'open' | 'replace' | 'move' | 'duplicate' | 'draft' | 'remove';

/** Menu order. A finished or cancelled workout can only be opened. 'draft' (off Garmin, same day) only for one
 * already sent (or failed) from today on. */
export function availableBoardActions(
  assignment: Pick<AssignedWorkout, 'status'> & Partial<Pick<AssignedWorkout, 'deliveryStatus' | 'scheduledDate'>>,
  pending: boolean,
  today = '',
): BoardMenuAction[] {
  if (pending) return [];
  if ((assignment.status ?? 'assigned') !== 'assigned') return ['open'];
  const onGarmin = assignment.deliveryStatus === 'sent' || assignment.deliveryStatus === 'failed';
  const upcoming = (assignment.scheduledDate ?? '').slice(0, 10) >= today;
  return onGarmin && upcoming
    ? ['open', 'replace', 'move', 'duplicate', 'draft', 'remove']
    : ['open', 'replace', 'move', 'duplicate', 'remove'];
}

/** The content of a Library workout as the body of PUT assignments/{id}/content. */
export function templateContentPayload(template: WorkoutTemplate, owner: Owner): UpdateAssignmentContentRequest {
  return {
    ...owner,
    name: template.name,
    code: template.code ?? '',
    workoutType: template.workoutType ?? 'other',
    description: template.description ?? '',
    notes: template.notes ?? '',
    steps: template.steps ?? [],
  };
}

/** The assignment's own content, to put it back after Undo of a replace. */
export function assignmentContentPayload(assignment: AssignedWorkout, owner: Owner): UpdateAssignmentContentRequest {
  return {
    ...owner,
    name: assignment.name,
    code: assignment.code ?? '',
    workoutType: assignment.workoutType ?? 'other',
    description: assignment.description ?? '',
    notes: assignment.notes ?? '',
    steps: assignment.resolvedSteps ?? [],
  };
}

export type DuplicateSource = { kind: 'template'; id: string } | { kind: 'planned'; id: string } | null;

/** Which endpoint can create another copy: the Library workout it came from, else its planned-workout snapshot. */
export function duplicateSource(assignment: Pick<AssignedWorkout, 'sourceTemplateId' | 'plannedWorkoutId'>): DuplicateSource {
  if (assignment.sourceTemplateId) return { kind: 'template', id: assignment.sourceTemplateId };
  if (assignment.plannedWorkoutId) return { kind: 'planned', id: assignment.plannedWorkoutId };
  return null;
}

export function duplicateRequest(assignment: Pick<AssignedWorkout, 'athleteId'>, date: string, owner: Owner): CreateWorkoutAssignmentRequest {
  return { ...owner, scheduledDate: date, athleteId: assignment.athleteId };
}

export function describeReplaced(oldName: string, newName: string): string {
  return t('Replaced {old} with {name}.', { old: oldName, name: newName });
}

export function describeDuplicated(name: string, date: string): string {
  return t('Copied {name} to {day}.', { name, day: formatDayLabel(date) });
}

export function describeRemoved(name: string): string {
  return t('{name} was removed.', { name });
}

/** The workout card's שליחה ל-Garmin: assigned, ahead, and not on the watch yet (or the last send failed). */
export function canSendToGarmin(assignment: Pick<AssignedWorkout, 'status' | 'scheduledDate' | 'deliveryStatus'>, today: string): boolean {
  const delivery = (assignment.deliveryStatus ?? '').toLowerCase();
  return (assignment.status ?? 'assigned') === 'assigned'
    && assignment.scheduledDate.slice(0, 10) >= today
    && (delivery === 'not_sent' || delivery === 'failed' || delivery === '');
}
