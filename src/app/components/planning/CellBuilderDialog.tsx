import { useState } from 'react';
import { t } from '../../i18n/i18n.ts';
import { createWorkoutTemplate, updateWorkoutTemplate } from '../../api/coach';
import { toApiError } from '../../api/client';
import type { WorkoutTemplate, WorkoutTemplateFolder } from '../../api/planning-contracts';
import { builderValueFromTemplate, emptyBuilderValue, resolveBuilderCode, resolveBuilderName, toPlanSteps, validateBuilderValue, type WorkoutBuilderValue } from './workout-builder-state';
import { WorkoutBuilderDialog } from './WorkoutBuilderDialog';
import { liveWorkoutCode } from './workout-code';
import { builderOnceTemplate, typeFolderId } from '../coach-board/assign-families';
import { useIsDesktopShell } from '../shell/ShellSlots';
import { stepsToBlocks } from './workout-blocks';
import { PhoneWorkoutBuilder } from './PhoneWorkoutBuilder';
import type { CellChoice } from './FamilyMatrixPane';
import type { BuilderPaceAthlete } from './builder-pace-preview';

type CellBuilderDialogProps = {
  /** null: a new workout from scratch (the phone's "Other" tile). */
  choice: CellChoice | null;
  owner: { clubId: string; coachEmail: string };
  folders: ReadonlyArray<WorkoutTemplateFolder>;
  /** The Library, for the "same code" notice. */
  library: ReadonlyArray<WorkoutTemplate>;
  saveLabel: string;
  /** `isNew`: a new Library workout, not the family's own one kept (or its texts updated). */
  onSaved: (saved: WorkoutTemplate, isNew: boolean) => void;
  /** The phone's "חד-פעמי": a stand-in assigned without staying in the Library. */
  onOnce?: (stand: WorkoutTemplate) => void;
  onClose: () => void;
  /** The board's athletes: the coach picks whose paces the builder shows, as in the Library. */
  paceAthletes?: ReadonlyArray<BuilderPaceAthlete>;
};

/**
 * "Edit" on a matrix cell nobody saved yet, outside the Library screen (assign step 1, the board's families tab):
 * the block builder opens with the cell's workout, so the coach can add another set (4×800 then 4×300).
 * Saving files it in its type's folder. A family card with a saved workout opens that workout: the same structure
 * goes on with it (its texts updated when changed), another structure is a new workout.
 */
export function CellBuilderDialog({ choice, owner, folders, library, saveLabel, onSaved, onOnce, onClose, paceAthletes = [] }: CellBuilderDialogProps) {
  const phone = !useIsDesktopShell();
  const origin = choice?.template ?? null;
  const [initial] = useState<WorkoutBuilderValue>(() => (origin ? builderValueFromTemplate(origin) : choice ? {
    ...emptyBuilderValue(),
    workoutType: choice.family.form?.type ?? '',
    steps: toPlanSteps(choice.cell.steps),
  } : emptyBuilderValue()));
  const [value, setValue] = useState<WorkoutBuilderValue>(initial);
  const [requestId] = useState(() => crypto.randomUUID());
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const save = async () => {
    const invalid = validateBuilderValue(value);
    if (invalid) {
      setError(invalid);
      return;
    }
    const payload = {
      ...owner,
      name: resolveBuilderName(value),
      code: resolveBuilderCode(value),
      notes: value.notes.trim(),
      description: value.description.trim(),
      workoutType: value.workoutType,
      steps: toPlanSteps(value.steps),
    };
    setSaving(true);
    try {
      const sameStructure = value.workoutType === initial.workoutType && JSON.stringify(value.steps) === JSON.stringify(initial.steps);
      if (origin && sameStructure) {
        const untouched = payload.name === resolveBuilderName(initial) && payload.code === resolveBuilderCode(initial)
          && payload.notes === initial.notes.trim() && payload.description === initial.description.trim() && value.folderId === initial.folderId;
        onSaved(untouched ? origin : await updateWorkoutTemplate(origin.templateId, { ...payload, folderId: value.folderId || origin.folderId || '' }), false);
        return;
      }
      const saved = await createWorkoutTemplate({
        ...payload,
        clientRequestId: requestId,
        folderId: value.folderId || typeFolderId(folders, value.workoutType),
      });
      onSaved(saved, true);
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setSaving(false);
    }
  };

  const once = () => {
    const invalid = validateBuilderValue(value);
    if (invalid) {
      setError(invalid);
      return;
    }
    onOnce?.(builderOnceTemplate({
      name: resolveBuilderName(value),
      code: resolveBuilderCode(value),
      notes: value.notes.trim(),
      description: value.description.trim(),
      workoutType: value.workoutType,
      steps: toPlanSteps(value.steps),
    }, owner));
  };
  const findDuplicate = (code: string) => library.find((template) => liveWorkoutCode(template) === code)?.name ?? null;

  // A phone builds block workouts in the grouped-list builder; an old structure keeps the dialog's read-only view.
  if (phone && stepsToBlocks(value.steps)) {
    return (
      <PhoneWorkoutBuilder
        title={origin ? origin.name : t('Create library workout')}
        value={value}
        onChange={(next) => { setValue(next); setError(''); }}
        folders={folders}
        defaultFolderId={(type) => typeFolderId(folders, type)}
        duplicateName={findDuplicate(value.code)}
        error={error}
        saving={saving}
        saveLabel={saveLabel}
        onSave={() => void save()}
        onOnce={onOnce ? once : undefined}
        onClose={onClose}
        paceAthletes={paceAthletes}
      />
    );
  }

  return (
    <WorkoutBuilderDialog
      open
      onOpenChange={(open) => { if (!open) onClose(); }}
      title={origin ? origin.name : t('Create library workout')}
      subtitle={t('Library workouts are reusable. Editing them affects future uses only.')}
      value={value}
      onChange={(next) => { setValue(next); setError(''); }}
      customFolders={folders}
      showFolder
      error={error}
      saving={saving}
      saveLabel={saveLabel}
      onSave={() => void save()}
      findDuplicate={findDuplicate}
      paceAthletes={paceAthletes}
    />
  );
}
