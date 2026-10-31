import { Fragment, useMemo, useState, type ReactNode } from 'react';
import { AlertTriangle, ChevronDown, ChevronLeft, Loader2, Minus, Pencil, Plus, Replace, RotateCcw, X } from 'lucide-react';
import { ltr, t, tn } from '../../i18n/i18n.ts';
import type { WorkoutStep, WorkoutTemplate } from '../../api/planning-contracts';
import { cn } from '../ui/utils';
import { CoachTipsPreview } from '../planning/CoachTips';
import { WorkoutCodeChip } from '../planning/WorkoutCodeChip';
import { liveWorkoutCode } from '../planning/workout-code';
import { stepsToBlocks } from '../planning/workout-blocks';
import { describeWorkout } from '../planning/workout-description';
import { compactExtent } from '../planning/structure-motif';
import { formatPace, formatPlannedDistance } from '../../utils/formatters';
import { estimateLeaf, estimateWorkoutForAthlete, type AthletePaceContext } from './athlete-estimate';
import { libraryItemType } from './library-search';
import { WorkoutTypeTag } from './LibraryRecipeCard';
import {
  applyAdjustment,
  assignParts,
  athleteAnchor,
  baseFields,
  describeAdjustment,
  editableShape,
  fieldErrors,
  formatPaceField,
  isSameFields,
  mainSets,
  isEasyRun,
  isStageSequence,
  paceTone,
  parsePaceInput,
  QUALITY_WARN_COUNT,
  thresholdOverLimit,
  recipeCard,
  stepSize,
  stridesLine,
  type AdjustmentFields,
  type EditableShape,
  type FieldKey,
  type SetFields,
  type QualityCount,
  withSets,
} from './assign-flow';

// Assign flow, step 2: one row per athlete with the athlete's own paces for each part. Everyone starts
// checked; ✎ opens the athlete's own version in place (the Library workout does not change).

export type ReviewAthlete = {
  athleteId: string;
  name: string;
  pace?: AthletePaceContext;
  /** The week before this workout: km so far and the target. */
  weekKm: number | null;
  targetKm: number | null;
  quality: QualityCount;
};

export type ReviewGroup = { groupId: string; name: string; memberAthleteIds?: ReadonlyArray<string> };

export type AssignFlowReviewProps = {
  template: WorkoutTemplate;
  athletes: ReadonlyArray<ReviewAthlete>;
  groups: ReadonlyArray<ReviewGroup>;
  checked: ReadonlySet<string>;
  onCheckedChange: (next: Set<string>) => void;
  adjustments: ReadonlyMap<string, AdjustmentFields>;
  onAdjust: (athleteId: string, fields: AdjustmentFields | null) => void;
  onReplaceWorkout: () => void;
  /** The coach's notes for this assign; they start from the Library workout's notes. */
  notes: string;
  onNotesChange: (notes: string) => void;
  onContinue: () => void;
  /** A board day's "+": the button saves for that athlete and day instead of going on to the date step. */
  continueLabel?: string;
  busy?: boolean;
};

