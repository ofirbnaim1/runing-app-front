// "Schedule workout" from one athlete's page: the athlete travels to the Library as
// ?athleteId=…, and the schedule dialog opens with that athlete already chosen. Old links to
// Planned Workouts keep the same parameter and still preselect the athlete there.

export const LIBRARY_PATH = '/planning/templates';
/** The assign flow, reached from the Library's "Assign" (paces and athletes → day); `?week=` opens a week. */
export const ASSIGN_PATH = '/planning/assign';
export const PLANNED_WORKOUTS_PATH = '/planning/planned-workouts';
export const ASSIGN_ATHLETE_PARAM = 'athleteId';
export const ASSIGN_DATE_PARAM = 'date';

/**
 * "/planning/templates?athleteId=a1", or the plain Library path without an athlete.
 * With a day (YYYY-MM-DD) the schedule dialog also starts on that day ("+" on an empty day); `week` is the board's
 * week, kept for the assign flow the Library leads to.
 */
export function buildAssignWorkoutPath(athleteId: string | null | undefined, date?: string | null, week?: string | null): string {
  const params = new URLSearchParams();
  const id = athleteId?.trim() || '';
  if (id) params.set(ASSIGN_ATHLETE_PARAM, id);
  const day = date?.trim() || '';
  if (id && /^\d{4}-\d{2}-\d{2}$/.test(day)) params.set(ASSIGN_DATE_PARAM, day);
  if (week && /^\d{4}-\d{2}-\d{2}$/.test(week)) params.set(ASSIGN_WEEK_PARAM, week);
  const query = params.toString();
  return query ? `${LIBRARY_PATH}?${query}` : LIBRARY_PATH;
}

export const ASSIGN_WEEK_PARAM = 'week';

/** "Assign" in the Library: the assign flow with that workout, for the athlete, day and week the Library was opened for. */
export function assignPathFromLibrary(search: string | URLSearchParams, workout: { templateId?: string; cellKey?: string }): string {
  const params = typeof search === 'string' ? new URLSearchParams(search) : search;
  const athleteId = readAssignAthleteId(params);
  const week = params.get(ASSIGN_WEEK_PARAM)?.trim() || '';
  return buildAssignFlowPath({ ...workout, week: /^\d{4}-\d{2}-\d{2}$/.test(week) ? week : undefined, athleteId, date: athleteId ? readAssignDate(params) : '' });
}

/** The requested day (YYYY-MM-DD) from a query string; '' when absent or malformed. */
export function readAssignDate(search: string | URLSearchParams): string {
  const params = typeof search === 'string' ? new URLSearchParams(search) : search;
  const day = params.get(ASSIGN_DATE_PARAM)?.trim() || '';
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : '';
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

/** Router state for "Edit" / "Duplicate" on a board Library card: the Library opens that workout's builder. */
export type LibraryAction = { kind: 'edit' | 'duplicate'; templateId: string };

export function libraryActionState(kind: LibraryAction['kind'], templateId: string): { libraryAction: LibraryAction } {
  return { libraryAction: { kind, templateId } };
}

export function readLibraryAction(state: unknown): LibraryAction | null {
  if (!state || typeof state !== 'object') return null;
  const action = (state as { libraryAction?: unknown }).libraryAction;
  if (!action || typeof action !== 'object') return null;
  const { kind, templateId } = action as { kind?: unknown; templateId?: unknown };
  if ((kind !== 'edit' && kind !== 'duplicate') || typeof templateId !== 'string' || !templateId) return null;
  return { kind, templateId };
}

export const ASSIGN_TEMPLATE_PARAM = 'template';
export const ASSIGN_CELL_PARAM = 'cell';

/**
 * What the assign flow opens with: a Library workout (step 2, entry ב), a catalog cell (an easy or recovery run, a
 * board run that is never saved in the Library) and/or one athlete on one day (entry ג).
 */
export type AssignFlowPreset = { templateId: string; cellKey: string; athleteId: string; date: string };

/** "/planning/assign?week=…&template=…|cell=…&athleteId=…&date=…" with only the parts given. */
export function buildAssignFlowPath(preset: { week?: string; templateId?: string; cellKey?: string; athleteId?: string; date?: string }): string {
  const params = new URLSearchParams();
  if (preset.week) params.set('week', preset.week);
  if (preset.templateId) params.set(ASSIGN_TEMPLATE_PARAM, preset.templateId);
  else if (preset.cellKey) params.set(ASSIGN_CELL_PARAM, preset.cellKey);
  if (preset.athleteId) params.set(ASSIGN_ATHLETE_PARAM, preset.athleteId);
  if (preset.date && /^\d{4}-\d{2}-\d{2}$/.test(preset.date)) params.set(ASSIGN_DATE_PARAM, preset.date);
  const query = params.toString();
  return query ? `${ASSIGN_PATH}?${query}` : ASSIGN_PATH;
}

export function readAssignFlowPreset(search: string | URLSearchParams): AssignFlowPreset | null {
  const params = typeof search === 'string' ? new URLSearchParams(search) : search;
  const preset = {
    templateId: params.get(ASSIGN_TEMPLATE_PARAM)?.trim() || '',
    cellKey: params.get(ASSIGN_CELL_PARAM)?.trim() || '',
    athleteId: readAssignAthleteId(params),
    date: readAssignDate(params),
  };
  return preset.templateId || preset.cellKey || preset.athleteId || preset.date ? preset : null;
}
