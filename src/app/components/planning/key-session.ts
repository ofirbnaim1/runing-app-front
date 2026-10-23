// Key sessions (B5): a coach marks the workouts that matter most; missing one raises
// `missed_key_session` in Needs attention. Pure, no React, so it runs under `node --test`.

import { t } from '../../i18n/i18n.ts';

type KeySessionLike = { isKeySession?: boolean | null };

/** Only an explicit `true` counts; older backends send nothing. */
export function isKeySession(assignment: KeySessionLike | null | undefined): boolean {
  return assignment?.isKeySession === true;
}

/**
 * The ONE place for "quality and long workouts are key sessions by default" (mirrors the backend
 * WorkoutTypes.IsKeyByDefault). Not key: easy, recovery, strides, runwalk, other.
 */
const KEY_WORKOUT_TYPES: ReadonlySet<string> = new Set([
  'threshold', 'tempo', 'intervals', 'repetitions', 'fartlek', 'progression', 'hills', 'marathon_pace', 'half_marathon', 'test', 'race', 'long',
]);
const KEY_CODE_PREFIXES: ReadonlySet<string> = new Set([
  'THRS', 'TMPO', 'INTV', 'REPS', 'FRTK', 'PROG', 'HILL', 'MPCE', 'HALF', 'TEST', 'RACE', 'LONG',
]);

/** Default value of the key-session control for a workout type; an empty/other type falls back to the 4-letter code prefix. */
export function isKeyByDefault(workoutType?: string | null, code?: string | null): boolean {
  const type = (workoutType ?? '').trim();
  if (type && type !== 'other') return KEY_WORKOUT_TYPES.has(type);
  const prefix = (code ?? '').trim();
  if (prefix.length < 4) return false;
  return KEY_CODE_PREFIXES.has(prefix.slice(0, 4).toUpperCase()) && (prefix.length === 4 || !/\p{L}/u.test(prefix[4]));
}

/** The row-menu action for the current state. */
export function getKeySessionMenuLabel(isKey: boolean): string {
  return isKey ? t('Unmark key session') : t('Mark as key session');
}

/** A cancelled workout is not marked or unmarked. */
export function canToggleKeySession(assignment: { status?: string | null } | null | undefined): boolean {
  return Boolean(assignment) && (assignment?.status ?? '').trim().toLowerCase() !== 'cancelled';
}

/** Copy of the list with one workout's key flag set; other workouts and fields are untouched. */
export function applyKeySession<T extends { assignedWorkoutId: string } & KeySessionLike>(
  assignments: ReadonlyArray<T>,
  assignedWorkoutId: string,
  isKey: boolean,
): T[] {
  return assignments.map((assignment) => (
    assignment.assignedWorkoutId === assignedWorkoutId ? { ...assignment, isKeySession: isKey } : assignment
  ));
}

/** "Tempo 8 km is now a key session." */
export function describeKeySessionChange(name: string, isKey: boolean): string {
  const workout = name.trim() || t('This workout');
  return isKey ? t('{workout} is now a key session.', { workout }) : t('{workout} is no longer a key session.', { workout });
}
