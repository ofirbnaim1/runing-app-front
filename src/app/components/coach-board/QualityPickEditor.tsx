import { useMemo, useState } from 'react';
import type { WorkoutStep } from '../../api/planning-contracts';
import { t } from '../../i18n/i18n.ts';
import { AppSelect } from '../glass';
import { formatDayLabel } from '../planning/schedule-weeks';
import { builderValueFromTemplate, resolveBuilderCode, resolveBuilderName, toPlanSteps, validateBuilderValue, type WorkoutBuilderValue } from '../planning/workout-builder-state';
import { WorkoutBuilderDialog } from '../planning/WorkoutBuilderDialog';
import { PhoneWorkoutBuilder } from '../planning/PhoneWorkoutBuilder';
import { stepsToBlocks } from '../planning/workout-blocks';
import { useIsDesktopShell } from '../shell/ShellSlots';
import type { AthletePaceContext } from './athlete-estimate';
import { PlanTable, type LensPlanTable } from './BoardFitLens';
import { WorkoutTypeTag } from './LibraryRecipeCard';
import type { AutofillSuggestion, QualityCustom } from './week-autofill.ts';

// A proposed key session on the board: the athlete's planned paces (the assign flow's table), its day, and the
// builder for this athlete's own version. Nothing is saved until the week is approved; the Library stays as it is.

export type QualityPickEditorProps = {
  athleteName: string;
  /** Inside a bottom sheet, whose header already carries the title. */
  inSheet?: boolean;
  date: string;
  run: AutofillSuggestion;
  table: LensPlanTable;
  /** Days the session can move to, its own day included. */
  days: ReadonlyArray<string>;
  onMove: (date: string) => void;
  onDelete: () => void;
};

export function QualityPickEditor({ athleteName, inSheet = false, date, run, table, days, onMove, onDelete }: QualityPickEditorProps) {
  const dayOptions = useMemo(() => days.map((value) => ({ value, label: formatDayLabel(value) })), [days]);
  return (
    <div className="flex min-w-0 flex-col gap-3" data-testid="quality-pick-editor">
      <div className="flex min-w-0 flex-col gap-1">
        <span className="flex min-w-0 flex-wrap items-center gap-1.5">
          <WorkoutTypeTag workoutType={run.workoutType} className="g-type-tag-sm" />
          {inSheet ? null : <bdi dir="ltr" className="g-num g-h3 break-words">{run.code || run.name}</bdi>}
        </span>
        <span className="g-small g-muted break-words">
          {athleteName} · {formatDayLabel(date)}{run.custom ? ` · ${t('Your version for this athlete')}` : ''}
        </span>
      </div>

      <div className="flex min-w-0 flex-col gap-1">
        <span className="g-field-label">{t('Planned paces')}</span>
        {table.steps.length > 0 ? <PlanTable table={table} /> : <span className="g-small g-muted">{t('No structure for this workout')}</span>}
      </div>

      {dayOptions.length > 1 ? (
        <div className="flex min-w-0 flex-col gap-1">
          <span className="g-field-label">{t('Day')}</span>
          <AppSelect value={date} onChange={(value) => { if (value !== date) onMove(value); }} options={dayOptions} aria-label={t('Day')} searchable={false} data-testid="quality-pick-day" />
        </div>
      ) : null}

      <div className="flex min-w-0 items-center justify-start">
        <button type="button" className="g-btn g-btn-sm g-btn-danger" onClick={onDelete}>{t('Delete')}</button>
      </div>
    </div>
  );
}

type QualityPickBuilderProps = {
  run: AutofillSuggestion;
  steps: WorkoutStep[];
  athleteId: string;
  athleteName: string;
  pace: AthletePaceContext | null | undefined;
  onSave: (custom: QualityCustom) => void;
  onClose: () => void;
};

/** "עריכה בבנאי" on a proposed session: the builder opens with it, and saving keeps the version for this athlete. */
export function QualityPickBuilder({ run, steps, athleteId, athleteName, pace, onSave, onClose }: QualityPickBuilderProps) {
  const phone = !useIsDesktopShell();
  const [value, setValue] = useState<WorkoutBuilderValue>(() => builderValueFromTemplate({
    name: run.name ?? run.code ?? '',
    code: run.code ?? '',
    notes: '',
    workoutType: run.workoutType ?? '',
    steps,
  } as Parameters<typeof builderValueFromTemplate>[0]));
  const [error, setError] = useState('');

  const save = () => {
    const invalid = validateBuilderValue(value);
    if (invalid) {
      setError(invalid);
      return;
    }
    onSave({ name: resolveBuilderName(value), code: resolveBuilderCode(value), steps: toPlanSteps(value.steps) });
    onClose();
  };
  const change = (next: WorkoutBuilderValue) => { setValue(next); setError(''); };
  const title = `${athleteName} · ${formatDayLabel(run.date)}`;
  const paceAthletes = pace?.anchors ? [{ id: athleteId, name: athleteName, context: pace }] : [];

  if (phone && stepsToBlocks(value.steps)) {
    return (
      <PhoneWorkoutBuilder
        title={title}
        value={value}
        onChange={change}
        folders={[]}
        defaultFolderId={() => ''}
        duplicateName={null}
        error={error}
        saving={false}
        saveLabel={t('Save for this athlete')}
        onSave={save}
        onClose={onClose}
        paceAthletes={paceAthletes}
      />
    );
  }

  return (
    <WorkoutBuilderDialog
      open
      onOpenChange={(open) => { if (!open) onClose(); }}
      title={t('Edit this workout')}
      subtitle={title}
      value={value}
      onChange={change}
      customFolders={[]}
      showFolder={false}
      error={error}
      saving={false}
      saveLabel={t('Save for this athlete')}
      onSave={save}
      paceAthletes={paceAthletes}
      footerNote={<span className="g-small g-muted">{t('Assigned on approval, for this athlete only. The Library workout stays as it is.')}</span>}
    />
  );
}
