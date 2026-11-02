// "Schedule workout" from one athlete's page or a board day: the assign flow opens on its first step (בחירה) with the
// athlete (and the day) already chosen, as ?athleteId=…&date=…. Old links to Planned Workouts keep the same parameter
// and still preselect the athlete there.

export const LIBRARY_PATH = '/planning/templates';
/** The assign flow, reached from the Library's "Assign" (paces and athletes → day); `?week=` opens a week. */
export const ASSIGN_PATH = '/planning/assign';
export const PLANNED_WORKOUTS_PATH = '/planning/planned-workouts';
export const ASSIGN_ATHLETE_PARAM = 'athleteId';
export const ASSIGN_DATE_PARAM = 'date';

/**
 * "/planning/assign?athleteId=a1", or the plain assign flow without an athlete (step 1, choose a workout).
 * With a day (YYYY-MM-DD) the flow also starts on that day ("+" on an empty day); `week` is the board's week.
 */
export function buildAssignWorkoutPath(athleteId: string | null | undefined, date?: string | null, week?: string | null, back?: string): string {
  const params = new URLSearchParams();
  const id = athleteId?.trim() || '';
  if (id) params.set(ASSIGN_ATHLETE_PARAM, id);
  const day = date?.trim() || '';
  if (id && /^\d{4}-\d{2}-\d{2}$/.test(day)) params.set(ASSIGN_DATE_PARAM, day);
  if (week && /^\d{4}-\d{2}-\d{2}$/.test(week)) params.set(ASSIGN_WEEK_PARAM, week);
  const backPath = safeBackPath(back);
  if (backPath) params.set(ASSIGN_BACK_PARAM, backPath);
  const query = params.toString();
  return query ? `${ASSIGN_PATH}?${query}` : ASSIGN_PATH;
}

export const ASSIGN_WEEK_PARAM = 'week';

