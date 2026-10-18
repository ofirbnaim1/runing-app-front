import { withBackNavigation, type BackNavigationTarget } from '../../navigation/backNavigation.ts';
import { t } from '../../i18n/i18n.ts';
import { GLOSSARY } from '../../copy/glossary.ts';

// Where a row on the coach's Scheduled Workouts list opens. A workout with a linked run opens the
// run's detail (planned vs actual); anything else opens the planned workout itself. The route state
// carries the athlete and club because a coach has no athlete context of their own.

export const SCHEDULED_WORKOUTS_ORIGIN: BackNavigationTarget = { to: '/planning/assignments', label: GLOSSARY.scheduledWorkouts };

export type AssignmentRowSource = {
  assignedWorkoutId?: string | null;
  athleteEmail?: string | null;
  name?: string | null;
  plannedWorkoutKey?: string | null;
  garminActivityId?: string | null;
};

export type AssignmentRowLink = {
  kind: 'result' | 'planned';
  to: string;
  /** Screen-reader suffix for the row link, e.g. "Tempo, view result". */
  label: string;
  state: Record<string, unknown>;
};

/** null when the row cannot be opened (no athlete, or neither a run nor an assignment id). */
export function resolveAssignmentRowLink(
  assignment: AssignmentRowSource,
  clubId: string,
  origin: BackNavigationTarget = SCHEDULED_WORKOUTS_ORIGIN,
  /** Shown in the coach's "edit for this workout" notice; only sent when known. */
  athleteName?: string,
): AssignmentRowLink | null {
  const athleteEmail = assignment.athleteEmail?.trim() || '';
  if (!athleteEmail) return null;

  const activityId = assignment.garminActivityId?.trim() || '';
  if (activityId) {
    const plannedWorkoutKey = assignment.plannedWorkoutKey?.trim() || null;
    return {
      kind: 'result',
      to: `/workout/${encodeURIComponent(activityId)}`,
      label: t('Workout details'),
      state: withBackNavigation({
        workoutTitle: assignment.name?.trim() || null,
        comparisonAvailable: Boolean(plannedWorkoutKey),
        plannedWorkoutKey,
        athleteEmail,
        clubId,
        source: 'coach-scheduled-workouts',
      }, origin),
    };
  }

  const assignedWorkoutId = assignment.assignedWorkoutId?.trim() || '';
  if (!assignedWorkoutId) return null;

  return {
    kind: 'planned',
    to: `/workouts/scheduled/${encodeURIComponent(assignedWorkoutId)}`,
    label: t('View workout'),
    state: withBackNavigation({
      athleteEmail,
      clubId,
      source: 'coach-scheduled-workouts',
      ...(athleteName?.trim() ? { athleteName: athleteName.trim() } : {}),
    }, origin),
  };
}
