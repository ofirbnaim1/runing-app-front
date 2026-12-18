import { useEffect, useRef, useState } from 'react';
import { PlanningNotice } from './WorkoutStructureBar';
import { DayPicker } from './DayPicker';
import { todayIsoDate } from './assignment-board';
import { formatDayLabel } from './schedule-weeks';
import { WorkoutBuilderDialog, type LibraryCopyState } from './WorkoutBuilderDialog';
import {
  buildContentPayload,
  buildLibraryCopyPayload,
  customizeBannerText,
  describeContentSave,
  isOnAthleteWatch,
} from './assignment-edit';
import {
  builderValueFromAssignment,
  suggestLibraryCopyName,
  validateBuilderValue,
  type WorkoutBuilderValue,
} from './workout-builder-state';
import { createWorkoutTemplate, getWorkoutTemplateFolders, rescheduleAssignment, updateAssignmentContent } from '../../api/coach';
import { toApiError } from '../../api/client';
import type { AssignedWorkout, WorkoutTemplate, WorkoutTemplateFolder } from '../../api/planning-contracts';
import { createAsyncActionGate } from '../../utils/asyncActionGate';
import { createClientId } from '../../utils/clientId';
import { formatAppDate } from '../../utils/formatters';
import { t } from '../../i18n/i18n.ts';
import type { AthletePaceContext } from '../coach-board/athlete-estimate';

/** The "this only changes {athlete}'s workout" notice on top of the per-athlete editor. */
export function CustomizeBanner({ athleteName }: { athleteName: string }) {
  return (
    <PlanningNotice tone="info" className="border-g-accent/40 font-medium">
      <span data-testid="customize-banner">{customizeBannerText(athleteName)}</span>
    </PlanningNotice>
  );
}

export type AssignmentContentSaved = {
  assignment: AssignedWorkout;
  /** Set when "also save to the library" made a template. */
  libraryTemplate: WorkoutTemplate | null;
  message: string;
  garminWarning: string;
};

type AssignmentContentEditorProps = {
  /** The assignment being edited; null keeps the dialog closed. */
  assignment: AssignedWorkout | null;
  athleteName: string;
  /** The athlete's paces, so a VDOT target shows what it resolves to; omitted when unknown. */
  pace?: AthletePaceContext | null;
  clubId: string;
  coachEmail: string;
  onClose: () => void;
  onSaved: (result: AssignmentContentSaved) => void;
};

/**
 * "Edit for this workout": the library builder prefilled with one athlete's copy, plus the workout's day.
 * Saving writes only that assignment (PUT assignments/{id}/content, then PUT .../schedule when the day changed). Optionally also creates a new library workout, with a
 * clientRequestId so a double click or a retry cannot make two.
 */
export function AssignmentContentEditor({ assignment, athleteName, pace, clubId, coachEmail, onClose, onSaved }: AssignmentContentEditorProps) {
  const [value, setValue] = useState<WorkoutBuilderValue | null>(null);
  const [libraryCopy, setLibraryCopy] = useState<LibraryCopyState>({ enabled: false, name: '', folderId: '' });
  const [folders, setFolders] = useState<WorkoutTemplateFolder[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [date, setDate] = useState('');
  const gateRef = useRef(createAsyncActionGate());
  const libraryRequestIdRef = useRef(createClientId());
  const assignmentId = assignment?.assignedWorkoutId ?? '';

  // Each open starts from the assignment's current content with a fresh library request id.
  useEffect(() => {
    if (!assignment) {
      setValue(null);
      return;
    }
    const next = builderValueFromAssignment(assignment);
    setValue(next);
    setDate((assignment.scheduledDate ?? '').slice(0, 10));
    setLibraryCopy({ enabled: false, name: suggestLibraryCopyName(next.name), folderId: '' });
    setError('');
    libraryRequestIdRef.current = createClientId();
    let cancelled = false;
    getWorkoutTemplateFolders(clubId)
      .then((response) => { if (!cancelled) setFolders(response.items ?? []); })
      .catch(() => { if (!cancelled) setFolders([]); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assignmentId]);

  if (!assignment || !value) return null;

  const onWatch = isOnAthleteWatch(assignment);
  const originalDate = (assignment.scheduledDate ?? '').slice(0, 10);

  const handleChange = (next: WorkoutBuilderValue) => {
    // The suggested library name follows the name until the coach edits it.
    setLibraryCopy((current) => (
      current.name === suggestLibraryCopyName(value.name) ? { ...current, name: suggestLibraryCopyName(next.name) } : current
    ));
    setValue(next);
  };

  const save = async () => gateRef.current.run(async () => {
    try {
      setSaving(true);
      setError('');
      const invalid = validateBuilderValue(value);
      if (invalid) throw new Error(invalid);
      if (libraryCopy.enabled && !libraryCopy.name.trim()) throw new Error(t('Library name is required.'));

      const owner = { clubId, coachEmail };
      // The library copy goes first: it is idempotent (same clientRequestId), so a retry after a failed
      // edit does not make a second one, and a failed copy never leaves a half-applied athlete edit.
      const libraryTemplate = libraryCopy.enabled
        ? await createWorkoutTemplate(buildLibraryCopyPayload(value, libraryCopy, owner, libraryRequestIdRef.current))
        : null;
      let updated = await updateAssignmentContent(assignment.assignedWorkoutId, buildContentPayload(value, owner));
      const moved = Boolean(date) && date !== originalDate;
      if (moved) updated = await rescheduleAssignment(assignment.assignedWorkoutId, { ...owner, scheduledDate: date });
      const outcome = describeContentSave(updated, onWatch, athleteName, libraryTemplate?.name ?? null);
      const message = moved ? `${outcome.message} ${t('Moved to {day}.', { day: formatDayLabel(date) })}` : outcome.message;
      onSaved({ assignment: updated, libraryTemplate, message, garminWarning: outcome.garminWarning });
      onClose();
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setSaving(false);
    }
  });

  return (
    <WorkoutBuilderDialog
      open
      onOpenChange={(open) => { if (!open) onClose(); }}
      title={t('Edit this workout')}
      subtitle={`${assignment.name} · ${formatAppDate(assignment.scheduledDate) || ''}`}
      banner={(
        <>
          <CustomizeBanner athleteName={athleteName} />
          {originalDate ? (
            <DayPicker
              key={`${assignmentId}-${originalDate}`}
              label={t('Workout day')}
              value={date}
              onChange={setDate}
              today={todayIsoDate()}
              initialWeekStart={originalDate}
              hint={date !== originalDate ? t('Now on {day}', { day: formatDayLabel(originalDate) }) : undefined}
            />
          ) : null}
        </>
      )}
      value={value}
      onChange={handleChange}
      customFolders={folders}
      showFolder={false}
      libraryCopy={{ state: libraryCopy, onChange: setLibraryCopy }}
      error={error}
      saving={saving}
      saveLabel={t('Save for this athlete')}
      onSave={() => void save()}
      paceAthletes={pace?.anchors ? [{ id: assignment.athleteId, name: athleteName, context: pace }] : []}
      maxHr={pace?.maxHr ?? null}
      footerNote={onWatch
        ? <PlanningNotice tone="info">{t('This workout is already on the athlete’s watch. Saving replaces it there.')}</PlanningNotice>
        : null}
    />
  );
}