/** A Library row: the assign flow with that workout (step 2), for the athlete, day and week the Library was opened for. */
export function assignPathFromLibrary(search: string | URLSearchParams, workout: { templateId?: string; cellKey?: string; newType?: string }): string {
  const params = typeof search === 'string' ? new URLSearchParams(search) : search;
  const athleteId = readAssignAthleteId(params);
  const week = params.get(ASSIGN_WEEK_PARAM)?.trim() || '';
  return buildAssignFlowPath({ ...workout, week: /^\d{4}-\d{2}-\d{2}$/.test(week) ? week : undefined, athleteId, date: athleteId ? readAssignDate(params) : '', from: 'library' });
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
export type LibraryAction = { kind: 'edit' | 'duplicate' | 'move' | 'delete'; templateId: string };

export function libraryActionState(kind: LibraryAction['kind'], templateId: string): { libraryAction: LibraryAction } {
  return { libraryAction: { kind, templateId } };
}

export function readLibraryAction(state: unknown): LibraryAction | null {
  if (!state || typeof state !== 'object') return null;
  const action = (state as { libraryAction?: unknown }).libraryAction;
  if (!action || typeof action !== 'object') return null;
  const { kind, templateId } = action as { kind?: unknown; templateId?: unknown };
  if ((kind !== 'edit' && kind !== 'duplicate' && kind !== 'move' && kind !== 'delete') || typeof templateId !== 'string' || !templateId) return null;
  return { kind, templateId };
}

export const ASSIGN_TEMPLATE_PARAM = 'template';
export const ASSIGN_CELL_PARAM = 'cell';
/** "New workout" of a type (`new=intervals`): the flow's editor starts from that type's blank workout. */
export const ASSIGN_NEW_PARAM = 'new';
/** Where the flow was opened from, for its close (`from=library`: back to the Library; `from=athletes`: back to the
 * athletes list; otherwise the board). */
export const ASSIGN_FROM_PARAM = 'from';
/** החלפת אימון / שכפול on the board's workout card: the workout the flow replaces (at בחירה) or copies (at ספורטאים). */
export const ASSIGN_REPLACE_PARAM = 'replace';
export const ASSIGN_DUPLICATE_PARAM = 'duplicate';
/** The athletes marked on the board ("שיבוץ ל־N"), comma-separated: the flow starts with exactly them. */
export const ASSIGN_ATHLETES_PARAM = 'athletes';
/** The in-app page the flow was opened from (`back=/planning/athletes?peek=a1`): its close returns exactly there. */
export const ASSIGN_BACK_PARAM = 'back';

/** Only an in-app path ("/planning/…"), never another site. */
export function safeBackPath(value: string | null | undefined): string {
  const path = value?.trim() || '';
  return path.startsWith('/') && !path.startsWith('//') && !path.includes('\\') ? path : '';
}

/**
 * What the assign flow opens with: a Library workout, a catalog cell (an easy or recovery cell is a board run that is
 * never saved in the Library) or a new workout of a type (all step 2), and/or one athlete on one day (board "+"), the
 * athletes marked on the board (with their day when it is one), or a board workout to replace or copy (its athlete
 * and day with it).
 */
export type AssignFlowPreset = { templateId: string; cellKey: string; newType: string; athleteId: string; athleteIds: string[]; date: string; from: string; replace: string; duplicate: string; back?: string };

/** "/planning/assign?week=…&template=…|cell=…|new=…&replace=…|duplicate=…&athleteId=…|athletes=…&date=…&from=…" with only the parts given. */
export function buildAssignFlowPath(preset: { week?: string; templateId?: string; cellKey?: string; newType?: string; replace?: string; duplicate?: string; athleteId?: string; athleteIds?: readonly string[]; date?: string; from?: string; back?: string }): string {
  const params = new URLSearchParams();
  if (preset.week) params.set('week', preset.week);
  if (preset.templateId) params.set(ASSIGN_TEMPLATE_PARAM, preset.templateId);
  else if (preset.cellKey) params.set(ASSIGN_CELL_PARAM, preset.cellKey);
  else if (preset.newType) params.set(ASSIGN_NEW_PARAM, preset.newType);
  if (preset.replace) params.set(ASSIGN_REPLACE_PARAM, preset.replace);
  else if (preset.duplicate) params.set(ASSIGN_DUPLICATE_PARAM, preset.duplicate);
  if (preset.athleteId) params.set(ASSIGN_ATHLETE_PARAM, preset.athleteId);
  else if (preset.athleteIds?.length) params.set(ASSIGN_ATHLETES_PARAM, [...new Set(preset.athleteIds)].join(','));
  if (preset.date && /^\d{4}-\d{2}-\d{2}$/.test(preset.date)) params.set(ASSIGN_DATE_PARAM, preset.date);
  if (preset.from) params.set(ASSIGN_FROM_PARAM, preset.from);
  const back = safeBackPath(preset.back);
  if (back) params.set(ASSIGN_BACK_PARAM, back);
  const query = params.toString();
  return query ? `${ASSIGN_PATH}?${query}` : ASSIGN_PATH;
}

export function readAssignFlowPreset(search: string | URLSearchParams): AssignFlowPreset | null {
  const params = typeof search === 'string' ? new URLSearchParams(search) : search;
  const preset = {
    templateId: params.get(ASSIGN_TEMPLATE_PARAM)?.trim() || '',
    cellKey: params.get(ASSIGN_CELL_PARAM)?.trim() || '',
    newType: params.get(ASSIGN_NEW_PARAM)?.trim() || '',
    athleteId: readAssignAthleteId(params),
    athleteIds: [...new Set((params.get(ASSIGN_ATHLETES_PARAM) ?? '').split(',').map((id) => id.trim()).filter(Boolean))],
    date: readAssignDate(params),
    from: params.get(ASSIGN_FROM_PARAM)?.trim() || '',
    replace: params.get(ASSIGN_REPLACE_PARAM)?.trim() || '',
    duplicate: params.get(ASSIGN_DUPLICATE_PARAM)?.trim() || '',
    back: safeBackPath(params.get(ASSIGN_BACK_PARAM)),
  };
  return preset.templateId || preset.cellKey || preset.newType || preset.athleteId || preset.athleteIds.length || preset.date || preset.replace || preset.duplicate ? preset : null;
}

/** The workout card's החלפת אימון / שכפול: the assign flow for that workout's athlete and day, back to the card on close. */
export function buildCardActionPath(kind: 'replace' | 'duplicate', assignment: { assignedWorkoutId: string; athleteId: string; scheduledDate: string }, week: string): string {
  return buildAssignFlowPath({ week, [kind]: assignment.assignedWorkoutId, athleteId: assignment.athleteId, date: assignment.scheduledDate.slice(0, 10), from: 'card' });
}
