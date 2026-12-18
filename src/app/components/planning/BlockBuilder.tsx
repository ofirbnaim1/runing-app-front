import { useContext, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, ChevronDown, Copy, Lock, Minus, Plus, Trash2 } from 'lucide-react';
import { t } from '../../i18n/i18n.ts';
import { cn } from '../ui/utils';
import { OtherChip } from './OtherChip';
import { anchorTone } from './family-browser-model';
import { tokenText, type CatalogAxis, type ParamToken } from './workout-catalog.ts';
import {
  GARMIN_STEP_LIMIT,
  blockWarnings,
  blocksToSteps,
  garminStepCount,
  type BlockLength,
  type BlockRest,
  type BlockTarget,
  type LadderRung,
  type WorkoutBlock,
  STRIDE_REPS,
  warmupStrideReps,
  withStrideReps,
} from './workout-blocks.ts';
import {
  BLOCK_LABELS,
  OFFSET_AXIS,
  OPEN_TOKEN,
  PACE_AXIS,
  REST_AXIS,
  REST_DISTANCE_AXIS,
  REST_KINDS,
  TARGET_TOKENS,
  blockSummary,
  duplicateBlock,
  hrText,
  hrValue,
  insertBlock,
  lengthAxis,
  lengthToken,
  moveBlock,
  moveFold,
  newBlock,
  offsetChipToken,
  rungSummary,
  targetChipText,
  targetToken,
  tokenLength,
  tokenTarget,
  withOffset,
  withRestKind,
  withRestLength,
  type BlockKind,
} from './block-builder-model.ts';
import { BuilderMaxHrContext } from './builder-pace-preview';

// The block builder: a workout as a warm-up, work blocks, ladders, rests and a cool-down, every field a row of chips
// with "אחר" at its end. Desktop shows the block list beside the open block; a phone opens the block in place.

type BlockBuilderProps = {
  blocks: ReadonlyArray<WorkoutBlock>;
  onChange: (blocks: WorkoutBlock[]) => void;
  /** The code: derived from the blocks, or the one the coach typed. */
  code: string;
  /** False when the coach typed the code (no lock then). */
  locked?: boolean;
  /** A library workout with the same code, when there is one. */
  duplicateName?: string | null;
  /** Shown in the blocks column under "הוספת בלוק": the athletes' own paces for the workout as edited. */
  aside?: ReactNode;
};

export function ChipRow({ axis, value, label, onPick, tone, render }: {
  axis: CatalogAxis;
  value: ParamToken;
  label?: string;
  onPick: (token: ParamToken) => void;
  tone?: (token: ParamToken) => string | undefined;
  render?: (token: ParamToken) => ReactNode;
}) {
  const values = axis.values.includes(value) || !value ? axis.values : [...axis.values, value];
  return (
    <div className="g-lf-chip-row" role="radiogroup" aria-label={label || t(axis.label)}>
      <span className="g-lf-chip-label">{label ?? t(axis.label)}</span>
      {values.map((token) => (
        <button
          key={token}
          type="button"
          role="radio"
          aria-checked={token === value}
          className={cn('g-lf-chip', token === value && 'is-on')}
          data-anchor={tone?.(token)}
          onClick={() => onPick(token)}
        >
          {render ? render(token) : tokenText(token, axis)}
        </button>
      ))}
      <OtherChip axis={axis} onAdd={onPick} />
    </div>
  );
}

export function Segments<T extends string>({ label, value, options, onPick }: { label: string; value: T; options: ReadonlyArray<{ value: T; label: string }>; onPick: (value: T) => void }) {
  return (
    <div className="g-lf-chip-row" role="radiogroup" aria-label={label}>
      <span className="g-lf-chip-label">{label}</span>
      <span className="g-bb-seg">
        {options.map((option) => (
          <button key={option.value} type="button" role="radio" aria-checked={option.value === value} className={cn(option.value === value && 'is-on')} onClick={() => onPick(option.value)}>
            {option.label}
          </button>
        ))}
      </span>
    </div>
  );
}

