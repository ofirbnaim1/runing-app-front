import { useState } from 'react';
import { t } from '../../i18n/i18n.ts';
import { createWorkoutTemplate } from '../../api/coach';
import { toApiError } from '../../api/client';
import type { WorkoutTemplate, WorkoutTemplateFolder } from '../../api/planning-contracts';
import { emptyBuilderValue, resolveBuilderCode, resolveBuilderName, toPlanSteps, validateBuilderValue, type WorkoutBuilderValue } from './workout-builder-state';
import { WorkoutBuilderDialog } from './WorkoutBuilderDialog';
import { liveWorkoutCode } from './workout-code';
import { typeFolderId } from '../coach-board/assign-families';
import type { CellChoice } from './FamilyMatrixPane';

type CellBuilderDialogProps = {
  choice: CellChoice;
  owner: { clubId: string; coachEmail: string };
  folders: ReadonlyArray<WorkoutTemplateFolder>;
  /** The Library, for the "same code" notice. */
  library: ReadonlyArray<WorkoutTemplate>;
  saveLabel: string;
  onSaved: (saved: WorkoutTemplate) => void;
  onClose: () => void;
};

/**
 * "Edit" on a matrix cell nobody saved yet, outside the Library screen (assign step 1, the board's families tab):
 * the block builder opens with the cell's workout, so the coach can add another set (4×800 then 4×300).
 * Saving files it in its type's folder.
 */
export function CellBuilderDialog({ choice, owner, folders, library, saveLabel, onSaved, onClose }: CellBuilderDialogProps) {
  const [value, setValue] = useState<WorkoutBuilderValue>(() => ({
    ...emptyBuilderValue(),
    workoutType: choice.family.form?.type ?? '',
    steps: toPlanSteps(choice.cell.steps),
  }));
  const [requestId] = useState(() => crypto.randomUUID());
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const save = async () => {
    const invalid = validateBuilderValue(value);
    if (invalid) {
      setError(invalid);
      return;
    }
    setSaving(true);
    try {
      const saved = await createWorkoutTemplate({
        ...owner,
        clientRequestId: requestId,
        name: resolveBuilderName(value),
        code: resolveBuilderCode(value),
        notes: value.notes.trim(),
        description: value.description.trim(),
        workoutType: value.workoutType,
        folderId: value.folderId || typeFolderId(folders, value.workoutType),
        steps: toPlanSteps(value.steps),
      });
      onSaved(saved);
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <WorkoutBuilderDialog
      open
      onOpenChange={(open) => { if (!open) onClose(); }}
      title={t('Create library workout')}
      subtitle={t('Library workouts are reusable. Editing them affects future uses only.')}
      value={value}
      onChange={(next) => { setValue(next); setError(''); }}
      customFolders={folders}
      showFolder
      error={error}
      saving={saving}
      saveLabel={saveLabel}
      onSave={() => void save()}
      findDuplicate={(code) => library.find((template) => liveWorkoutCode(template) === code)?.name ?? null}
    />
  );
}
