// "Assign workout" from one athlete's page: the athlete travels to Planned Workouts as
// ?athleteId=…, and the schedule dialog opens with that athlete already chosen.

export const PLANNED_WORKOUTS_PATH = '/planning/planned-workouts';
export const ASSIGN_ATHLETE_PARAM = 'athleteId';

/** "/planning/planned-workouts?athleteId=a1", or the plain path without an athlete. */
export function buildAssignWorkoutPath(athleteId: string | null | undefined): string {
  const id = athleteId?.trim() || '';
  if (!id) return PLANNED_WORKOUTS_PATH;
  return `${PLANNED_WORKOUTS_PATH}?${new URLSearchParams({ [ASSIGN_ATHLETE_PARAM]: id }).toString()}`;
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