function Stepper({ label, value, min, max, onChange, testId }: { label: string; value: number; min: number; max: number; onChange: (value: number) => void; testId?: string }) {
  return (
    <div className="g-lf-chip-row">
      <span className="g-lf-chip-label">{label}</span>
      <span className="g-bb-stepper" data-testid={testId}>
        <button type="button" aria-label={`${label} −`} disabled={value <= min} onClick={() => onChange(value - 1)}><Minus size={14} /></button>
        <span className="g-num" aria-live="polite">{value}</span>
        <button type="button" aria-label={`${label} +`} disabled={value >= max} onClick={() => onChange(value + 1)}><Plus size={14} /></button>
      </span>
    </div>
  );
}

function LengthField({ kind, length, onChange }: { kind: BlockKind; length: BlockLength; onChange: (length: BlockLength) => void }) {
  const unit = length.kind;
  const pickUnit = (next: BlockLength['kind']) => {
    if (next === unit) return;
    if (next === 'open') onChange({ kind: 'open' });
    else onChange(tokenLength(lengthAxis(kind, next).values[kind === 'warmup' || kind === 'cooldown' ? (next === 'time' ? 3 : 1) : 5] ?? lengthAxis(kind, next).values[0]));
  };
  const options = [
    { value: 'distance' as const, label: t('Distance') },
    { value: 'time' as const, label: t('Time') },
    { value: 'open' as const, label: t('Open · lap') },
  ];
  return (
    <>
      <Segments label={t('Length')} value={unit} options={options} onPick={pickUnit} />
      {unit === 'open' ? null : (
        <ChipRow axis={lengthAxis(kind, unit)} label="" value={lengthToken(length)} onPick={(token) => onChange(tokenLength(token))} />
      )}
    </>
  );
}

function HrField({ text, onChange }: { text: string; onChange: (text: string) => void }) {
  const current = hrValue(text);
  const [draft, setDraft] = useState(current.value);
  const [unit, setUnit] = useState(current.unit);
  const parsed = hrText(draft, unit);
  return (
    <div className="g-lf-chip-row">
      <span className="g-lf-chip-label">{t('Heart rate value')}</span>
      <span className="g-lf-other-form">
        {unit === 'easy' ? null : (
          <input
            className="g-lf-other-input g-num"
            dir="ltr"
            inputMode="text"
            value={draft}
            placeholder={unit === '%' ? '85' : '145-155'}
            aria-label={t('Heart rate value')}
            aria-invalid={!parsed}
            onChange={(event) => {
              setDraft(event.target.value);
              const next = hrText(event.target.value, unit);
              if (next) onChange(next);
            }}
          />
        )}
        <span className="g-lf-other-units" role="radiogroup" aria-label={t('Unit')}>
          {(['easy', 'bpm', '%'] as const).map((one) => (
            <button
              key={one}
              type="button"
              role="radio"
              aria-checked={unit === one}
              className={cn(unit === one && 'is-on')}
              onClick={() => {
                setUnit(one);
                const next = hrText(draft, one);
                if (next) onChange(next);
              }}
            >
              {one === 'easy' ? t('Easy') : one}
            </button>
          ))}
        </span>
      </span>
      {unit === 'easy' ? <span className="g-small g-muted">{t('Each athlete’s own easy range: 70% of max HR and the 5 bpm below')}</span> : null}
      {parsed ? null : <span className="g-small g-bb-bad">{t('40–230 bpm or 50–100%')}</span>}
    </div>
  );
}

function TargetField({ target, onChange }: { target: BlockTarget; onChange: (target: BlockTarget) => void }) {
  const axis: CatalogAxis = { ...PACE_AXIS, values: TARGET_TOKENS };
  const maxHr = useContext(BuilderMaxHrContext);
  return (
    <>
      <ChipRow
        axis={axis}
        label={t('Target')}
        value={targetToken(target)}
        onPick={(token) => onChange(tokenTarget(token, target, maxHr))}
        tone={(token) => (token.startsWith('a') && token !== 'afeel' ? anchorTone(token.slice(1)) : undefined)}
        render={targetChipText}
      />
      {target.kind === 'anchor' ? (
        <ChipRow axis={OFFSET_AXIS} value={offsetChipToken(target)} onPick={(token) => onChange(withOffset(target, token))} />
      ) : null}
      {target.kind === 'hr' ? <HrField key="hr" text={target.text} onChange={(text) => onChange({ kind: 'hr', text })} /> : null}
    </>
  );
}

