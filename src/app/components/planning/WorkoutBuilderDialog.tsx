import { AppSelect } from '../glass';
import { useState, type ReactNode } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog';
import { PlanningNotice, WorkoutSummaryPanel } from './WorkoutStructureBar';
import { CoachTipsPanel } from './CoachTips';
import { OldStepsReadOnly } from './BasicWorkoutStepEditor';
import { BlockBuilder } from './BlockBuilder';
import { blocksCode, blocksToSteps, defaultBlocks, type WorkoutBlock } from './workout-blocks';
import { useBuilderSync } from './use-builder-sync';
import { BuilderMaxHrContext, type BuilderPaceAthlete } from './builder-pace-preview';
import { convertFixedPaces, hasFixedPace } from './convert-relative';
import { RunAveragePace } from './RunAveragePace';
import { WorkoutCodeChip } from './WorkoutCodeChip';
import { WORKOUT_TYPE_LABELS, customFolderOptions, type FolderOption } from './library-folders';
import { generateWorkoutCode, workoutTypePrefix, type WorkoutTypeValue } from './workout-code';
import { applyStoredTypeSettings, visibleWorkoutTypes } from './workout-type-settings';
import {
  applyCodeInput,
  applyFolderChange,
  applyTypeChange,
  applyTypedBlockCode,
  suggestWorkoutName,
  type WorkoutBuilderValue,
} from './workout-builder-state';
import type { WorkoutTemplateCoachTip, WorkoutTemplateFolder } from '../../api/planning-contracts';
import { t } from '../../i18n/i18n.ts';
import { AthletePacesPanel } from '../coach-board/AthletePacesPanel';

const INPUT_CLASS = 'g-input h-11 text-base';
const AREA_CLASS = 'g-input text-base';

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
  /** Athletes whose paces a VDOT target previews ("≈ 4:35/km for Dana"); the first is shown until the coach picks another. */
  paceAthletes?: ReadonlyArray<BuilderPaceAthlete>;
  /** One athlete's edit: their max HR, so a heart-rate target starts from their own easy band. */
  maxHr?: number | null;
  /** Library edit only: the workout's coach-only tips, read-only here (the save leaves them as stored). */
  coachTips?: ReadonlyArray<WorkoutTemplateCoachTip>;
  /** The library workout with the same code, if any (the edited one excluded); shown as a duplicate notice. */
  findDuplicate?: (code: string) => string | null;
};

export function folderSelectOptions(customFolders: ReadonlyArray<WorkoutTemplateFolder>): FolderOption[] {
  return customFolderOptions(customFolders);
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
    <AppSelect id={id} value={value} onChange={onChange}>
      {allowNone ? <option value="">{t('No folder')}</option> : null}
      {options.map((option) => (
        <option key={option.id} value={option.id}>{option.label}</option>
      ))}
    </AppSelect>
  );
}

/**
 * The athlete whose VDOT paces the builder measures by (a picker when there are several), and the bar that turns
 * fixed paces into Daniels targets measured on that athlete. Shared by the dialog and the phone builder.
 */
export function pickPaceAthlete(paceAthletes: ReadonlyArray<BuilderPaceAthlete>, id: string): BuilderPaceAthlete | null {
  return paceAthletes.find((athlete) => athlete.id === id) ?? paceAthletes[0] ?? null;
}

/** "הקצבים של {name}" for the athlete the builder measures by; nothing without their paces. */
export function BuilderPacesPanel({ athlete, value }: { athlete: BuilderPaceAthlete | null; value: WorkoutBuilderValue }) {
  return athlete?.context.anchors ? <AthletePacesPanel name={athlete.name} steps={value.steps} pace={athlete.context} /> : null;
}

