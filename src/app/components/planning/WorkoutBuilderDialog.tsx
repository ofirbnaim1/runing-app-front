import type { ReactNode } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog';
import { PlanningNotice, WorkoutSummaryPanel } from './WorkoutStructureBar';
import { BasicWorkoutStepEditor } from './BasicWorkoutStepEditor';
import { RunAveragePace } from './RunAveragePace';
import { WorkoutCodeChip } from './WorkoutCodeChip';
import { SYSTEM_FOLDERS, WORKOUT_TYPE_LABELS, customFolderOptions, type FolderOption } from './library-folders';
import { WORKOUT_TYPE_VALUES, generateWorkoutCode, type WorkoutTypeValue } from './workout-code';
import {
  applyCodeInput,
  applyFolderChange,
  applyTypeChange,
  type WorkoutBuilderValue,
} from './workout-builder-state';
import type { WorkoutTemplateFolder } from '../../api/planning-contracts';
import { t } from '../../i18n/i18n.ts';

const INPUT_CLASS = 'g-input h-11 text-base md:text-[13.5px]';
const AREA_CLASS = 'g-input text-base md:text-[13.5px]';

/** "Also save as a new library workout" (shown when editing one athlete's workout). */
export type LibraryCopyState = {
  enabled: boolean;
  name: string;
  folderId: string;
};

type WorkoutBuilderDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  subtitle: string;
  /** Prominent notice above the form, e.g. "changes apply only to this athlete's workout". */
  banner?: ReactNode;
  value: WorkoutBuilderValue;
  onChange: (value: WorkoutBuilderValue) => void;
  customFolders: ReadonlyArray<WorkoutTemplateFolder>;
  /** The library edit files the workout in a folder; the per-athlete edit has no folder of its own. */
  showFolder: boolean;
  /** Per-athlete edit only. */
  libraryCopy?: { state: LibraryCopyState; onChange: (state: LibraryCopyState) => void };
  error: string;
  saving: boolean;
  saveLabel: string;
  onSave: () => void;
  /** Notice shown with the error area, e.g. the delivery warning after a save. */
  footerNote?: ReactNode;
};

export function folderSelectOptions(customFolders: ReadonlyArray<WorkoutTemplateFolder>): FolderOption[] {
  return [...SYSTEM_FOLDERS, ...customFolderOptions(customFolders)];
}

function FolderSelect({
  id,
  value,
  onChange,
  customFolders,
  allowNone,
}: {
  id: string;
  value: string;
  onChange: (folderId: string) => void;
  customFolders: ReadonlyArray<WorkoutTemplateFolder>;
  allowNone: boolean;
}) {
  const options = folderSelectOptions(customFolders);
  return (
    <select id={id} value={value} onChange={(event) => onChange(event.target.value)} className={INPUT_CLASS}>
      {allowNone ? <option value="">{t('No folder')}</option> : null}
      {options.map((option) => (
        <option key={option.id} value={option.id}>
          {option.kind === 'system' ? t(option.label) : option.label}
        </option>
      ))}
    </select>
  );
}

/**
 * The workout builder dialog, shared by the Library (create / edit a library workout) and the per-athlete
 * edit. The parent owns the form value and the save call; this renders the fields.
 */