function RestField({ label, rest, onChange, allowNone = true }: { label: string; rest: BlockRest; onChange: (rest: BlockRest) => void; allowNone?: boolean }) {
  const kinds = REST_KINDS.filter((one) => allowNone || one.kind !== 'none').map((one) => ({ value: one.kind, label: t(one.label) }));
  const unit = rest.kind === 'none' ? 'time' : rest.length.kind;
  const axis = unit === 'distance' ? REST_DISTANCE_AXIS : REST_AXIS;
  // A recovery is timed (90″), measured (200 m jog) or open: the athlete ends it with the lap button.
  // Switching starts at the axis' common value.
  const units = [
    { value: 'time' as const, label: t('Time') },
    { value: 'distance' as const, label: t('Distance') },
    { value: 'open' as const, label: t('Open · lap') },
  ];
  const pickUnit = (next: BlockLength['kind']) => {
    if (next === unit) return;
    onChange(withRestLength(rest, next === 'open' ? { kind: 'open' } : next === 'distance' ? { kind: 'distance', meters: 200 } : { kind: 'time', seconds: 90 }));
  };
  return (
    <>
      <Segments label={label} value={rest.kind} options={kinds} onPick={(kind) => onChange(withRestKind(rest, kind))} />
      {rest.kind === 'none' ? null : (
        <>
          <Segments label="" value={unit} options={units} onPick={pickUnit} />
          {unit === 'open' ? null : (
            <ChipRow axis={axis} label="" value={lengthToken(rest.length)} onPick={(token) => token !== OPEN_TOKEN && onChange(withRestLength(rest, tokenLength(token)))} />
          )}
        </>
      )}
      {rest.kind === 'pace' ? <TargetField target={rest.target} onChange={(target) => onChange({ ...rest, target })} /> : null}
    </>
  );
}

/** Sets of a block: the watch takes one repeat step whatever the count, so 20 adds no Garmin steps. */
const MAX_SETS = 20;

function SetsFields({ sets, setRest, onChange }: { sets: number; setRest: BlockRest; onChange: (sets: number, setRest: BlockRest) => void }) {
  return (
    <>
      <Stepper label={t('Sets')} value={sets} min={1} max={MAX_SETS} onChange={(value) => onChange(value, value > 1 && setRest.kind === 'none' ? { kind: 'jog', length: { kind: 'time', seconds: 180 } } : setRest)} testId="bb-sets" />
      {sets > 1 ? <RestField label={t('Rest between sets')} rest={setRest} onChange={(rest) => onChange(sets, rest)} /> : null}
    </>
  );
}

/** A rung's own move, copy and remove, like a block's: the copy lands right after it; a sequence keeps at least two rungs. */
function RungFields({ index, count, rung, canRemove, folded, onFold, onChange, onMove, onDuplicate, onRemove }: {
  index: number;
  count: number;
  rung: LadderRung;
  canRemove: boolean;
  /** Folded: only the head shows, with the rung in one line. */
  folded: boolean;
  onFold: () => void;
  onChange: (rung: LadderRung) => void;
  onMove: (delta: -1 | 1) => void;
  onDuplicate: () => void;
  onRemove: () => void;
}) {
  return (
    <div className={cn('g-bb-rung', folded && 'is-folded')} data-testid="bb-rung">
      <div className="g-bb-rung-head">
        <button type="button" className="g-bb-rung-toggle" aria-expanded={!folded} aria-label={folded ? t('Expand') : t('Collapse')} onClick={onFold} data-testid="bb-rung-fold">
          <ChevronDown className="g-bb-rung-chev" size={14} aria-hidden="true" />
          <span className="g-bb-rung-name">{t('Rung')} {index + 1}</span>
          {folded ? <span className="g-bb-rung-sum g-num" data-testid="bb-rung-sum">{rungSummary(rung)}</span> : null}
        </button>
        <span className="g-bb-editor-actions">
          <button type="button" className="g-lf-icon-btn" aria-label={t('Move up')} title={t('Move up')} disabled={index === 0} onClick={() => onMove(-1)} data-testid="bb-rung-up"><ArrowUp size={14} /></button>
          <button type="button" className="g-lf-icon-btn" aria-label={t('Move down')} title={t('Move down')} disabled={index === count - 1} onClick={() => onMove(1)} data-testid="bb-rung-down"><ArrowDown size={14} /></button>
          <button type="button" className="g-lf-icon-btn" aria-label={t('Duplicate')} title={t('Duplicate')} onClick={onDuplicate} data-testid="bb-duplicate-rung"><Copy size={14} /></button>
          <button type="button" className="g-lf-icon-btn" aria-label={t('Remove rung')} title={t('Remove rung')} disabled={!canRemove} onClick={onRemove} data-testid="bb-remove-rung"><Trash2 size={14} /></button>
        </span>
      </div>
      {folded ? null : (
        <>
          <LengthField kind="ladder" length={rung.length} onChange={(length) => onChange({ ...rung, length })} />
          <TargetField target={rung.target} onChange={(target) => onChange({ ...rung, target })} />
          <RestField label={t('Recovery')} rest={rung.rest} onChange={(rest) => onChange({ ...rung, rest })} />
        </>
      )}
    </div>
  );
}