export function BuilderPaceTools({ paceAthletes, paceAthleteId, onPaceAthleteId, value, onChange }: {
  paceAthletes: ReadonlyArray<BuilderPaceAthlete>;
  /** The athlete picked (the builder keeps it, so its paces panel follows the same athlete). */
  paceAthleteId: string;
  onPaceAthleteId: (id: string) => void;
  value: WorkoutBuilderValue;
  onChange: (value: WorkoutBuilderValue) => void;
}) {
  const paceAthlete = pickPaceAthlete(paceAthletes, paceAthleteId);
  const setPaceAthleteId = onPaceAthleteId;
  const [convertNote, setConvertNote] = useState('');
  const anchors = paceAthlete?.context.anchors ?? null;
  const canConvert = Boolean(anchors) && hasFixedPace(value.steps);

  // Fixed paces become Daniels targets measured on the chosen athlete, so the workout adapts to everyone.
  const convertToRelative = () => {
    if (!anchors || !paceAthlete) return;
    const result = convertFixedPaces(value.steps, anchors);
    onChange({ ...value, steps: result.steps });
    setConvertNote(result.left > 0
      ? t('{converted} converted, {left} too far from any training pace stayed fixed.', { converted: result.converted, left: result.left })
      : t('{converted} converted. Check the paces for {name}.', { converted: result.converted, name: paceAthlete.name }));
  };

  return (
    <>
      {paceAthletes.length > 1 ? (
        <label className="g-field" data-testid="builder-pace-athlete">
          <span className="g-field-label">{t('Show VDOT paces for')}</span>
          <AppSelect value={paceAthlete?.id ?? ''} onChange={setPaceAthleteId}>
            {paceAthletes.map((athlete) => (
              <option key={athlete.id} value={athlete.id}>{athlete.name}</option>
            ))}
          </AppSelect>
        </label>
      ) : null}
      {canConvert ? (
        <div className="flex min-w-0 flex-wrap items-center gap-2 rounded-g-md border border-partial/40 bg-partial/10 px-3 py-2" data-testid="builder-convert-relative">
          <span className="g-badge g-badge-partial">{t('Fixed')}</span>
          <span className="g-small min-w-0 flex-1 text-g-text">{t('Some steps have a fixed pace. A VDOT pace adapts to each athlete.')}</span>
          <button type="button" className="g-btn g-btn-sm" onClick={convertToRelative}>
            {t('Convert to VDOT paces (by {name})', { name: paceAthlete?.name ?? '' })}
          </button>
        </div>
      ) : null}
      {convertNote ? <p className="g-small g-muted m-0" role="status">{convertNote}</p> : null}
    </>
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
  paceAthletes = [],
  maxHr = null,
  coachTips,
  findDuplicate,
}: WorkoutBuilderDialogProps) {
  // The coach's own prefixes and hidden types (Library > Type prefixes) apply here too.
  const typeSettings = applyStoredTypeSettings();
  const suggestedCode = generateWorkoutCode(value.workoutType, value.steps, value.name);
  const suggestedName = suggestWorkoutName(value);
  const shownCode = value.codeManual ? value.code : suggestedCode;
  // Workouts in block form are built with the block builder and their code is locked to the structure; older
  // structures keep the step editor under an "מבנה ישן" bar.
  const [confirmRebuild, setConfirmRebuild] = useState(false);
  const [paceAthleteId, setPaceAthleteId] = useState('');
  const pacesPanel = <BuilderPacesPanel athlete={pickPaceAthlete(paceAthletes, paceAthleteId)} value={value} />;
  // The description is suggested from the structure until the coach writes their own text.
  const { blocks, lockedCode } = useBuilderSync(value, onChange);
  const setBlocks = (next: WorkoutBlock[]) => {
    onChange({ ...value, steps: blocksToSteps(next), code: value.codeTyped ? value.code : blocksCode(value.workoutType, next), codeManual: true });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* z-70: opens from the family pane, which is a z-61 bottom sheet on phones and tablets. */}
      <DialogContent overlayClassName="z-[70]" className="z-[70] max-h-[calc(100dvh-1rem)] overflow-x-hidden overflow-y-auto sm:max-w-2xl lg:max-w-5xl xl:max-w-6xl">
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
                placeholder={suggestedName}
                className={INPUT_CLASS}
                data-testid="builder-name"
              />
              {suggestedName ? (
                <span className="g-small g-muted flex min-w-0 flex-wrap items-center gap-2" data-testid="builder-name-hint">
                  {value.name.trim() === ''
                    ? t('Left empty, the name is “{name}” (from the main block).', { name: suggestedName })
                    : value.name.trim() !== suggestedName
                      ? (
                        <button
                          type="button"
                          className="g-link inline-flex min-h-11 items-center"
                          onClick={() => onChange({ ...value, name: suggestedName })}
                        >
                          {t('Use the suggested name “{name}”', { name: suggestedName })}
                        </button>
                      )
                      : null}
                </span>
              ) : null}
            </label>

            <div className={`grid min-w-0 grid-cols-1 gap-3 ${showFolder ? 'sm:grid-cols-2' : ''}`}>
              <label className="g-field min-w-0">
                <span className="g-field-label">{t('Workout type')}</span>
                <AppSelect
                  aria-label={t('Workout type')}
                  value={value.workoutType}
                  onChange={(selected) => onChange(applyTypeChange(value, selected))}
                  data-testid="builder-type"
                >
                  {value.workoutType === '' ? <option value="">{t('Not set')}</option> : null}
                  {/* Legacy type of old workouts: shown so the select is not blank, never offered for a new one. */}
                  {value.workoutType === 'other' ? <option value="other">{t(WORKOUT_TYPE_LABELS.other)}</option> : null}
                  {visibleWorkoutTypes(typeSettings, value.workoutType).map((type: WorkoutTypeValue) => (
                    <option key={type} value={type}>{`${t(WORKOUT_TYPE_LABELS[type])} · ${workoutTypePrefix(type)}`}</option>
                  ))}
                </AppSelect>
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

            {blocks ? (
              <div className="g-field min-w-0">
                <label className="g-field-label" htmlFor="builder-code">{t('Workout code')}</label>
                <div className="flex min-w-0 items-center gap-2">
                  <input
                    id="builder-code"
                    dir="ltr"
                    value={value.codeTyped ? value.code : ''}
                    onChange={(event) => onChange(applyTypedBlockCode(value, event.target.value))}
                    placeholder={lockedCode}
                    maxLength={200}
                    className={`${INPUT_CLASS} min-w-0 flex-1 g-num`}
                    data-testid="builder-code"
                  />
                  {value.codeTyped ? (
                    <button type="button" className="g-btn shrink-0" onClick={() => onChange(applyTypedBlockCode(value, ''))}>
                      {t('Use suggestion')}
                    </button>
                  ) : null}
                </div>
                <span className="g-small g-muted">
                  {value.codeTyped ? t('Custom code. It no longer follows the steps.') : t('Left empty, the code follows the blocks.')}
                </span>
              </div>
            ) : <div className="g-field min-w-0">
              <label className="g-field-label" htmlFor="builder-code">{t('Workout code')}</label>
              <div className="flex min-w-0 items-center gap-2">
                <input
                  id="builder-code"
                  dir="ltr"
                  value={shownCode}
                  onChange={(event) => onChange(applyCodeInput(value, event.target.value))}
                  placeholder={suggestedCode}
                  maxLength={200}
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
            </div>}

            <BuilderPaceTools paceAthletes={paceAthletes} paceAthleteId={paceAthleteId} onPaceAthleteId={setPaceAthleteId} value={value} onChange={onChange} />
            {blocks ? (
              <BuilderMaxHrContext.Provider value={maxHr}>
                <BlockBuilder blocks={blocks} onChange={setBlocks} code={value.codeTyped ? value.code : lockedCode} locked={!value.codeTyped} duplicateName={findDuplicate?.(lockedCode) ?? null} aside={pacesPanel} />
              </BuilderMaxHrContext.Provider>
            ) : (
              <>
                <div className="g-bb-note g-bb-old" data-testid="builder-old-structure">
                  <span className="g-badge g-badge-partial">{t('Old structure')}</span>
                  <span className="min-w-0 flex-1">{t('Kept as it is. It keeps working; to change the steps, rebuild it in blocks.')}</span>
                  {confirmRebuild ? (
                    <>
                      <span className="w-full">{t('Rebuilding replaces the steps with a new block workout. Rebuild?')}</span>
                      <button type="button" className="g-btn g-btn-sm" onClick={() => setConfirmRebuild(false)}>{t('Cancel')}</button>
                      <button type="button" className="g-btn g-btn-sm g-btn-accent" onClick={() => { setConfirmRebuild(false); setBlocks(defaultBlocks()); }}>{t('Yes, rebuild')}</button>
                    </>
                  ) : (
                    <button type="button" className="g-btn g-btn-sm" onClick={() => setConfirmRebuild(true)} data-testid="builder-rebuild">{t('Rebuild')}</button>
                  )}
                </div>
                <OldStepsReadOnly steps={value.steps} />
                {pacesPanel}
              </>
            )}
          </div>

          <WorkoutSummaryPanel steps={value.steps} className="lg:self-start">
            <RunAveragePace steps={value.steps} />
            <label className="g-field">
              <span className="g-field-label">{t('Description')}</span>
              <textarea
                value={value.description}
                onChange={(event) => onChange({ ...value, description: event.target.value })}
                className={AREA_CLASS}
                rows={6}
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
            <CoachTipsPanel tips={coachTips} />
          </WorkoutSummaryPanel>
        </div>

        {libraryCopy && blocks ? (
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

        {footerNote}

        {/* Always in view at the bottom, on the start (right) side: no scrolling to save or cancel. The bar sits on the
            dialog's own edge (minus its padding), so nothing scrolls by underneath it. */}
        <div className="sticky -bottom-4 z-10 -mx-4 -mb-4 sm:-bottom-6 max-sm:-bottom-[calc(1rem+env(safe-area-inset-bottom))] flex min-w-0 flex-col gap-2 border-t border-g-hair-soft bg-[var(--g-surface-popover)] px-4 pt-3 pb-4 sm:-mx-6 sm:-mb-6 sm:px-6 sm:pb-6 max-sm:-mb-[calc(1rem+env(safe-area-inset-bottom))] max-sm:pb-[calc(1rem+env(safe-area-inset-bottom))]" data-testid="builder-actions">
          {error ? <PlanningNotice tone="error">{error}</PlanningNotice> : null}
          <DialogFooter className="gap-2 sm:justify-start">
            <button type="button" className="g-btn g-btn-accent" onClick={onSave} disabled={saving}>
              {saving ? t('Saving...') : saveLabel}
            </button>
            <button type="button" className="g-btn" onClick={() => onOpenChange(false)}>
              {t('Cancel')}
            </button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}
