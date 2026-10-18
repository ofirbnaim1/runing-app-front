// Editing ONE athlete's scheduled workout ("edit for this workout"). Pure helpers, no React.

import type { AssignedWorkout, UpdateAssignmentContentRequest, CreateWorkoutTemplateRequest } from '../../api/planning-contracts.ts';
import { t } from '../../i18n/i18n.ts';
import { resolveBuilderCode, resolveBuilderName, toPlanSteps, type WorkoutBuilderValue } from './workout-builder-state.ts';

/** Only a scheduled workout can be edited: not completed (or linked to a run), not cancelled. */
export function canEditAssignmentContent(assignment: Pick<AssignedWorkout, 'status' | 'deliveryStatus'> | null | undefined): boolean {
  if (!assignment) return false;
  const status = (assignment.status ?? '').trim().toLowerCase();
  const delivery = (assignment.deliveryStatus ?? '').trim().toLowerCase();
  return status === 'assigned' && delivery !== 'completed';
}

/** The workout is (or may be) on the athlete's watch, so a save replaces it there. */
export function isOnAthleteWatch(assignment: Pick<AssignedWorkout, 'deliveryStatus' | 'garminWorkoutId' | 'garminScheduleId'>): boolean {
  const delivery = (assignment.deliveryStatus ?? '').trim().toLowerCase();
  return delivery === 'sent' || delivery === 'completed' || Boolean(assignment.garminWorkoutId) || Boolean(assignment.garminScheduleId);
}

export function buildContentPayload(
  value: WorkoutBuilderValue,
  owner: { clubId: string; coachEmail: string },
): UpdateAssignmentContentRequest {
  return {
    clubId: owner.clubId,
    coachEmail: owner.coachEmail,
    name: resolveBuilderName(value),
    code: resolveBuilderCode(value),
    workoutType: value.workoutType,
    description: value.description.trim(),
    notes: value.notes.trim(),
    steps: toPlanSteps(value.steps),
  };
}

/** The create-template request for "also save as a new library workout". `clientRequestId` makes retries safe. */
export function buildLibraryCopyPayload(
  value: WorkoutBuilderValue,
  copy: { name: string; folderId: string },
  owner: { clubId: string; coachEmail: string },
  clientRequestId: string,
): CreateWorkoutTemplateRequest {
  return {
    clubId: owner.clubId,
    coachEmail: owner.coachEmail,
    clientRequestId,
    name: copy.name.trim(),
    notes: value.notes.trim(),
    description: value.description.trim(),
    workoutType: value.workoutType,
    code: resolveBuilderCode(value),
    folderId: copy.folderId,
    steps: toPlanSteps(value.steps),
  };
}

/** The line shown above the form: the edit is for this athlete only. */
export function customizeBannerText(athleteName: string): string {
  return t('Changes apply only to {name}’s workout — the library workout will not change.', {
    name: athleteName.trim() || t('this athlete'),
  });
}

export type ContentSaveOutcome = {
  /** "Updated for {name} only." plus the library line when a copy was made. */
  message: string;
  /** Set when the athlete's watch could not be updated; the edit itself is saved. */
  garminWarning: string;
};

export function describeContentSave(
  updated: Pick<AssignedWorkout, 'deliveryStatus'>,
  wasOnWatch: boolean,
  athleteName: string,
  libraryName: string | null,
): ContentSaveOutcome {
  const name = athleteName.trim() || t('this athlete');
  const base = libraryName
    ? t('Updated for {name} only, and saved to the library as “{library}”.', { name, library: libraryName })
    : t('Updated for {name} only.', { name });
  const failed = wasOnWatch && (updated.deliveryStatus ?? '').toLowerCase() === 'failed';
  return {
    message: base,
    garminWarning: failed
      ? t('The new version could not be sent to Garmin. The edit is saved; resend it from Scheduled workouts.')
      : '',
  };
}

/** Merge an edited assignment into a list, keeping everything else as is. */
export function replaceAssignment<T extends { assignedWorkoutId: string }>(list: readonly T[], updated: T): T[] {
  return list.map((item) => (item.assignedWorkoutId === updated.assignedWorkoutId ? { ...item, ...updated } : item));
}
