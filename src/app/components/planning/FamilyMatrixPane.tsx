import { Fragment, useMemo, useState, type DragEvent } from 'react';
import { BookmarkPlus, ChevronLeft, Copy, ListOrdered, Pencil, Plus, X } from 'lucide-react';
import { t, tn } from '../../i18n/i18n.ts';
import type { WorkoutStep, WorkoutTemplate } from '../../api/planning-contracts';
import { cn } from '../ui/utils';
import { formatPaceClock } from '../../utils/formatters';
import { recipeCard, stridesLine } from '../coach-board/assign-flow';
import { estimateWorkoutForAthlete, type AthletePaceContext } from '../coach-board/athlete-estimate';
import { liveWorkoutCode } from './workout-code';
import { WorkoutCodeChip } from './WorkoutCodeChip';
import { StepsStructureBar } from './WorkoutStructureBar';
import { OtherChip } from './OtherChip';
import { anchorBadge, anchorTone, clubPaceRange, usageLine } from './family-browser-model';
import { memberOffset, versions, type FamilyCellState, type LibraryFamily, type TemplateUse } from './library-families';
import { formChips, formTitle, tokenText, type CatalogAxis, type CatalogCell, type ParamToken } from './workout-catalog';

// The open family: its matrix (reps × rest, or the shape's own axes) with the km of every cell, the times each was
// used, Daniels' hatched cells and the dashed ones missing inside the range in use; under it the chosen cell as a
// recipe with the club's pace range, and the actions. On a phone the same pane is a bottom sheet.

export const CELL_DRAG_TYPE = 'application/x-rc-cell';
/** Set beside the cell key when the cell is a saved workout (the board schedules that one). */
export const TEMPLATE_DRAG_TYPE = 'application/x-rc-template';

export type CellChoice = { family: LibraryFamily<WorkoutTemplate>; cell: CatalogCell; template: WorkoutTemplate | null };

type Props = {
  family: LibraryFamily<WorkoutTemplate>;
  cells: FamilyCellState[][];
  rows: ReadonlyArray<ParamToken>;
  cols: ReadonlyArray<ParamToken>;
  selectedKey: string | null;
  onSelectCell: (key: string) => void;
  /** A chip (pace, rep length, float) changed. */
  onChip: (axis: CatalogAxis, token: ParamToken) => void;
  onAddRow: (token: ParamToken) => void;
  onAddCol: (token: ParamToken) => void;
  /** The same shape measured the other way (distance ↔ time), when there is one. */
  twin: { label: string; active: 'distance' | 'time'; onToggle: () => void } | null;
  usage: ReadonlyMap<string, TemplateUse>;
  athletes: ReadonlyArray<{ pace?: AthletePaceContext }>;
  referencePace: AthletePaceContext;
  assignLabel: string;
  onAssign: (choice: CellChoice) => void;
  onCreate?: (choice: CellChoice) => void;
  onEditCell?: (choice: CellChoice) => void;
  /** "Edit" on a saved cell too (the phone): the builder opens with the Library's workout. */
  editSaved?: boolean;
  onDetails?: (template: WorkoutTemplate) => void;
  /** Progressions: "בנה שלבים" opens the stage editor from the chosen cell (or a default when none is chosen). */
  onBuildStages?: (steps: ReadonlyArray<WorkoutStep> | null) => void;
  /** Fartleks: "שמירה כצורה" opens the shape editor with one round of the chosen cell. */
  onSaveShape?: (steps: ReadonlyArray<WorkoutStep> | null) => void;
  onClose: () => void;
  busy?: boolean;
};

const CAP_PREFIX = /^[^:：]+[:：]\s*/;

