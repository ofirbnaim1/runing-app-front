import { useRef, useState, type ReactNode } from 'react';
import { ArrowUp, Copy, Lock, Plus, Trash2 } from 'lucide-react';
import { t } from '../../i18n/i18n.ts';
import { cn } from '../ui/utils';
import { BottomSheet, ChoiceChips, GroupedInputRow, GroupedRow, GroupedSection } from '../glass';
import { BlockFields, blockTone, stridesOptions } from './BlockBuilder';
import { PlanningNotice } from './WorkoutStructureBar';
import { StructureStrip } from '../coach-board/StructureStrip';
import { formatDuration } from './workout-step-utils';
import { formatPlannedDistance } from '../../utils/formatters';
import { BuilderPacesPanel, BuilderPaceTools, folderSelectOptions, pickPaceAthlete } from './WorkoutBuilderDialog';
import type { BuilderPaceAthlete } from './builder-pace-preview';
import { BLOCK_LABELS, blockSummary, duplicateBlock, insertBlock, moveBlock, newBlock, type BlockKind } from './block-builder-model.ts';
import { GARMIN_STEP_LIMIT, anchorTarget, blockWarnings, blocksToSteps, garminStepCount, meters, NO_REST, warmupStrideReps, withStrideReps, type WorkoutBlock } from './workout-blocks';
import { useBuilderSync } from './use-builder-sync';
import { WORKOUT_TYPE_LABELS } from './library-folders';
import { nominalWorkoutKm, nominalWorkoutSeconds, workoutTypePrefix, type WorkoutTypeValue } from './workout-code';
import { applyStoredTypeSettings, visibleWorkoutTypes } from './workout-type-settings';
import { applyFolderChange, applyTypeChange, applyTypedBlockCode, suggestWorkoutName, type WorkoutBuilderValue } from './workout-builder-state';
import type { WorkoutTemplateFolder } from '../../api/planning-contracts';

// The phone builder (assign screen 2, option B): a sticky summary, then the workout as a fixed skeleton of milky
// rows (warm-up, Strides, the main blocks, cool-down) that open in place to chips with "אחר" at their end, then
// the name, type, folder and description rows. Same block model as the desktop BlockBuilder; only the view differs.

type PhoneWorkoutBuilderProps = {
  title: string;
  value: WorkoutBuilderValue;
  onChange: (value: WorkoutBuilderValue) => void;
  folders: ReadonlyArray<WorkoutTemplateFolder>;
  /** The folder a workout with no folder picked is filed in (its type's folder). */
  defaultFolderId: (workoutType: string) => string;
  duplicateName: string | null;
  error: string;
  saving: boolean;
  saveLabel: string;
  onSave: () => void;
  /** "חד-פעמי": assigned without staying in the Library. */
  onOnce?: () => void;
  onClose: () => void;
  /** Athletes whose VDOT paces fixed paces are converted by (the same tools as the desktop dialog). */
  paceAthletes?: ReadonlyArray<BuilderPaceAthlete>;
};

const isMain = (block: WorkoutBlock) => block.kind === 'work' || block.kind === 'ladder';
const LONG_PRESS_MS = 500;

/** A continuous block, the step of a progression: 3 km @M. */
const continuousBlock = (): WorkoutBlock => ({ kind: 'work', reps: 1, length: meters(3000), target: anchorTarget('M'), rest: NO_REST, sets: 1, setRest: NO_REST });

type Addable = { id: string; label: string; make: () => WorkoutBlock };

/** One block row: opens in place; a long press (or right click) opens its actions. */
function BlockRow({ label, block, open, onToggle, onActions, children }: {
  label: ReactNode;
  block: WorkoutBlock;
  open: boolean;
  onToggle: () => void;
  onActions?: () => void;
  children: ReactNode;
}) {
  const timer = useRef<number | null>(null);
  const pressed = useRef(false);
  const clear = () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
  };
  return (
    <div
      className="g-pb-block"
      data-anchor={blockTone(block)}
      data-testid="pb-block"
      onPointerDown={onActions ? () => {
        pressed.current = false;
        clear();
        timer.current = window.setTimeout(() => { pressed.current = true; onActions(); }, LONG_PRESS_MS);
      } : undefined}
      onPointerUp={clear}
      onPointerLeave={clear}
      onPointerCancel={clear}
      onContextMenu={onActions ? (event) => { event.preventDefault(); clear(); onActions(); } : undefined}
    >
      <GroupedRow
        label={label}
        value={<span className="g-pb-sum">{block.kind === 'warmup' ? blockSummary({ ...block, strides: false }) : blockSummary(block)}</span>}
        open={open}
        onToggle={() => {
          if (pressed.current) {
            pressed.current = false;
            return;
          }
          onToggle();
        }}
      >
        {children}
      </GroupedRow>
    </div>
  );
}