/** One tap picks the warm-up's Strides: 4, 3, 2 or none. */
export function stridesOptions(): Array<{ value: string; label: string }> {
  return [...STRIDE_REPS.map((reps) => ({ value: String(reps), label: t('{count}×100 m', { count: reps }) })), { value: '0', label: t('Without Strides') }];
}

/** The fields of one block. The phone builder keeps the warm-up's Strides on a row of their own (`stridesRow`). */
export function BlockFields({ block, onChange, stridesRow = false }: { block: WorkoutBlock; onChange: (block: WorkoutBlock) => void; stridesRow?: boolean }) {
  // Rungs have no id; a move bumps this so every rung's fields (the heart-rate draft) start fresh from the moved values.
  const [moves, setMoves] = useState(0);
  // Which rungs of a sequence are folded, by place; it follows a move, a copy and a removal.
  const [foldedRungs, setFoldedRungs] = useState<boolean[]>([]);
  switch (block.kind) {
    case 'warmup':
      return (
        <>
          <LengthField kind="warmup" length={block.length} onChange={(length) => onChange({ ...block, length })} />
          <TargetField target={block.target} onChange={(target) => onChange({ ...block, target })} />
          {stridesRow ? null : (
            <Segments
              label={t('Strides at the end')}
              value={String(warmupStrideReps(block))}
              options={stridesOptions()}
              onPick={(reps) => onChange(withStrideReps(block, Number(reps)))}
            />
          )}
        </>
      );
    case 'cooldown':
      return (
        <>
          <LengthField kind="cooldown" length={block.length} onChange={(length) => onChange({ ...block, length })} />
          <TargetField target={block.target} onChange={(target) => onChange({ ...block, target })} />
        </>
      );
    case 'rest':
      return <RestField label={t('Recovery')} rest={block.rest} allowNone={false} onChange={(rest) => rest.kind !== 'none' && onChange({ ...block, rest })} />;
    case 'work':
      return (
        <>
          <Stepper label={t('Rep count')} value={block.reps} min={1} max={40} onChange={(reps) => onChange({ ...block, reps })} testId="bb-reps" />
          <LengthField kind="work" length={block.length} onChange={(length) => onChange({ ...block, length })} />
          <TargetField target={block.target} onChange={(target) => onChange({ ...block, target })} />
          <RestField label={t('Recovery')} rest={block.rest} onChange={(rest) => onChange({ ...block, rest })} />
          <SetsFields sets={block.sets} setRest={block.setRest} onChange={(sets, setRest) => onChange({ ...block, sets, setRest })} />
        </>
      );
    case 'ladder':
      return (
        <>
          {block.rungs.map((rung, index) => (
            <RungFields
              key={`${moves}:${index}`}
              index={index}
              count={block.rungs.length}
              rung={rung}
              canRemove={block.rungs.length > 2}
              folded={Boolean(foldedRungs[index])}
              onFold={() => setFoldedRungs((marks) => block.rungs.map((_, at) => (at === index ? !marks[at] : Boolean(marks[at]))))}
              onChange={(next) => onChange({ ...block, rungs: block.rungs.map((one, at) => (at === index ? next : one)) })}
              onMove={(delta) => {
                const to = index + delta;
                if (to < 0 || to >= block.rungs.length) return;
                const rungs = [...block.rungs];
                [rungs[index], rungs[to]] = [rungs[to], rungs[index]];
                setMoves((n) => n + 1);
                setFoldedRungs((marks) => moveFold(marks, index, to));
                onChange({ ...block, rungs });
              }}
              onDuplicate={() => {
                // The copy opens, ready to edit; the rungs after it keep their state.
                setFoldedRungs((marks) => [...block.rungs.slice(0, index + 1).map((_, at) => Boolean(marks[at])), false, ...block.rungs.slice(index + 1).map((_, at) => Boolean(marks[index + 1 + at]))]);
                onChange({ ...block, rungs: [...block.rungs.slice(0, index + 1), { ...rung }, ...block.rungs.slice(index + 1)] });
              }}
              onRemove={() => {
                if (block.rungs.length <= 2) return;
                setFoldedRungs((marks) => block.rungs.map((_, at) => Boolean(marks[at])).filter((_, at) => at !== index));
                onChange({ ...block, rungs: block.rungs.filter((_, at) => at !== index) });
              }}
            />
          ))}
          <button type="button" className="g-lf-chip g-lf-other self-start" onClick={() => onChange({ ...block, rungs: [...block.rungs, block.rungs[block.rungs.length - 1]] })}>
            <Plus size={14} /> {t('Add rung')}
          </button>
          <SetsFields sets={block.sets} setRest={block.setRest} onChange={(sets, setRest) => onChange({ ...block, sets, setRest })} />
        </>
      );
  }
}