export function FamilyMatrixPane({
  family, cells, rows, cols, selectedKey, onSelectCell, onChip, onAddRow, onAddCol, twin, usage, athletes, referencePace,
  assignLabel, onAssign, onCreate, onEditCell, editSaved, onDetails, onBuildStages, onSaveShape, onClose, busy,
}: Props) {
  const form = family.form;
  const flat = useMemo(() => cells.flat(), [cells]);
  const selected = flat.find((state) => state.cell.key === selectedKey) ?? null;
  const chips = form ? formChips(form) : [];
  const heldOffsets = new Set(family.members.map(memberOffset).map((token) => token ?? 'o0'));
  const [pickedId, setPickedId] = useState('');
  const template = (selected?.members.find((member) => member.template.templateId === pickedId) ?? selected?.members[0])?.template ?? null;
  const tone = anchorTone(family.anchor);

  if (!form) return null;

  const choice = (state: FamilyCellState): CellChoice => ({ family, cell: state.cell, template: state.members[0]?.template ?? null });
  const onDrag = (event: DragEvent, state: FamilyCellState) => {
    event.dataTransfer.setData(CELL_DRAG_TYPE, state.cell.key);
    const saved = state.members[0]?.template;
    if (saved) event.dataTransfer.setData(TEMPLATE_DRAG_TYPE, `${saved.templateId}
${saved.name}`);
    event.dataTransfer.setData('text/plain', state.cell.code);
    event.dataTransfer.effectAllowed = 'copy';
  };

  const cellButton = (state: FamilyCellState, label: string) => {
    const filled = state.members.length > 0;
    return (
      <button
        key={state.cell.key}
        type="button"
        role="gridcell"
        className={cn('g-lf-cell', filled && 'is-filled', state.duplicate && 'is-dup', state.missing && 'is-missing', state.cell.cap && 'is-cap', state.cell.key === selectedKey && 'is-on')}
        data-anchor={tone}
        aria-selected={state.cell.key === selectedKey}
        aria-label={`${label} · ${t('{km} km', { km: state.cell.km.toFixed(1) })}${state.cell.cap ? ` · ${state.cell.cap}` : ''}`}
        title={state.cell.cap ?? (state.missing ? t('Missing in this family: click to create') : undefined)}
        draggable
        onDragStart={(event) => onDrag(event, state)}
        onClick={() => { setPickedId(''); onSelectCell(state.cell.key); }}
        onDoubleClick={() => onAssign(choice(state))}
        data-testid="family-cell"
      >
        <span className="g-lf-cell-km g-num">{state.cell.km.toFixed(1)}</span>
        {state.uses > 0 ? <sup className="g-lf-cell-uses g-num" aria-label={tn(state.uses, '{count} use', '{count} uses')}>{state.uses}</sup> : null}
        {state.missing ? <Plus size={11} className="g-lf-cell-plus" aria-hidden /> : null}
      </button>
    );
  };

  const header = `${t(form.rows.label)}${form.cols ? ` × ${t(form.cols.label)}` : ''} · ${t('total km')}`;
  const count = versions(family);

  return (
    <section className="g-lf-pane" aria-label={family.title} data-testid="family-pane">
      <div className="g-lf-sheet-grab" aria-hidden />
      <header className="g-lf-pane-head">
        <div className="min-w-0">
          <h2 className="g-lf-pane-title">
            {family.title}
            {anchorBadge(family.anchor) ? <span className="g-lf-anchor" data-anchor={tone}>{anchorBadge(family.anchor)}</span> : null}
          </h2>
          <p className="g-lf-pane-sub">
            {family.catalogOnly ? t('From the catalog') : tn(count, '{count} version', '{count} versions')}
            <span aria-hidden> · </span>{header}
          </p>
        </div>
        <button type="button" className="g-lf-icon-btn g-lf-pane-close" aria-label={t('Close')} onClick={onClose}><X size={16} /></button>
      </header>

      {twin || chips.length ? (
        <div className="g-lf-chips-rows">
          {twin ? (
            <div className="g-lf-seg" role="radiogroup" aria-label={twin.label}>
              {(['distance', 'time'] as const).map((kind) => (
                <button key={kind} type="button" role="radio" aria-checked={twin.active === kind} className={cn(twin.active === kind && 'is-on')} onClick={() => twin.active !== kind && twin.onToggle()}>
                  {kind === 'distance' ? t('Distance') : t('Time')}
                </button>
              ))}
            </div>
          ) : null}
          {chips.map((axis) => (
            <ChipAxis
              key={axis.key}
              axis={axis}
              value={selected?.cell.params[axis.key] ?? family.params[axis.key] ?? (axis.kind === 'offset' ? 'o0' : undefined)}
              held={axis.kind === 'offset' ? heldOffsets : undefined}
              onPick={(token) => onChip(axis, token)}
            />
          ))}
        </div>
      ) : null}

      {onBuildStages && form.type === 'progression' ? (
        <button type="button" className="g-lf-chip g-lf-other g-ps-open" onClick={() => onBuildStages(template?.steps ?? selected?.cell.steps ?? null)} data-testid="family-build-stages">
          <ListOrdered size={14} /> {t('Build stages')}
        </button>
      ) : null}
      {onSaveShape && form.type === 'fartlek' && !form.id.startsWith('fks-') ? (
        <button type="button" className="g-lf-chip g-lf-other g-ps-open" onClick={() => onSaveShape(template?.steps ?? selected?.cell.steps ?? null)} data-testid="family-save-shape">
          <BookmarkPlus size={14} /> {t('Save as a shape')}
        </button>
      ) : null}

      {form.cols ? (
        <div className="g-lf-matrix-wrap">
          <div className="g-lf-matrix" role="grid" aria-label={header} style={{ gridTemplateColumns: `auto repeat(${cols.length}, minmax(52px, 1fr)) auto` }}>
            <span className="g-lf-corner" role="columnheader">{t(form.rows.label)} ↓ · {t(form.cols.label)} ←</span>
            {cols.map((col) => <span key={col} className="g-lf-colhead g-num" role="columnheader">{tokenText(col, form.cols as CatalogAxis)}</span>)}
            <span className="g-lf-colhead"><OtherChip axis={form.cols} onAdd={onAddCol} /></span>
            {cells.map((row, r) => (
              <div key={rows[r]} role="row" className="contents">
                <span className="g-lf-rowhead g-num" role="rowheader">{tokenText(rows[r], form.rows)}</span>
                {row.map((state) => cellButton(state, `${tokenText(rows[r], form.rows)} × ${tokenText(state.cell.params[(form.cols as CatalogAxis).key], form.cols as CatalogAxis)}`))}
                <span aria-hidden />
              </div>
            ))}
            <span className="g-lf-rowhead"><OtherChip axis={form.rows} onAdd={onAddRow} /></span>
          </div>
        </div>
      ) : (
        <div className="g-lf-ladder" role="grid" aria-label={header}>
          {cells.map((row, r) => (
            <div key={rows[r]} className="g-lf-ladder-step" role="row">
              <span className="g-lf-rowhead g-num">{tokenText(rows[r], form.rows)}</span>
              {cellButton(row[0], tokenText(rows[r], form.rows))}
            </div>
          ))}
          <OtherChip axis={form.rows} onAdd={onAddRow} className="g-lf-ladder-other" />
        </div>
      )}

      <ul className="g-lf-legend" aria-label={t('Legend')}>
        <li><i className="is-filled" data-anchor={tone} />{t('In the library')}</li>
        <li><i className="is-missing" />{t('Missing: click to create')}</li>
        <li><i className="is-cap" />{t('Beyond Daniels')}</li>
        <li><sup className="g-lf-cell-uses">3</sup>{t('Times used (90 days)')}</li>
      </ul>

      {selected ? (
        <CellRecipe
          family={family}
          state={selected}
          template={template}
          onPick={setPickedId}
          usage={usage}
          athletes={athletes}
          referencePace={referencePace}
          assignLabel={assignLabel}
          onAssign={() => onAssign({ family, cell: selected.cell, template })}
          onCreate={onCreate && !form.boardOnly && selected.members.length === 0 ? () => onCreate({ family, cell: selected.cell, template: null }) : undefined}
          onEdit={onEditCell && !form.boardOnly && (selected.members.length === 0 || (editSaved && template))
            ? () => onEditCell({ family, cell: selected.cell, template: selected.members.length === 0 ? null : template })
            : undefined}
          onDetails={onDetails && template ? () => onDetails(template) : undefined}
          busy={busy}
        />
      ) : (
        <p className="g-lf-hint">{t('Pick a cell to see the workout. Double-click goes straight to the athletes.')}</p>
      )}

      {family.combined.length ? (
        <div className="g-lf-combined">
          <h3>{t('Combined')}</h3>
          <ul>
            {family.combined.map(({ template: one }) => (
              <li key={one.templateId}>
                <button type="button" onClick={() => onDetails?.(one)} disabled={!onDetails}>
                  <span className="min-w-0 truncate">{one.name}</span>
                  <WorkoutCodeChip code={liveWorkoutCode({ code: one.code, workoutType: one.workoutType, steps: one.steps, name: one.name })} />
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <p className="g-lf-form-title">{formTitle(form)} · {t(form.blurb)}</p>
    </section>
  );
}

/** A chip row; `held` marks the values that hold saved workouts (a pace adjustment the coach already used). */
function ChipAxis({ axis, value, held, onPick }: { axis: CatalogAxis; value: ParamToken | undefined; held?: ReadonlySet<ParamToken>; onPick: (token: ParamToken) => void }) {
  const extra = [value, ...(held ?? [])].filter((token): token is ParamToken => Boolean(token) && !axis.values.includes(token as ParamToken));
  const values = [...axis.values, ...new Set(extra)];
  if (values.length <= 1 && !axis.other) return null;
  return (
    <div className="g-lf-chip-row" role="radiogroup" aria-label={t(axis.label)}>
      <span className="g-lf-chip-label">{t(axis.label)}</span>
      {values.map((token) => (
        <button
          key={token}
          type="button"
          role="radio"
          aria-checked={token === value}
          className={cn('g-lf-chip', token === value && 'is-on')}
          data-anchor={axis.kind === 'anchor' ? anchorTone(token.slice(1)) : undefined}
          onClick={() => onPick(token)}
        >
          {tokenText(token, axis)}
          {held?.has(token) && token !== value ? <span className="g-lf-chip-dot" aria-label={t('Has saved workouts')} /> : null}
        </button>
      ))}
      <OtherChip axis={axis} onAdd={onPick} />
    </div>
  );
}

function CellRecipe({
  family, state, template, onPick, usage, athletes, referencePace, assignLabel, onAssign, onCreate, onEdit, onDetails, busy,
}: {
  family: LibraryFamily<WorkoutTemplate>;
  state: FamilyCellState;
  template: WorkoutTemplate | null;
  onPick: (templateId: string) => void;
  usage: ReadonlyMap<string, TemplateUse>;
  athletes: ReadonlyArray<{ pace?: AthletePaceContext }>;
  referencePace: AthletePaceContext;
  assignLabel: string;
  onAssign: () => void;
  onCreate?: () => void;
  onEdit?: () => void;
  onDetails?: () => void;
  busy?: boolean;
}) {
  const steps = template?.steps ?? state.cell.steps;
  const recipe = recipeCard(steps);
  const estimate = estimateWorkoutForAthlete(steps, referencePace);
  const club = clubPaceRange(steps, athletes);
  const use = usageLine(template ? usage.get(template.templateId) ?? null : null);
  const code = template ? liveWorkoutCode({ code: template.code, workoutType: template.workoutType, steps: template.steps, name: template.name }) : state.cell.code;
  const boardOnly = Boolean(family.form?.boardOnly);
  const minutes = estimate.seconds ? Math.round(estimate.seconds / 60) : null;

  return (
    <div className="g-lf-recipe" data-testid="family-recipe">
      <div className="g-lf-code-row">
        <WorkoutCodeChip code={code} />
        {state.members.length === 0 ? <span className="g-lf-tag">{boardOnly ? t('Board only') : t('Not in the library yet')}</span> : null}
      </div>
      {state.duplicate ? (
        <div className="g-lf-dup" role="note">
          <Copy size={14} aria-hidden />
          <span>{t('{count} identical workouts in this cell', { count: state.members.length })}</span>
          <span className="g-lf-dup-list">
            {state.members.map(({ template: one }) => (
              <button key={one.templateId} type="button" className={cn('g-lf-chip', one === template && 'is-on')} onClick={() => onPick(one.templateId)}>
                {one.name}
              </button>
            ))}
          </span>
        </div>
      ) : null}
      <StepsStructureBar steps={steps} height={30} className="g-lf-recipe-bar" />
      <div className="g-af-recipe">
        {recipe.warmup ? <div className="g-af-recipe-row"><span>{t('Warm-up')}</span><b>{recipe.warmup}</b></div> : null}
        {recipe.strides.length ? <div className="g-af-recipe-row"><span>{t('Strides')}</span><b>{stridesLine(recipe.strides)}</b></div> : null}
        {recipe.mains.map((block, index) => (
          <Fragment key={index}>
            <div className="g-af-main-band">
              <span>{t('Main part')}</span>
              <b>
                {block.repeats ? `${block.repeats} × ` : ''}{block.extent}
                {block.anchor ? <> {t('pace {anchor}', { anchor: block.anchor })}</> : null}
                {block.rest ? <span className="g-af-rest"> · {t('rest {value}', { value: block.rest })}</span> : null}
              </b>
            </div>
            {block.after ? <div className="g-af-recipe-row"><span>{t('Rest between sets')}</span><b>{block.after}</b></div> : null}
          </Fragment>
        ))}
        {recipe.cooldown ? <div className="g-af-recipe-row"><span>{t('Cool-down')}</span><b>{recipe.cooldown}</b></div> : null}
      </div>
      <dl className="g-lf-kv">
        <div><dt>{t('Main part')}</dt><dd className="g-num">{t('{km} km', { km: state.cell.mainKm.toFixed(1) })}</dd></div>
        <div><dt>{t('Estimated')}</dt><dd className="g-num">{t('{km} km', { km: state.cell.km.toFixed(1) })}{minutes ? ` · ~${minutes}m` : ''}</dd></div>
        <div><dt>{t('Last scheduled')}</dt><dd className={cn('g-lf-use', use.used && 'is-used')}><i aria-hidden />{use.text}</dd></div>
      </dl>
      {club ? (
        <p className="g-lf-club">
          {t('Club main-part pace: {fast}–{slow} /km · {athletes}', {
            fast: formatPaceClock(club.fast),
            slow: formatPaceClock(club.slow),
            athletes: tn(club.count, '{count} athlete', '{count} athletes'),
          })}
        </p>
      ) : null}
      {state.cell.cap ? (
        <p className="g-lf-tip is-warn" role="note"><b>{t('Daniels')}</b> {state.cell.cap.replace(CAP_PREFIX, '')}</p>
      ) : family.form ? (
        <p className="g-lf-tip"><b>{t('Tip')}</b> {t(family.form.blurb)}</p>
      ) : null}
      <div className="g-lf-actions">
        {onDetails ? <button type="button" className="g-btn" onClick={onDetails}>{t('Details')}</button> : null}
        {onEdit ? (
          <button type="button" className="g-btn" onClick={onEdit} disabled={busy} data-testid="family-edit-cell">
            <Pencil size={15} /> {t('Edit')}
          </button>
        ) : null}
        {onCreate ? (
          <button type="button" className="g-btn" onClick={onCreate} disabled={busy} data-testid="family-create-cell">
            <Plus size={15} /> {t('Add to the library')}
          </button>
        ) : null}
        <button type="button" className="g-btn g-btn-accent" onClick={onAssign} disabled={busy} data-testid="family-assign">
          {assignLabel} <ChevronLeft size={16} />
        </button>
      </div>
    </div>
  );
}