export function PhoneWorkoutBuilder({ title, value, onChange, folders, defaultFolderId, duplicateName, error, saving, saveLabel, onSave, onOnce, onClose, paceAthletes = [] }: PhoneWorkoutBuilderProps) {
  const { blocks, lockedCode, suggestion } = useBuilderSync(value, onChange);
  const list = blocks ?? [];
  const [open, setOpen] = useState<string | null>(() => {
    const main = list.findIndex(isMain);
    return main >= 0 ? `b${main}` : null;
  });
  const [actionsFor, setActionsFor] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const [paceAthleteId, setPaceAthleteId] = useState('');
  const toggle = (id: string) => setOpen((current) => (current === id ? null : id));

  const steps = value.steps;
  const garmin = garminStepCount(steps);
  const warnings = blockWarnings(list);
  const km = nominalWorkoutKm(steps);
  const seconds = nominalWorkoutSeconds(steps);
  const typeSettings = applyStoredTypeSettings();
  const suggestedName = suggestWorkoutName(value);
  const mainCount = list.filter(isMain).length;
  const warmupIndex = list.findIndex((block) => block.kind === 'warmup');
  const has = (kind: BlockKind) => list.some((block) => block.kind === kind);

  const setBlocks = (next: WorkoutBlock[]) => onChange({ ...value, steps: blocksToSteps(next) });
  const update = (index: number, block: WorkoutBlock) => setBlocks(list.map((one, at) => (at === index ? block : one)));
  const add = (block: WorkoutBlock) => {
    const next = insertBlock(list, block);
    setBlocks(next.blocks);
    setOpen(`b${next.index}`);
    setAdding(false);
  };
  const canMoveUp = (index: number) => moveBlock(list, index, -1)[index] !== list[index];
  const moveUp = (index: number) => {
    setBlocks(moveBlock(list, index, -1));
    setOpen(`b${index - 1}`);
  };
  const duplicate = (index: number) => {
    const next = duplicateBlock(list, index);
    setBlocks(next.blocks);
    setOpen(`b${next.index}`);
  };
  const remove = (index: number) => {
    setBlocks(list.filter((_, at) => at !== index));
    setOpen(null);
  };
  const pinned = (block: WorkoutBlock) => block.kind === 'warmup' || block.kind === 'cooldown';

  const blockLabel = (block: WorkoutBlock, index: number) => {
    if (block.kind === 'work' && mainCount === 1) return `${t('Work block')} · ${t('Main part')}`;
    if (isMain(block) && mainCount > 1) {
      const n = list.slice(0, index + 1).filter(isMain).length;
      return block.kind === 'ladder' ? `${t('Block {n}', { n })} · ${t(BLOCK_LABELS.ladder)}` : t('Block {n}', { n });
    }
    return t(BLOCK_LABELS[block.kind]);
  };

  const addables: Addable[] = [
    { id: 'continuous', label: t('Continuous block'), make: continuousBlock },
    { id: 'ladder', label: t(BLOCK_LABELS.ladder), make: () => newBlock('ladder') },
    { id: 'rest', label: t(BLOCK_LABELS.rest), make: () => newBlock('rest') },
    ...(has('warmup') ? [] : [{ id: 'warmup', label: t(BLOCK_LABELS.warmup), make: () => newBlock('warmup') }]),
    ...(has('cooldown') ? [] : [{ id: 'cooldown', label: t(BLOCK_LABELS.cooldown), make: () => newBlock('cooldown') }]),
  ];
  const lastMain = list.reduce((last, block, index) => (isMain(block) ? index : last), -1);

  const typeOptions = visibleWorkoutTypes(typeSettings, value.workoutType).map((type: WorkoutTypeValue) => ({
    value: type as string,
    label: <span dir="ltr">{workoutTypePrefix(type)}</span>,
    hint: t(WORKOUT_TYPE_LABELS[type]),
  }));
  const typeLabel = value.workoutType && value.workoutType in WORKOUT_TYPE_LABELS
    ? t(WORKOUT_TYPE_LABELS[value.workoutType as keyof typeof WORKOUT_TYPE_LABELS])
    : '';
  const folderOptions = folderSelectOptions(folders);
  const filedIn = value.folderId || defaultFolderId(value.workoutType);
  const folderLabel = folderOptions.find((option) => option.id === filedIn)?.label ?? t('No folder');
  const suggested = Boolean(suggestion) && value.description.trim() === suggestion.trim();
  const firstLine = value.description.trim().split('\n')[0];

  const actionsBlock = actionsFor !== null ? list[actionsFor] : null;

  return (
    <BottomSheet
      open
      onOpenChange={(next) => { if (!next && !saving) onClose(); }}
      title={title}
      size="xl"
      dismissible={!saving}
      className="g-pb-sheet"
      data-testid="phone-builder"
      footer={(
        <div className="g-pb-footer">
          {error ? <PlanningNotice tone="error">{error}</PlanningNotice> : null}
          <div className="g-pb-footer-row">
            {onOnce ? (
              <button type="button" className="g-btn" onClick={onOnce} disabled={saving} data-testid="pb-once">{t('One-off')}</button>
            ) : null}
            <button type="button" className="g-btn g-btn-accent g-pb-save" onClick={onSave} disabled={saving} data-testid="pb-save">
              {saving ? t('Saving...') : saveLabel}
            </button>
          </div>
        </div>
      )}
    >
      <div className="g-lf g-pb">
        <div className="g-pb-head" data-testid="pb-summary">
          <div className="g-pb-head-top">
            <span className="g-pb-code" dir="ltr" data-testid="pb-code">{value.codeTyped ? null : <Lock size={12} aria-hidden="true" />}<span>{value.code}</span></span>
            <span className={cn('g-pb-garmin g-num', garmin > GARMIN_STEP_LIMIT && 'is-over')} data-testid="pb-garmin">
              {t('Garmin steps')} {garmin}/{GARMIN_STEP_LIMIT}
            </span>
          </div>
          {steps.length > 0 ? <StructureStrip steps={steps} /> : null}
          {km > 0 ? (
            <span className="g-pb-meta">
              <span className="g-num">≈ {formatPlannedDistance(km)}</span>
              <span className="g-num">≈ {formatDuration(Math.round(seconds))}</span>
            </span>
          ) : null}
        </div>
        {garmin > GARMIN_STEP_LIMIT ? <p className="g-bb-note is-bad" role="alert">{t("Over Garmin's 50 steps: the watch will not take it. Fewer reps or sets.")}</p> : null}
        {warnings.length ? (
          <div className="g-bb-note is-warn" data-testid="pb-warnings">
            <b>{t('Beyond Daniels')}</b>
            <ul>{warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul>
          </div>
        ) : null}
        {duplicateName ? <p className="g-bb-note" data-testid="pb-duplicate">{t('The same workout is already in the library: {name}', { name: duplicateName })}</p> : null}
        <BuilderPaceTools paceAthletes={paceAthletes} paceAthleteId={paceAthleteId} onPaceAthleteId={setPaceAthleteId} value={value} onChange={onChange} />

        <div className="g-glist-stack">
          <GroupedSection title={t('Blocks')}>
            {list.map((block, index) => {
              const id = `b${index}`;
              const row = (
                <BlockRow
                  key={id}
                  label={blockLabel(block, index)}
                  block={block}
                  open={open === id}
                  onToggle={() => toggle(id)}
                  onActions={pinned(block) ? undefined : () => setActionsFor(index)}
                >
                  <div className="g-pb-fields">
                    <BlockFields block={block} stridesRow onChange={(next) => update(index, next)} />
                  </div>
                  {pinned(block) ? null : (
                    <div className="g-pb-actions">
                      <button type="button" className="g-pb-act" disabled={!canMoveUp(index)} onClick={() => moveUp(index)}><ArrowUp size={14} aria-hidden="true" />{t('Up')}</button>
                      <button type="button" className="g-pb-act" onClick={() => duplicate(index)}><Copy size={14} aria-hidden="true" />{t('Duplicate')}</button>
                      <button type="button" className="g-pb-act is-bad" disabled={mainCount <= 1 && isMain(block)} onClick={() => remove(index)}><Trash2 size={14} aria-hidden="true" />{t('Delete')}</button>
                    </div>
                  )}
                </BlockRow>
              );
              const strides = index === warmupIndex && block.kind === 'warmup' ? (
                <GroupedRow
                  key="strides"
                  label="Strides"
                  value={block.strides ? t('{count}×100 m · 60s', { count: warmupStrideReps(block) }) : ''}
                  placeholder={t('None')}
                  open={open === 'strides'}
                  onToggle={() => toggle('strides')}
                  data-testid="pb-strides"
                >
                  <ChoiceChips
                    ariaLabel="Strides"
                    value={String(warmupStrideReps(block))}
                    options={stridesOptions()}
                    onChange={(next) => update(index, withStrideReps(block, Number(next)))}
                  />
                </GroupedRow>
              ) : null;
              const addSet = index === lastMain ? (
                <div key="add-set" className="g-glist-item">
                  <button type="button" className="g-glist-row g-pb-add" onClick={() => add(newBlock('work'))} data-testid="pb-add-set">
                    <span className="g-glist-label"><Plus size={16} aria-hidden="true" />{t('Add a set')}</span>
                  </button>
                </div>
              ) : null;
              return [row, strides, addSet];
            })}
            <div className="g-glist-item" data-open={adding ? 'true' : undefined}>
              <button type="button" className="g-glist-row g-pb-add" aria-expanded={adding} onClick={() => setAdding((current) => !current)} data-testid="pb-add-block">
                <span className="g-glist-label"><Plus size={16} aria-hidden="true" />{t('Add a block')}</span>
              </button>
              {adding ? (
                <div className="g-glist-panel">
                  <div className="g-choice-chips">
                    {addables.map((one) => (
                      <button key={one.id} type="button" className="g-choice" onClick={() => add(one.make())} data-testid={`pb-add-${one.id}`}>
                        <span className="g-choice-label">{one.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          </GroupedSection>
          <BuilderPacesPanel athlete={pickPaceAthlete(paceAthletes, paceAthleteId)} value={value} />

          <GroupedSection title={t('Details')}>
            <GroupedInputRow
              label={t('Name')}
              value={value.name}
              onChange={(name) => onChange({ ...value, name })}
              placeholder={suggestedName}
              className="g-glist-input-wide"
              data-testid="pb-name"
            />
            <GroupedInputRow
              label={t('Workout code')}
              value={value.codeTyped ? value.code : ''}
              onChange={(code) => onChange(applyTypedBlockCode(value, code))}
              placeholder={lockedCode}
              dir="ltr"
              maxLength={200}
              className="g-glist-input-wide g-num"
              note={value.codeTyped ? t('Custom code. Empty it to follow the blocks again.') : null}
              data-testid="pb-code-input"
            />
            <GroupedRow label={t('Workout type')} value={typeLabel} placeholder={t('Not set')} open={open === 'type'} onToggle={() => toggle('type')} data-testid="pb-type">
              <ChoiceChips ariaLabel={t('Workout type')} variant="cards" value={value.workoutType} options={typeOptions} onChange={(type) => onChange(applyTypeChange(value, type))} />
            </GroupedRow>
            <GroupedRow label={t('Folder')} value={folderLabel} open={open === 'folder'} onToggle={() => toggle('folder')} data-testid="pb-folder">
              <ChoiceChips
                ariaLabel={t('Folder')}
                value={filedIn}
                options={folderOptions.map((option) => ({ value: option.id, label: option.label }))}
                onChange={(folderId) => onChange(applyFolderChange(value, folderId))}
              />
            </GroupedRow>
            <GroupedRow
              label={t('Description')}
              value={suggested ? t('Suggested automatically ✓') : firstLine}
              placeholder={t('None')}
              open={open === 'description'}
              onToggle={() => toggle('description')}
              data-testid="pb-description"
            >
              <textarea
                className="g-glist-textarea"
                value={value.description}
                maxLength={1000}
                aria-label={t('Description')}
                placeholder={t('What this workout is for, in a sentence or two. The athlete sees it.')}
                onChange={(event) => onChange({ ...value, description: event.target.value })}
              />
              <textarea
                className="g-glist-textarea"
                value={value.notes}
                aria-label={t('Coach notes')}
                placeholder={t('Coach notes')}
                onChange={(event) => onChange({ ...value, notes: event.target.value })}
              />
            </GroupedRow>
          </GroupedSection>
        </div>
      </div>

      <BottomSheet
        open={actionsBlock !== null}
        onOpenChange={(next) => { if (!next) setActionsFor(null); }}
        title={actionsBlock && actionsFor !== null ? blockLabel(actionsBlock, actionsFor) : ''}
        size="sm"
        data-testid="pb-block-actions"
      >
        {actionsFor !== null && actionsBlock ? (
          <div className="g-pb-sheet-actions">
            <button type="button" className="g-btn" disabled={!canMoveUp(actionsFor)} onClick={() => { moveUp(actionsFor); setActionsFor(null); }}><ArrowUp size={16} aria-hidden="true" />{t('Up')}</button>
            <button type="button" className="g-btn" onClick={() => { duplicate(actionsFor); setActionsFor(null); }}><Copy size={16} aria-hidden="true" />{t('Duplicate')}</button>
            <button type="button" className="g-btn" disabled={mainCount <= 1 && isMain(actionsBlock)} onClick={() => { remove(actionsFor); setActionsFor(null); }}><Trash2 size={16} aria-hidden="true" />{t('Delete')}</button>
          </div>
        ) : null}
      </BottomSheet>
    </BottomSheet>
  );
}