export function blockTone(block: WorkoutBlock): string | undefined {
  const target = block.kind === 'work' ? block.target : block.kind === 'ladder' ? block.rungs[0]?.target : null;
  if (block.kind === 'warmup' || block.kind === 'cooldown') return 'e';
  return target?.kind === 'anchor' ? anchorTone(target.anchor) : 'x';
}

function BlockEditor({ block, index, count, canMove, onChange, onMove, onDuplicate, onRemove, onFold }: {
  block: WorkoutBlock;
  index: number;
  count: number;
  canMove: (by: -1 | 1) => boolean;
  onChange: (block: WorkoutBlock) => void;
  onMove: (by: -1 | 1) => void;
  onDuplicate?: () => void;
  onRemove: () => void;
  onFold: () => void;
}) {
  return (
    <div className="g-bb-editor" data-anchor={blockTone(block)} data-testid="bb-editor">
      <div className="g-bb-editor-head">
        <h4>{t(BLOCK_LABELS[block.kind])}</h4>
        <span className="g-bb-editor-actions">
          <button type="button" className="g-lf-icon-btn" aria-label={t('Move up')} disabled={!canMove(-1)} onClick={() => onMove(-1)}><ArrowUp size={14} /></button>
          <button type="button" className="g-lf-icon-btn" aria-label={t('Move down')} disabled={!canMove(1)} onClick={() => onMove(1)}><ArrowDown size={14} /></button>
          {onDuplicate ? (
            <button type="button" className="g-lf-icon-btn" aria-label={t('Duplicate')} title={t('Duplicate')} onClick={onDuplicate} data-testid="bb-duplicate-block"><Copy size={14} /></button>
          ) : null}
          <button type="button" className="g-lf-icon-btn" aria-label={t('Remove block')} disabled={count <= 1} onClick={onRemove}><Trash2 size={14} /></button>
          <button type="button" className="g-lf-icon-btn g-bb-fold" aria-label={t('Collapse')} onClick={onFold} data-testid="bb-fold"><ChevronDown size={14} /></button>
        </span>
      </div>
      <div className="g-bb-fields" key={index}>
        <BlockFields block={block} onChange={onChange} />
      </div>
    </div>
  );
}

const ADDABLE: ReadonlyArray<BlockKind> = ['work', 'ladder', 'rest', 'warmup', 'cooldown'];