const kindOf = (step: WorkoutStep) => (step.stepType || '').toLowerCase();
const mmss = (seconds: number | null | undefined) => {
  if (seconds == null || !Number.isFinite(seconds) || seconds <= 0) return '—';
  const total = Math.round(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = String(total % 60).padStart(2, '0');
  return ltr(hours ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${minutes}:${rest}`);
};

type Cell = { top: string; bottom: string };
type SetCells = { work: Cell | null; rest: Cell | null; after: Cell | null };
type Row = { warmup: Cell | null; strides: Cell | null; sets: SetCells[]; cooldown: Cell | null; total: Cell; meters: number | null };

const isRestKind = (step: WorkoutStep) => ['rest', 'recover', 'recovery'].includes(kindOf(step));

const restCell = (step: WorkoutStep | null): Cell | null => (step
  ? { top: compactExtent(step as never) || '—', bottom: kindOf(step) === 'rest' ? t('standing') : t('easy jog') }
  : null);

/** The athlete's numbers for each part: pace over time, the rest's length over its kind, the total. */
function reviewRow(steps: ReadonlyArray<WorkoutStep>, pace: AthletePaceContext | undefined): Row {
  const context = pace ?? { anchors: null };
  const estimate = estimateWorkoutForAthlete(steps, context);
  const parts = assignParts(steps);
  const leaf = (step: WorkoutStep | null | undefined): Cell | null => {
    if (!step) return null;
    const value = estimateLeaf(step, context);
    return { top: value.pace ? formatPace(value.pace) : '—', bottom: mmss(value.seconds) };
  };
  const paced = (value: { avgPace: number | null; seconds: number } | null): Cell | null => (value
    ? { top: value.avgPace ? formatPace(value.avgPace) : '—', bottom: mmss(value.seconds) }
    : null);
  return {
    warmup: paced(estimate.parts.warmup),
    strides: leaf(parts.strides[0]?.children?.find((child) => !isRestKind(child))),
    sets: mainSets(steps).map((set) => ({
      work: leaf(set.work),
      rest: restCell(set.rest),
      after: restCell(set.after),
    })),
    cooldown: paced(estimate.parts.cooldown),
    total: {
      top: estimate.meters ? formatPlannedDistance(estimate.meters / 1000) : '—',
      bottom: estimate.status === 'unavailable' ? '—' : mmss(estimate.seconds),
    },
    meters: estimate.status === 'unavailable' ? null : estimate.meters,
  };
}

function columnHeads(steps: ReadonlyArray<WorkoutStep>) {
  const parts = assignParts(steps);
  const extentOf = (list: WorkoutStep[]) => list.map((step) => compactExtent(step as never)).filter(Boolean).join(' + ');
  return {
    warmup: parts.warmup.length ? extentOf(parts.warmup) : null,
    strides: parts.strides.length
      ? parts.strides.map((set) => {
        const run = set.children?.find((child) => !isRestKind(child));
        return ltr(`${Math.max(1, Math.round(Number(set.repeatCount) || 1))}×${run ? compactExtent(run as never) : ''}`);
      }).join(' + ')
      : null,
    stages: isStageSequence(mainSets(steps)),
    sets: mainSets(steps).map((set) => {
      const extent = set.work ? compactExtent(set.work as never) : '';
      // Always "8×2m@I": the reps, the extent and its pace anchor in one run, an easy run as @E.
      const pace = set.anchor || (isEasyRun(set.work) ? 'E' : '');
      return {
        work: ltr(`${set.reps > 1 ? `${set.reps}×` : ''}${extent}${pace ? `@${pace}` : ''}`),
        rest: set.rest ? ltr(`${set.reps}×${compactExtent(set.rest as never)}`) : null,
        after: set.after ? ltr(compactExtent(set.after as never)) : null,
      };
    }),
    cooldown: parts.cooldown.length ? extentOf(parts.cooldown) : null,
  };
}

// ---- ✎ the athlete's own version ----

function parseValue(text: string, unit: string): number | null {
  const value = text.trim().replace(',', '.');
  if (!value) return null;
  if (unit === 'seconds') {
    const clock = value.match(/^(\d{1,2}):([0-5]\d)$/);
    if (clock) return Number(clock[1]) * 60 + Number(clock[2]);
  }
  if (unit === 'minutes') {
    const clock = value.match(/^(\d{1,3}):([0-5]\d)$/);
    if (clock) return Number(clock[1]) + Number(clock[2]) / 60;
  }
  const number = Number(value.replace(/[^\d.]/g, ''));
  return Number.isFinite(number) && /\d/.test(value) ? number : NaN;
}

function shownValue(value: number | null, unit: string): string {
  if (value == null) return '';
  if (unit === 'seconds') return mmss(value).replace(/[⁦-⁩]/g, '');
  return String(Math.round(value * 100) / 100);
}

const UNIT_LABELS: Record<string, string> = { meters: 'm', km: 'km', seconds: 'min:sec', minutes: 'min' };

function Stepper({
  label, text, error, onText, onCommit, onStep, unit, wide, bare,
}: {
  label: string; text: string; error?: string; onText: (text: string) => void; onCommit: () => void; onStep: (direction: 1 | -1) => void; unit?: string; wide?: boolean;
  /** The row already names the field (warm-up, cool-down), so the label is for screen readers only. */
  bare?: boolean;
}) {
  return (
    <div className={cn('g-af-field', error && 'is-invalid')}>
      {bare ? null : <span className="g-af-field-label">{label}</span>}
      <div className="g-af-stepper">
        <button type="button" onClick={() => onStep(-1)} aria-label={t('Less')}><Minus size={14} /></button>
        <input
          value={text}
          className={wide ? 'is-wide' : undefined}
          onChange={(event) => onText(event.target.value)}
          onBlur={onCommit}
          onKeyDown={(event) => { if (event.key === 'Enter') onCommit(); }}
          aria-label={label}
          aria-invalid={Boolean(error)}
          dir="ltr"
        />
        <button type="button" onClick={() => onStep(1)} aria-label={t('More')}><Plus size={14} /></button>
      </div>
      {unit ? <span className="g-af-field-unit">{unit}</span> : null}
      {error ? <span className="g-af-field-error">{error}</span> : null}
    </div>
  );
}

/** ✎ adds sets up to this many. */
const MAX_SETS = 8;

export function AdjustEditor({
  athlete, template, shape, strides, initial, onSave, onReset, onClose, sameLabel,
}: {
  athlete: ReviewAthlete; template: WorkoutTemplate; shape: EditableShape; strides: string; initial: AdjustmentFields;
  onSave: (fields: AdjustmentFields) => void; onReset: () => void; onClose: () => void;
  /** The foot when nothing changed; the board edits a scheduled workout, not the Library one. */
  sameLabel?: string;
}) {
  const stages = useMemo(() => isStageSequence(mainSets(template.steps)), [template.steps]);
  const [fields, setFields] = useState<AdjustmentFields>(initial);
  // With sets the coach added (4×800 then 4×300), the rows follow the grown workout.
  const count = fields.sets.length;
  const view = useMemo(() => (count > shape.sets.length ? editableShape(withSets(template.steps, count)) : shape), [count, shape, template.steps]);
  const anchors = view.sets.map((set) => athleteAnchor(set, athlete.pace));
  const [texts, setTexts] = useState<Partial<Record<FieldKey, string>>>({});
  const [typingErrors, setTypingErrors] = useState<Partial<Record<FieldKey, string>>>({});
  const split = (key: FieldKey) => {
    const [at, name] = key.split('.') as [string, keyof SetFields | undefined];
    return { index: Number(at), name };
  };
  const unitOf = (key: FieldKey): string => {
    if (key === 'warmup' || key === 'cooldown') return view[key]?.unit ?? '';
    const { index, name } = split(key);
    return name === 'rep' || name === 'rest' || name === 'after' ? view.sets[index]?.[name]?.unit ?? '' : '';
  };
  const valueAt = (key: FieldKey): number | null => {
    if (key === 'warmup' || key === 'cooldown') return fields[key];
    const { index, name } = split(key);
    return fields.sets[index]?.[name as keyof SetFields] ?? null;
  };
  const textOf = (key: FieldKey) => {
    if (texts[key] != null) return texts[key] as string;
    const { index, name } = split(key);
    if (name === 'repeats') return String(valueAt(key) ?? '');
    if (name === 'paceOffset') return formatPaceField(valueAt(key) ?? 0, anchors[index]).replace(/[⁦-⁩]/g, '');
    return shownValue(valueAt(key), unitOf(key));
  };
  const set = (key: FieldKey, value: number) => {
    setFields((current) => {
      if (key === 'warmup' || key === 'cooldown') return { ...current, [key]: value };
      const { index, name } = split(key);
      return { ...current, sets: current.sets.map((item, at) => (at === index ? { ...item, [name as keyof SetFields]: value } : item)) };
    });
    setTexts((current) => ({ ...current, [key]: undefined }));
    setTypingErrors((current) => ({ ...current, [key]: undefined }));
  };
  const commit = (key: FieldKey) => {
    const text = texts[key];
    if (text == null) return;
    const { index, name } = split(key);
    const value = name === 'paceOffset' ? parsePaceInput(text, anchors[index]) : name === 'repeats' ? Number(text.trim()) : parseValue(text, unitOf(key));
    if (value == null || !Number.isFinite(value)) {
      setTypingErrors((current) => ({ ...current, [key]: name === 'paceOffset' ? t('Type +5, -10 or a pace like 3:33') : t('Type a number') }));
      return;
    }
    set(key, value);
  };
  const stepBy = (key: FieldKey, direction: 1 | -1) => {
    const { name } = split(key);
    const current = valueAt(key);
    if (name === 'repeats') return set(key, Math.max(1, (current ?? 1) + direction));
    if (name === 'paceOffset') return set(key, (current ?? 0) + direction);
    if (current == null) return;
    const size = stepSize(unitOf(key));
    set(key, Math.max(size, Math.round((current + direction * size) * 100) / 100));
  };
  // "Add a set": a copy of the last set after a rest; only a set the coach added can be removed again.
  const canAdd = !stages && shape.sets.length > 0 && count < MAX_SETS;
  const addSet = () => {
    const grown = baseFields(editableShape(withSets(template.steps, count + 1)));
    setFields((current) => ({
      ...current,
      sets: [
        ...current.sets.map((item, at) => (at === count - 1 ? { ...item, after: item.after ?? grown.sets[at]?.after ?? null } : item)),
        { ...current.sets[count - 1], after: null },
      ],
    }));
  };
  const removeSet = () => {
    setFields((current) => ({
      ...current,
      sets: current.sets.slice(0, -1).map((item, at) => (at === count - 2 && at === shape.sets.length - 1 ? { ...item, after: null } : item)),
    }));
    setTexts({});
    setTypingErrors({});
  };
  const errors = { ...fieldErrors(fields), ...Object.fromEntries(Object.entries(typingErrors).filter(([, value]) => value)) } as Partial<Record<FieldKey, string>>;
  const invalid = Object.values(errors).some(Boolean);
  const base = baseFields(shape);
  const before = estimateWorkoutForAthlete(template.steps, athlete.pace ?? { anchors: null }).meters;
  const after = invalid ? null : estimateWorkoutForAthlete(applyAdjustment(template.steps, fields), athlete.pace ?? { anchors: null }).meters;
  const change = invalid ? '' : describeAdjustment(shape, fields);
  const field = (key: FieldKey, label: string, wide?: boolean, bare?: boolean) => (
    <Stepper
      key={key}
      label={label}
      text={textOf(key)}
      error={errors[key]}
      unit={unitOf(key) ? t(UNIT_LABELS[unitOf(key)] ?? '') : undefined}
      wide={wide}
      bare={bare}
      onText={(text) => setTexts((current) => ({ ...current, [key]: text }))}
      onCommit={() => commit(key)}
      onStep={(direction) => stepBy(key, direction)}
    />
  );
  // A set's own fields: repeats, length, pace and rest; a single run (10′ @T) has only its length and pace.
  const setInputs = (index: number, paceLabel: string) => {
    const item = view.sets[index];
    const lengthLabel = item.repeats != null ? t('Repeat length') : item.rep && ['seconds', 'minutes'].includes(item.rep.unit) ? t('Duration') : t('Distance');
    return [
      item.repeats != null ? field(`${index}.repeats`, t('Repeats')) : null,
      item.rep ? field(`${index}.rep`, lengthLabel) : null,
      item.pace ? field(`${index}.paceOffset`, paceLabel, true) : null,
      item.rest ? field(`${index}.rest`, t('Rest')) : null,
    ];
  };
  const several = view.sets.length > 1;
  const addButton = canAdd ? (
    <button type="button" className="g-af-editor-add" onClick={addSet} data-testid="assign-flow-editor-add-set">
      <Plus size={13} />{t('Add a set')}
    </button>
  ) : null;
  return (
    <div className="g-af-editor" data-testid="assign-flow-editor">
      <div className="g-af-editor-head">
        <b>{t('Editing for {name} only', { name: athlete.name })}</b>
        <span className="g-muted"> · {t('The Library workout does not change')}</span>
      </div>
      {several ? (
        <div className="g-af-editor-lines">
          {shape.warmup ? (
            <div className="g-af-editor-line"><span className="g-af-editor-part">{t('Warm-up')}</span><div className="g-af-editor-fields">{field('warmup', t('Warm-up'), false, true)}</div></div>
          ) : null}
          {strides ? (
            <div className="g-af-editor-line is-fixed">
              <span className="g-af-editor-part">{t('Strides')}</span>
              <span className="g-af-editor-fixed">{strides} · {t('As in the Library')}</span>
            </div>
          ) : null}
          {view.sets.map((item, index) => (
            <Fragment key={index}>
              <div className="g-af-editor-line is-main" data-testid="assign-flow-editor-set">
                <span className="g-af-editor-part">
                  {t(stages ? 'Stage {n}' : 'Set {n}', { n: index + 1 })}
                  {item.anchor ? <span className={cn('g-af-pace', `is-${paceTone(item.anchor)}`)}>{item.anchor}</span> : null}
                  {index === count - 1 && index >= shape.sets.length ? (
                    <button type="button" className="g-af-editor-remove" onClick={removeSet} aria-label={t('Remove set')} data-testid="assign-flow-editor-remove-set"><X size={12} /></button>
                  ) : null}
                </span>
                <div className="g-af-editor-fields">{setInputs(index, t('Pace'))}</div>
              </div>
              {item.after ? (
                <div className="g-af-editor-line is-gap" data-testid="assign-flow-editor-gap">
                  <span className="g-af-editor-part">{t('Rest between sets')}</span>
                  <div className="g-af-editor-fields">{field(`${index}.after`, t('Rest between sets'), false, true)}</div>
                </div>
              ) : null}
            </Fragment>
          ))}
          {addButton}
          {shape.cooldown ? (
            <div className="g-af-editor-line"><span className="g-af-editor-part">{t('Cool-down')}</span><div className="g-af-editor-fields">{field('cooldown', t('Cool-down'), false, true)}</div></div>
          ) : null}
        </div>
      ) : (
        <div className="g-af-editor-fields">
          {shape.sets.length ? setInputs(0, t('Main-part pace')) : null}
          {shape.warmup ? field('warmup', t('Warm-up')) : null}
          {shape.cooldown ? field('cooldown', t('Cool-down')) : null}
          {addButton}
        </div>
      )}
      <div className="g-af-editor-foot">
        <span className="g-small">
          {change ? <b>{change}</b> : <span className="g-muted">{sameLabel ?? t('Same as the Library workout')}</span>}
          {before && after && Math.round(before / 100) !== Math.round(after / 100)
            ? <span className="g-muted"> · {t('total {before} → {after}', { before: formatPlannedDistance(before / 1000), after: formatPlannedDistance(after / 1000) })}</span>
            : null}
        </span>
        <div className="flex gap-2">
          <button type="button" className="g-btn g-btn-sm" onClick={() => { setFields(base); setTexts({}); setTypingErrors({}); onReset(); }}>
            <RotateCcw size={13} />{t('Reset')}
          </button>
          <button type="button" className="g-btn g-btn-sm" onClick={onClose}>{t('Cancel')}</button>
          <button type="button" className="g-btn g-btn-sm g-btn-accent" disabled={invalid} onClick={() => onSave(fields)} data-testid="assign-flow-editor-save">
            {t('Save')}
          </button>
        </div>
      </div>
    </div>
  );
}

// ---- the parts table (the assign flow and the board's fit lens) ----

export type PartsTableMember = {
  /** The athlete id unless one athlete has more than one row (several days). */
  key?: string;
  athleteId: string;
  name: string;
  /** This athlete's own version of the workout (✎ adjustments applied). */
  steps: ReadonlyArray<WorkoutStep>;
  pace?: AthletePaceContext;
  /** Dimmed: not checked, or the day is skipped. */
  off?: boolean;
  /** Chips after the name: "Adjusted", warnings. */
  chips?: ReactNode;
  /** The line under the name: week km, quality count. */
  meta?: ReactNode;
  edit?: { open: boolean; on: boolean; onToggle: () => void; content: ReactNode };
};

export type PartsTableSection = { key: string; name: string; members: PartsTableMember[] };

/** Athlete · Warm-up · Strides · Main part (and its rest) per set · Cool-down · Total · ✎; the columns come from `steps`. */
export function AssignPartsTable({
  steps, sections, selection, compact, cards, testIds,
}: {
  steps: ReadonlyArray<WorkoutStep>;
  sections: ReadonlyArray<PartsTableSection>;
  /** Checkboxes per athlete and per group; left out in the fit lens. */
  selection?: { checked: ReadonlySet<string>; toggle: (ids: string[], on: boolean) => void };
  /** Inside the fit lens: no minimum height, the lens scrolls. */
  compact?: boolean;
  /** The phone: one card per athlete (full name, km, warnings, parts × pace/time, ✎ Adjust) instead of the wide table. */
  cards?: boolean;
  testIds?: { table?: string; row?: string; edit?: string };
}) {
  // The columns follow the widest version: an athlete whose own version adds a set gets its column (2026-10-31 QA).
  const heads = useMemo(() => columnHeads(sections.reduce<ReadonlyArray<WorkoutStep>>(
    (widest, section) => section.members.reduce((acc, member) => (mainSets(member.steps).length > mainSets(acc).length ? member.steps : acc), widest),
    steps,
  )), [steps, sections]);
  const allIds = sections.flatMap((section) => section.members.map((member) => member.athleteId));
  const allOn = Boolean(selection) && allIds.length > 0 && allIds.every((id) => selection?.checked.has(id));
  const setColumns = heads.sets.reduce((sum, set) => sum + 1 + (set.rest ? 1 : 0) + (set.after ? 1 : 0), 0);
  const columns = (selection ? 1 : 0) + 1 + (heads.warmup ? 1 : 0) + (heads.strides ? 1 : 0) + (setColumns || (heads.strides ? 0 : 1)) + (heads.cooldown ? 1 : 0) + 1 + 1;

  const cell = (value: Cell | null, main = false) => (
    <td className={cn('g-af-num', main && 'is-main')}>
      {value ? (<><span className="g-af-top">{value.top}</span><span className="g-af-bottom">{value.bottom}</span></>) : '—'}
    </td>
  );

  const memberRow = (member: PartsTableMember) => {
    const row = reviewRow(member.steps, member.pace);
    const edit = member.edit;
    return (
      <Fragment key={member.key ?? member.athleteId}>
        <tr className={cn(member.off && 'is-off', edit?.open && 'is-editing')} data-athlete-id={member.athleteId} data-testid={testIds?.row}>
          {selection ? (
            <td className="g-af-check">
              <input type="checkbox" checked={selection.checked.has(member.athleteId)} onChange={(event) => selection.toggle([member.athleteId], event.target.checked)} aria-label={member.name} />
            </td>
          ) : null}
          <td className="g-af-athlete">
            <div className="flex flex-wrap items-center gap-1.5">
              <b>{member.name}</b>
              {member.chips}
            </div>
            <div className="g-af-athlete-meta">
              {member.meta}
              {!member.pace?.anchors ? <span className="g-af-nopace">{t('No paces yet')}</span> : null}
            </div>
          </td>
          {heads.warmup ? cell(row.warmup) : null}
          {heads.strides ? cell(row.strides) : null}
          {heads.sets.length ? heads.sets.map((set, index) => (
            <Fragment key={index}>
              {cell(row.sets[index]?.work ?? null, true)}
              {set.rest ? cell(row.sets[index]?.rest ?? null) : null}
              {set.after ? cell(row.sets[index]?.after ?? null) : null}
            </Fragment>
          )) : heads.strides ? null : cell(null, true)}
          {heads.cooldown ? cell(row.cooldown) : null}
          {cell(row.total)}
          <td className="g-af-edit-cell">
            {edit ? (
              <button
                type="button"
                className={cn('g-af-edit-btn', (edit.on || edit.open) && 'is-on')}
                onClick={edit.onToggle}
                aria-label={t('Edit for {name}', { name: member.name })}
                aria-expanded={edit.open}
                data-testid={testIds?.edit}
              >
                <Pencil size={14} />
              </button>
            ) : null}
          </td>
        </tr>
        {edit?.open ? (
          <tr className="g-af-editor-row">
            <td colSpan={columns}>{edit.content}</td>
          </tr>
        ) : null}
      </Fragment>
    );
  };

  const memberCard = (member: PartsTableMember) => {
    const row = reviewRow(member.steps, member.pace);
    // A card shows this athlete's own sets, also when their version adds or removes one.
    const own = columnHeads(member.steps);
    const edit = member.edit;
    const line = (key: string, label: ReactNode, value: Cell | null, main = false) => (value ? (
      <tr key={key} className={cn(main && 'is-main')}>
        <th scope="row">{label}</th>
        <td>{value.top}</td>
        <td>{value.bottom}</td>
      </tr>
    ) : null);
    return (
      <article
        key={member.key ?? member.athleteId}
        className={cn('g-af-card', member.off && 'is-off', edit?.open && 'is-editing')}
        data-athlete-id={member.athleteId}
        data-testid={testIds?.row}
      >
        <header className="g-af-card-head">
          {selection ? (
            <input type="checkbox" className="g-af-card-check" checked={selection.checked.has(member.athleteId)} onChange={(event) => selection.toggle([member.athleteId], event.target.checked)} aria-label={member.name} />
          ) : null}
          <div className="g-af-card-who">
            <b className="g-af-card-name">{member.name}</b>
            <div className="g-af-athlete-meta">
              {member.meta}
              {!member.pace?.anchors ? <span className="g-af-nopace">{t('No paces yet')}</span> : null}
            </div>
          </div>
        </header>
        {member.chips ? <div className="g-af-card-chips">{member.chips}</div> : null}
        <table className="g-af-card-parts">
          <thead><tr><th aria-label={t('Workout parts')} /><th>{t('Pace')}</th><th>{t('Time')}</th></tr></thead>
          <tbody>
            {line('w', t('Warm-up'), row.warmup)}
            {line('s', t('Strides'), row.strides)}
            {own.sets.map((set, index) => (
              <Fragment key={index}>
                {line(`m${index}`, (
                  <>
                    {own.sets.length > 1 ? t(own.stages ? 'Main part · stage {n}' : 'Main part · set {n}', { n: index + 1 }) : t('Main part')}
                    <small>{set.work}</small>
                  </>
                ), row.sets[index]?.work ?? null, true)}
                {row.sets[index]?.rest ? (
                  <tr className="is-rest">
                    <th scope="row">{t('Rest')}</th>
                    <td colSpan={2}>{row.sets[index]?.rest?.top} · {row.sets[index]?.rest?.bottom}</td>
                  </tr>
                ) : null}
                {row.sets[index]?.after ? (
                  <tr className="is-rest">
                    <th scope="row">{t('Rest between sets')}</th>
                    <td colSpan={2}>{row.sets[index]?.after?.top} · {row.sets[index]?.after?.bottom}</td>
                  </tr>
                ) : null}
              </Fragment>
            ))}
            {line('c', t('Cool-down'), row.cooldown)}
          </tbody>
        </table>
        <footer className="g-af-card-foot">
          <span className="g-af-card-total"><b>{row.total.top}</b> · {row.total.bottom}</span>
          {edit ? (
            <button
              type="button"
              className={cn('g-af-card-edit', (edit.on || edit.open) && 'is-on')}
              onClick={edit.onToggle}
              aria-label={t('Edit for {name}', { name: member.name })}
              aria-expanded={edit.open}
              data-testid={testIds?.edit}
            >
              <Pencil size={14} /> {t('Adjust')}
            </button>
          ) : null}
        </footer>
        {edit?.open ? <div className="g-af-card-editor">{edit.content}</div> : null}
      </article>
    );
  };

  if (cards) {
    return (
      <div className="g-af-cards" data-testid={testIds?.table}>
        {sections.map((section) => {
          const ids = section.members.map((member) => member.athleteId);
          const on = Boolean(selection) && ids.every((id) => selection?.checked.has(id));
          return (
            <section key={section.key} className="g-af-card-group">
              {section.name ? (
                <label className="g-af-card-group-head">
                  {selection ? <input type="checkbox" checked={on} onChange={(event) => selection.toggle(ids, event.target.checked)} /> : null}
                  <span>{section.name}</span> <span className="g-muted">· {ids.length}</span>
                </label>
              ) : null}
              {section.members.map(memberCard)}
            </section>
          );
        })}
      </div>
    );
  }

  return (
    <div className={cn('g-af-table-wrap', compact && 'is-compact')}>
      <table className="g-af-table" data-testid={testIds?.table}>
        <thead>
          <tr>
            {selection ? (
              <th className="g-af-check"><input type="checkbox" checked={allOn} onChange={(event) => selection.toggle(allIds, event.target.checked)} aria-label={t('All athletes')} /></th>
            ) : null}
            <th>{t('Athlete')}</th>
            {heads.warmup ? <th>{t('Warm-up')}<small>{heads.warmup}</small></th> : null}
            {heads.strides ? <th>{t('Strides')}<small>{heads.strides}</small></th> : null}
            {heads.sets.length ? heads.sets.map((set, index) => (
              <Fragment key={index}>
                <th className="is-main">
                  {heads.sets.length > 1 ? t(heads.stages ? 'Main part · stage {n}' : 'Main part · set {n}', { n: index + 1 }) : t('Main part')}
                  <small>{set.work}</small>
                </th>
                {set.rest ? <th>{t('Rest')}<small>{set.rest}</small></th> : null}
                {set.after ? <th>{t('Rest between sets')}<small>{set.after}</small></th> : null}
              </Fragment>
            )) : heads.strides ? null : <th className="is-main">{t('Main part')}</th>}
            {heads.cooldown ? <th>{t('Cool-down')}<small>{heads.cooldown}</small></th> : null}
            <th>{t('Total')}</th>
            <th aria-label={t('Edit')} />
          </tr>
        </thead>
        <tbody>
          {sections.map((section) => {
            const ids = section.members.map((member) => member.athleteId);
            const on = Boolean(selection) && ids.every((id) => selection?.checked.has(id));
            return (
              <Fragment key={section.key}>
                {section.name ? (
                  <tr className="g-af-group-row">
                    {selection ? (
                      <td className="g-af-check"><input type="checkbox" checked={on} onChange={(event) => selection.toggle(ids, event.target.checked)} aria-label={section.name} /></td>
                    ) : null}
                    <td colSpan={columns - (selection ? 1 : 0)}>{section.name} <span className="g-muted">· {ids.length}</span></td>
                  </tr>
                ) : null}
                {section.members.map(memberRow)}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ---- the table ----

export function AssignFlowReview({
  template, athletes, groups, checked, onCheckedChange, adjustments, onAdjust, onReplaceWorkout, notes, onNotesChange, onContinue, continueLabel, busy = false,
}: AssignFlowReviewProps) {
  const [editing, setEditing] = useState('');
  const [tipsOpen, setTipsOpen] = useState(true);
  const tips = (template.coachTips ?? []).filter((tip) => tip.title.trim() || tip.body.trim());
  const shape = useMemo(() => editableShape(template.steps), [template.steps]);
  const recipe = useMemo(() => recipeCard(template.steps), [template.steps]);
  const stages = useMemo(() => isStageSequence(mainSets(template.steps)), [template.steps]);
  const code = liveWorkoutCode({ code: template.code, workoutType: template.workoutType, steps: template.steps, name: template.name });
  // The coach sees what the athlete will read and writes their notes before assigning; an empty description falls back to the builder's suggestion.
  const description = useMemo(() => {
    const own = (template.description ?? '').trim();
    if (own) return own;
    const blocks = stepsToBlocks(template.steps);
    return blocks ? describeWorkout(template.workoutType, blocks) : '';
  }, [template.description, template.steps, template.workoutType]);
  const sections = useMemo(() => {
    const seen = new Set<string>();
    const byId = new Map(athletes.map((athlete) => [athlete.athleteId, athlete]));
    const list = groups
      .map((group) => {
        const members = (group.memberAthleteIds ?? []).filter((id) => byId.has(id) && !seen.has(id));
        members.forEach((id) => seen.add(id));
        return { key: group.groupId, name: group.name, members: members.map((id) => byId.get(id) as ReviewAthlete) };
      })
      .filter((section) => section.members.length > 0);
    const rest = athletes.filter((athlete) => !seen.has(athlete.athleteId));
    if (rest.length > 0) list.push({ key: '__other', name: list.length ? t('Other athletes') : '', members: rest });
    return list;
  }, [athletes, groups]);

  const toggle = (ids: string[], on: boolean) => {
    const next = new Set(checked);
    ids.forEach((id) => (on ? next.add(id) : next.delete(id)));
    onCheckedChange(next);
  };
  const allIds = athletes.map((athlete) => athlete.athleteId);
  const allOn = allIds.length > 0 && allIds.every((id) => checked.has(id));
  const unchecked = athletes.filter((athlete) => !checked.has(athlete.athleteId));
  const adjustedCount = [...adjustments.keys()].filter((id) => checked.has(id)).length;
  const members = (list: ReadonlyArray<ReviewAthlete>): PartsTableMember[] => list.map((athlete) => {
    const fields = adjustments.get(athlete.athleteId);
    const isChecked = checked.has(athlete.athleteId);
    const quality = athlete.quality;
    const heavy = quality.planned >= QUALITY_WARN_COUNT;
    const badge = fields ? describeAdjustment(shape, fields) : '';
    const steps = fields ? applyAdjustment(template.steps, fields) : template.steps;
    const threshold = thresholdOverLimit(steps, athlete.targetKm);
    return {
      athleteId: athlete.athleteId,
      name: athlete.name,
      steps,
      pace: athlete.pace,
      off: !isChecked,
      chips: (
        <>
          {badge ? <span className="g-af-adjusted">{t('Adjusted')} · {badge}</span> : null}
          {heavy ? (
            <span className="g-af-warn-chip"><AlertTriangle size={12} />{tn(quality.planned, 'Already {count} quality workout this week', 'Already {count} quality workouts this week')}</span>
          ) : null}
          {threshold ? (
            <span className="g-af-warn-chip" data-testid="assign-threshold-warning" title={t('Daniels: threshold pace up to 10% of the weekly volume')}>
              <AlertTriangle size={12} />{t('T {km} km · over 10% of the week ({limit} km)', { km: ltr(String(threshold.km)), limit: ltr(String(threshold.limitKm)) })}
            </span>
          ) : null}
        </>
      ),
      meta: (
        <>
          {athlete.weekKm != null ? (
            <span>{athlete.targetKm ? ltr(`${Math.round(athlete.weekKm)}/${Math.round(athlete.targetKm)}`) : ltr(String(Math.round(athlete.weekKm)))} {t('km')}</span>
          ) : null}
          <span>
            {ltr(`${quality.done}/${quality.planned}`)}{isChecked ? <span className="g-af-preview"> → {ltr(`${quality.done}/${quality.planned + 1}`)}</span> : null} {t('quality')}
          </span>
        </>
      ),
      edit: {
        open: editing === athlete.athleteId,
        on: Boolean(fields),
        onToggle: () => setEditing((current) => (current === athlete.athleteId ? '' : athlete.athleteId)),
        content: (
          <AdjustEditor
            athlete={athlete}
            template={template}
            shape={shape}
            strides={recipe.strides.length ? stridesLine(recipe.strides) : ''}
            initial={fields ?? baseFields(shape)}
            onSave={(next) => { onAdjust(athlete.athleteId, isSameFields(next, baseFields(shape)) ? null : next); setEditing(''); }}
            onReset={() => onAdjust(athlete.athleteId, null)}
            onClose={() => setEditing('')}
          />
        ),
      },
    };
  });

  return (
    <div className="g-af-review" data-testid="assign-flow-review">
      {/* One compact band: the workout as a strip of its parts, so the athletes table keeps the screen; description, notes and tips show by default. */}
      <section className="g-af-review-head">
        <div className="g-af-head-top">
          <h2 className="g-af-workout-name">{template.name}</h2>
          <WorkoutTypeTag workoutType={libraryItemType(template)} />
          <WorkoutCodeChip code={code} />
          <div className="g-af-head-actions">
            {tips.length ? (
              <button type="button" className={cn('g-btn g-btn-sm', tipsOpen && 'is-on')} aria-expanded={tipsOpen} onClick={() => setTipsOpen((open) => !open)} data-testid="assign-flow-tips-toggle">
                {tips.some((tip) => tip.warn) ? <span className="g-af-tip-dot is-warn" aria-hidden="true" /> : null}
                {t('Professional tips')} <span className="g-muted">{tips.length}</span>
                <ChevronDown size={14} className={cn('transition-transform', tipsOpen && 'rotate-180')} />
              </button>
            ) : null}
            <button type="button" className="g-btn g-btn-sm" onClick={onReplaceWorkout}><Replace size={14} />{t('Change workout')}</button>
          </div>
        </div>
        <ol className="g-af-strip" aria-label={t('Workout parts')}>
          {recipe.warmup ? <li className="g-af-seg"><span>{t('Warm-up')}</span><b>{recipe.warmup}</b></li> : null}
          {recipe.strides.length ? <li className="g-af-seg"><span>{t('Strides')}</span><b>{stridesLine(recipe.strides)}</b></li> : null}
          {recipe.mains.map((block, index) => (
            <Fragment key={index}>
              <li className="g-af-seg is-main">
                <span>{recipe.mains.length > 1 ? t(stages ? 'Main part · stage {n}' : 'Main part · set {n}', { n: index + 1 }) : t('Main part')}</span>
                <b>
                  {block.repeats ? `${block.repeats} × ` : ''}{block.extent}
                  {block.anchor ? <> {t('pace {anchor}', { anchor: block.anchor })}</> : null}
                  {block.rest ? <span className="g-af-rest"> · {t('rest {value}', { value: block.rest })}</span> : null}
                </b>
              </li>
              {block.after ? <li className="g-af-seg"><span>{t('Rest between sets')}</span><b>{block.after}</b></li> : null}
            </Fragment>
          ))}
          {recipe.cooldown ? <li className="g-af-seg"><span>{t('Cool-down')}</span><b>{recipe.cooldown}</b></li> : null}
        </ol>
        <dl className="g-af-notes" data-testid="assign-flow-notes">
          {description ? <div><dt>{t('About this workout')}</dt><dd>{description}</dd></div> : null}
          <div>
            <dt><label htmlFor="assign-flow-notes-input">{t('Coach notes')}</label></dt>
            <dd>
              <textarea
                id="assign-flow-notes-input"
                className="g-input g-af-notes-input"
                rows={2}
                value={notes}
                onChange={(event) => onNotesChange(event.target.value)}
                placeholder={t('Instructions for running it.')}
                data-testid="assign-flow-notes-input"
              />
            </dd>
          </div>
        </dl>
        {tipsOpen ? (
          <ul className="g-af-tips" data-testid="assign-flow-tips">
            {tips.map((tip, index) => (
              <li key={index}>
                <span className={cn('g-af-tip-dot', tip.warn && 'is-warn')} aria-hidden="true" />
                <span>{tip.title ? <b>{tip.title}</b> : null}{tip.title && tip.body ? ' · ' : null}{tip.body ? <span className="g-muted">{tip.body}</span> : null}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <div className="g-af-quick">
        <span className="g-af-quick-label">{t('Quick pick')}</span>
        {groups.filter((group) => (group.memberAthleteIds ?? []).some((id) => allIds.includes(id))).map((group) => {
          const ids = (group.memberAthleteIds ?? []).filter((id) => allIds.includes(id));
          const on = ids.length > 0 && ids.every((id) => checked.has(id)) && checked.size === ids.length;
          return (
            <button key={group.groupId} type="button" className={cn('g-af-pill', on && 'is-on')} onClick={() => onCheckedChange(new Set(ids))}>
              {group.name} <span className="g-muted">{ids.length}</span>
            </button>
          );
        })}
        <button type="button" className={cn('g-af-pill', allOn && 'is-on')} onClick={() => onCheckedChange(new Set(allIds))}>
          {t('The whole club')} <span className="g-muted">{allIds.length}</span>
        </button>
      </div>

      <AssignPartsTable
        steps={template.steps}
        sections={sections.map((section) => ({ key: section.key, name: section.name, members: members(section.members) }))}
        selection={{ checked, toggle }}
        cards
        testIds={{ row: 'assign-flow-review-row', edit: 'assign-flow-edit' }}
      />

      <div className="g-af-footer">
        <span className="g-small g-muted" data-testid="assign-flow-review-status">
          {tn(checked.size, '{count} checked', '{count} checked')}
          {adjustedCount ? ` · ${tn(adjustedCount, '{count} adjusted', '{count} adjusted')}` : ''}
          {unchecked.length > 0 && unchecked.length <= 2
            ? ` · ${unchecked.map((athlete) => t('{name} not checked ({done}/{planned} quality)', { name: athlete.name, done: athlete.quality.done, planned: athlete.quality.planned })).join(' · ')}`
            : unchecked.length > 2 ? ` · ${tn(unchecked.length, '{count} not checked', '{count} not checked')}` : ''}
        </span>
        <button type="button" className="g-btn g-btn-accent" disabled={checked.size === 0 || busy} onClick={onContinue} data-testid="assign-flow-continue-date">
          {busy ? <Loader2 size={14} className="animate-spin" /> : null}
          {continueLabel ?? `${t('Continue to the day')} · ${checked.size}`} {continueLabel ? null : <ChevronLeft size={16} />}
        </button>
      </div>
    </div>
  );
}
