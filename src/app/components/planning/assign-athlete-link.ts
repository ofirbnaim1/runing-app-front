// "Schedule workout" from one athlete's page: the athlete travels to the Library as
// ?athleteId=…, and the schedule dialog opens with that athlete already chosen. Old links to
// Planned Workouts keep the same parameter and still preselect the athlete there.

export const LIBRARY_PATH = '/planning/templates';
export const PLANNED_WORKOUTS_PATH = '/planning/planned-workouts';
export const ASSIGN_ATHLETE_PARAM = 'athleteId';

/** "/planning/templates?athleteId=a1", or the plain Library path without an athlete. */
export function buildAssignWorkoutPath(athleteId: string | null | undefined): string {
  const id = athleteId?.trim() || '';
  if (!id) return LIBRARY_PATH;
  return `${LIBRARY_PATH}?${new URLSearchParams({ [ASSIGN_ATHLETE_PARAM]: id }).toString()}`;
}

/** The requested athlete id from a query string or URLSearchParams; '' when absent. */
export function readAssignAthleteId(search: string | URLSearchParams): string {
  const params = typeof search === 'string' ? new URLSearchParams(search) : search;
  return params.get(ASSIGN_ATHLETE_PARAM)?.trim() || '';
}

/** The requested athlete, only when they are one of the athletes the dialog can offer. */
export function findPreselectedAthlete<TAthlete extends { athleteId: string }>(
  athletes: readonly TAthlete[],
  athleteId: string,
): TAthlete | null {
  if (!athleteId) return null;
  return athletes.find((athlete) => athlete.athleteId === athleteId) ?? null;
}

/** Router state for "New workout" links: the Library opens the builder straight away. */
export const NEW_LIBRARY_WORKOUT_STATE = { createWorkout: true } as const;

export function wantsNewLibraryWorkout(state: unknown): boolean {
  return Boolean(state && typeof state === 'object' && (state as { createWorkout?: unknown }).createWorkout === true);
}