export function BlockBuilder({ blocks, onChange, code, locked = true, duplicateName, aside }: BlockBuilderProps) {
  const [selected, setSelected] = useState(() => Math.max(0, blocks.findIndex((block) => block.kind === 'work' || block.kind === 'ladder')));
  // -1: every block folded.
  const open = selected < 0 ? -1 : Math.min(selected, blocks.length - 1);
  const steps = blocksToSteps(blocks);
  const garmin = garminStepCount(steps);
  const warnings = blockWarnings(blocks);
  const has = (kind: BlockKind) => blocks.some((block) => block.kind === kind);

  const update = (index: number, block: WorkoutBlock) => onChange(blocks.map((one, at) => (at === index ? block : one)));
  const add = (kind: BlockKind) => {
    const next = insertBlock(blocks, newBlock(kind));
    onChange(next.blocks);
    setSelected(next.index);
  };
  const move = (index: number, by: -1 | 1) => {
    const next = moveBlock(blocks, index, by);
    if (next[index] !== blocks[index]) setSelected(index + by);
    onChange(next);
  };
  const duplicate = (index: number) => {
    const next = duplicateBlock(blocks, index);
    onChange(next.blocks);
    setSelected(next.index);
  };
  const remove = (index: number) => {
    onChange(blocks.filter((_, at) => at !== index));
    setSelected(Math.max(0, index - 1));
  };
  const editor = (index: number) => (
    <BlockEditor
      block={blocks[index]}
      index={index}
      count={blocks.length}
      canMove={(by) => moveBlock(blocks, index, by)[index] !== blocks[index]}
      onChange={(block) => update(index, block)}
      onMove={(by) => move(index, by)}
      onDuplicate={blocks[index].kind === 'warmup' || blocks[index].kind === 'cooldown' ? undefined : () => duplicate(index)}
      onRemove={() => remove(index)}
      onFold={() => setSelected(-1)}
    />
  );

  return (
    <section className="g-lf g-bb" aria-label={t('Blocks')} data-testid="block-builder">
      <div className="g-bb-status">
        <span className="g-bb-code" dir="ltr" data-testid="bb-code" title={locked ? t('Code from the structure') : undefined}>
          {locked ? <Lock size={13} aria-hidden="true" /> : null}
          {code}
        </span>
      </div>
      {garmin > GARMIN_STEP_LIMIT ? <p className="g-bb-note is-bad" role="alert">{t("Over Garmin's 50 steps: the watch will not take it. Fewer reps or sets.")}</p> : null}
      {warnings.length ? (
        <div className="g-bb-note is-warn" data-testid="bb-warnings">
          <b>{t('Beyond Daniels')}</b>
          <ul>{warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul>
        </div>
      ) : null}
      {duplicateName ? <p className="g-bb-note" data-testid="bb-duplicate">{t('The same workout is already in the library: {name}', { name: duplicateName })}</p> : null}

      <div className={cn('g-bb-grid', open < 0 && 'is-folded')}>
        <div className="g-bb-col">
          <ol className="g-bb-list">
            {blocks.map((block, index) => (
              <li key={index} className={cn('g-bb-row', index === open && 'is-open')} data-anchor={blockTone(block)}>
                <button type="button" className="g-bb-row-btn" aria-expanded={index === open} onClick={() => setSelected(index === open ? -1 : index)}>
                  <span className="g-bb-row-name">{t(BLOCK_LABELS[block.kind])}</span>
                  <span className="g-bb-row-sum g-num">{blockSummary(block)}</span>
                  <ChevronDown className="g-bb-row-chev" size={16} aria-hidden="true" />
                </button>
                {index === open ? <div className="g-bb-inline">{editor(index)}</div> : null}
              </li>
            ))}
          </ol>
          <div className="g-lf-chip-row g-bb-add">
            <span className="g-lf-chip-label">{t('Add a block')}</span>
            {ADDABLE.filter((kind) => !((kind === 'warmup' || kind === 'cooldown') && has(kind))).map((kind) => (
              <button key={kind} type="button" className="g-lf-chip g-lf-other" onClick={() => add(kind)} data-testid={`bb-add-${kind}`}>
                <Plus size={14} /> {t(BLOCK_LABELS[kind])}
              </button>
            ))}
          </div>
          {aside}
        </div>
        {open >= 0 && blocks[open] ? <div className="g-bb-side">{editor(open)}</div> : null}
      </div>
    </section>
  );
}
