import { createWorkoutTemplate, createWorkoutTemplateFolder } from '../../api/coach';
import type { WorkoutStep, WorkoutTemplate, WorkoutTemplateFolder } from '../../api/planning-contracts';
import { t } from '../../i18n/i18n';
import { createClientId } from '../../utils/clientId';
import { typeFolderId } from '../coach-board/assign-families';
import { WORKOUT_TYPE_LABELS } from './library-folders';
import { stepsToBlocks } from './workout-blocks';
import { toPlanSteps } from './workout-builder-state';
import { liveWorkoutCode, normalizeWorkoutType } from './workout-code';
import { describeWorkout } from './workout-description';

// A workout changed in the assign flow's "עריכה" step reaches the Library only on "שיבוץ" (approved 2026-10-31): under
// its code, in its type's folder (created on first use). A Library workout with the same code is used as it is, so
// assigning the same change twice never files it twice.

/** The active Library workout whose code is `code`, if there is one. */
export function sameCodeTemplate(templates: ReadonlyArray<WorkoutTemplate>, code: string): WorkoutTemplate | null {
  const wanted = code.trim();
  if (!wanted) return null;
  return templates.find((template) => template.status !== 'archived' && liveWorkoutCode(template).trim() === wanted) ?? null;
}

export type LibrarySave = { template: WorkoutTemplate; created: boolean; folder: WorkoutTemplateFolder | null };

export async function saveWorkoutToLibrary(input: {
  owner: { clubId: string; coachEmail: string };
  templates: ReadonlyArray<WorkoutTemplate>;
  folders: ReadonlyArray<WorkoutTemplateFolder>;
  workoutType: string;
  code: string;
  notes: string;
  steps: WorkoutStep[];
}): Promise<LibrarySave> {
  const existing = sameCodeTemplate(input.templates, input.code);
  if (existing) return { template: existing, created: false, folder: null };
  let folder: WorkoutTemplateFolder | null = null;
  let folderId = typeFolderId(input.folders, input.workoutType);
  const type = normalizeWorkoutType(input.workoutType);
  if (!folderId && type && type !== 'other') {
    try {
      folder = await createWorkoutTemplateFolder({ ...input.owner, name: t(WORKOUT_TYPE_LABELS[type]) });
      folderId = folder.folderId;
    } catch {
      /* Filed under "No folder"; the coach can move it later. */
    }
  }
  const template = await createWorkoutTemplate({
    ...input.owner,
    clientRequestId: createClientId(),
    name: input.code,
    code: input.code,
    notes: input.notes,
    description: describeWorkout(input.workoutType, stepsToBlocks(input.steps)),
    workoutType: input.workoutType,
    folderId,
    steps: toPlanSteps(input.steps),
  });
  return { template, created: true, folder };
}