export function WorkoutBuilderDialog({
  open,
  onOpenChange,
  title,
  subtitle,
  banner,
  value,
  onChange,
  customFolders,
  showFolder,
  libraryCopy,
  error,
  saving,
  saveLabel,
  onSave,
  footerNote,
}: WorkoutBuilderDialogProps) {
  const suggestedCode = generateWorkoutCode(value.workoutType, value.steps, value.name);
  const shownCode = value.codeManual ? value.code : suggestedCode;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-1rem)] overflow-x-hidden overflow-y-auto border-g-hair text-g-text sm:max-w-2xl lg:max-w-5xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className="text-g-muted">{subtitle}</DialogDescription>
        </DialogHeader>

        {banner}

        <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
          <div className="flex min-w-0 flex-col gap-4">
            <label className="g-field">
              <span className="g-field-label">{t('Name')}</span>
              <input
                value={value.name}
                onChange={(event) => onChange({ ...value, name: event.target.value })}
                className={INPUT_CLASS}
              />
            </label>

            <div className={`grid min-w-0 grid-cols-1 gap-3 ${showFolder ? 'sm:grid-cols-2' : ''}`}>
              <label className="g-field min-w-0">
                <span className="g-field-label">{t('Workout type')}</span>
                <select
                  value={value.workoutType}
                  onChange={(event) => onChange(applyTypeChange(value, event.target.value))}
                  className={INPUT_CLASS}
                  data-testid="builder-type"
                >
                  {value.workoutType === '' ? <option value="">{t('Not set')}</option> : null}
                  {WORKOUT_TYPE_VALUES.map((type: WorkoutTypeValue) => (
                    <option key={type} value={type}>{t(WORKOUT_TYPE_LABELS[type])}</option>
                  ))}
                </select>
              </label>
              {showFolder ? (
                <label className="g-field min-w-0" htmlFor="builder-folder">
                  <span className="g-field-label">{t('Folder')}</span>
                  <FolderSelect
                    id="builder-folder"
                    value={value.folderId}
                    onChange={(folderId) => onChange(applyFolderChange(value, folderId))}
                    customFolders={customFolders}
                    allowNone
                  />
                </label>
              ) : null}
            </div>

            <div className="g-field min-w-0">
              <label className="g-field-label" htmlFor="builder-code">{t('Workout code')}</label>
              <div className="flex min-w-0 items-center gap-2">
                <input
                  id="builder-code"
                  dir="ltr"
                  value={shownCode}
                  onChange={(event) => onChange(applyCodeInput(value, event.target.value))}
                  placeholder={suggestedCode}
                  maxLength={40}
                  className={`${INPUT_CLASS} min-w-0 flex-1 g-num`}
                />
                {value.codeManual ? (
                  <button
                    type="button"
                    className="g-btn shrink-0"
                    onClick={() => onChange({ ...value, code: '', codeManual: false })}
                  >
                    {t('Use suggestion')}
                  </button>
                ) : (
                  <WorkoutCodeChip code={suggestedCode} />
                )}
              </div>
              <span className="g-small g-muted">
                {value.codeManual
                  ? t('Custom code. It no longer follows the steps.')
                  : t('Suggested from the type and steps. Type to override.')}
              </span>
            </div>

            <BasicWorkoutStepEditor
              steps={value.steps}
              onChange={(steps) => onChange({ ...value, steps })}
            />
          </div>

          <WorkoutSummaryPanel steps={value.steps} className="lg:self-start">
            <RunAveragePace steps={value.steps} />
            <label className="g-field">
              <span className="g-field-label">{t('Description')}</span>
              <textarea
                value={value.description}
                onChange={(event) => onChange({ ...value, description: event.target.value })}
                className={AREA_CLASS}
                rows={3}
                maxLength={1000}
                placeholder={t('What this workout is for, in a sentence or two. The athlete sees it.')}
              />
            </label>
            <label className="g-field">
              <span className="g-field-label">{t('Coach notes')}</span>
              <textarea
                value={value.notes}
                onChange={(event) => onChange({ ...value, notes: event.target.value })}
                className={AREA_CLASS}
                rows={3}
                placeholder={t('Instructions for running it.')}
              />
            </label>
          </WorkoutSummaryPanel>
        </div>

        {libraryCopy ? (
          <div className="g-tile flex min-w-0 flex-col gap-3 p-3.5" data-testid="library-copy">
            <label className="flex min-h-11 min-w-0 cursor-pointer items-center gap-3">
              <input
                type="checkbox"
                checked={libraryCopy.state.enabled}
                onChange={(event) => libraryCopy.onChange({ ...libraryCopy.state, enabled: event.target.checked })}
                className="h-5 w-5 shrink-0 accent-[var(--g-accent-strong)]"
              />
              <span className="min-w-0 text-sm font-medium text-g-text">{t('Also save as a new library workout')}</span>
            </label>
            {libraryCopy.state.enabled ? (
              <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="g-field min-w-0">
                  <span className="g-field-label">{t('Library name')}</span>
                  <input
                    value={libraryCopy.state.name}
                    onChange={(event) => libraryCopy.onChange({ ...libraryCopy.state, name: event.target.value })}
                    className={INPUT_CLASS}
                  />
                </label>
                <label className="g-field min-w-0" htmlFor="library-copy-folder">
                  <span className="g-field-label">{t('Folder')}</span>
                  <FolderSelect
                    id="library-copy-folder"
                    value={libraryCopy.state.folderId}
                    onChange={(folderId) => libraryCopy.onChange({ ...libraryCopy.state, folderId })}
                    customFolders={customFolders}
                    allowNone
                  />
                </label>
              </div>
            ) : null}
          </div>
        ) : null}

        {error ? <PlanningNotice tone="error">{error}</PlanningNotice> : null}
        {footerNote}

        <DialogFooter className="gap-2">
          <button type="button" className="g-btn" onClick={() => onOpenChange(false)}>
            {t('Cancel')}
          </button>
          <button type="button" className="g-btn g-btn-accent" onClick={onSave} disabled={saving}>
            {saving ? t('Saving...') : saveLabel}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
