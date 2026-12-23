// "Plan vs execution": flat columns as wide as their time and as tall as their pace, the target range a dashed box inside
// each (option ג of sketch 1iQ1eyzp…, owner 2026-11-18; it replaced the 3D columns of 2026-11-07). One column per km
// of a long segment and one per rep of a short set. A tap brings the whole segment forward with every
// column's number on it; a second tap opens one km or rep. By default only the main segment shows; the chips bring in
// the warm-up, cool-down and strides, and switch the colour between result and segment type (kept per device).
// Charts run right to left. What is a column and what pops together: execution-columns.ts; the drawing: executionChart.ts (flat, width true to time).
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import type { WorkoutStreamPointDto, WorkoutStreamZoneBoundDto } from '../../../api/contracts';
import { blockDirection, type StepBlock } from '../../../utils/plannedVsActualSummary';
import type { PlanStepSpan } from '../../../utils/planOverlay';
import { paceClock, segmentStreamStats, type SegmentStreamStats } from '../../../utils/workoutReview';
import { formatDistanceValue, formatDuration } from '../../../utils/formatters';
import {
  buildChartAxis, buildChartGroups, chartSteps, defaultGroupIndex, groupSummary, groupVisible, readChartView, saveChartView, segmentLength, stridesLength,
  type ChartColumn, type ChartGroup, type ChartStep, type ChartView, type ColumnTone,
} from './execution-columns';
import { CHART_COLORS, ExecutionChart } from './executionChart';
import { stridesRows } from './segment-ladder';
import { cn } from '../../ui/utils';
import { t } from '../../../i18n/i18n.ts';

/** Text tone class of a result, the same colours as the fill. */
export function blockToneClass(block: StepBlock): string {
  if (block.status === 'not_run') return 'g-tone-bad';
  const direction = blockDirection(block);
  if (direction) return direction === 'fast' ? 'g-tone-fast' : 'g-tone-slow';
  if (block.status === 'in_range') return block.partial ? 'g-tone-partial' : 'g-tone-good';
  if (block.status === 'none') return 'text-g-muted';
  return 'g-tone-partial';
}

export function blockName(block: StepBlock): string {
  switch (block.kind) {
    case 'warmup': return t('Warm-up');
    case 'cooldown': return t('Cool-down');
    case 'recovery': return t('Recovery');
    default:
      if (block.repNumber == null || block.oneSided) return t('Main segment');
      return block.workLabel === 'segment' ? t('Segment {number}', { number: block.repNumber }) : t('Rep {number}', { number: block.repNumber });
  }
}

/** "Done in part · 1.9 of 5 km" (or by time for a timed step); "Skipped by the lap button · 1:25 of 8:00" when the lap button ended it. */
export function describePartial(block: StepBlock): string {
  if (block.endedByLap) {
    if (block.plannedDistanceKm != null && block.actualDistanceKm != null) {
      return t('Skipped by the lap button · {done} of {total} km', { done: formatDistanceValue(block.actualDistanceKm), total: formatDistanceValue(block.plannedDistanceKm) });
    }
    if (block.plannedTimeSeconds != null && block.actualTimeSeconds != null) {
      return t('Skipped by the lap button · {done} of {total}', { done: formatDuration(block.actualTimeSeconds), total: formatDuration(block.plannedTimeSeconds) });
    }
  }
  if (block.plannedDistanceKm != null && block.actualDistanceKm != null) {
    return t('Done in part · {done} of {total} km', { done: formatDistanceValue(block.actualDistanceKm), total: formatDistanceValue(block.plannedDistanceKm) });
  }
  if (block.plannedTimeSeconds != null && block.actualTimeSeconds != null) {
    return t('Done in part · {done} of {total}', { done: formatDuration(block.actualTimeSeconds), total: formatDuration(block.plannedTimeSeconds) });
  }
  return t('Done in part');
}

export function formatBlockTarget(block: Pick<StepBlock, 'targetUnit' | 'targetFast' | 'targetSlow' | 'oneSided'>): string | null {
  if (block.targetFast == null || block.targetSlow == null) return null;
  if (block.targetUnit === 'hr') return `${Math.round(block.targetFast)}–${Math.round(block.targetSlow)} ${t('bpm')}`;
  if (block.oneSided) return t('{pace} or slower', { pace: paceClock(block.targetFast) });
  return Math.round(block.targetFast) === Math.round(block.targetSlow) ? paceClock(block.targetFast) : `${paceClock(block.targetFast)}–${paceClock(block.targetSlow)}`;
}

/** "✓ in range" / "faster than the target by 3″" / "not run" for a block. */
/** Compact: the short form for a table row that shows the target beside it ("Faster by 3″"). */
export function describeBlockResult(block: StepBlock, compact = false): string {
  if (block.status === 'not_run') return t('Not done');
  if (block.partial) return describePartial(block);
  if (block.deviation == null) return '';
  const rounded = Math.round(block.deviation);
  if (rounded === 0) return t('✓ in range');
  if (block.targetUnit === 'hr') {
    if (compact) return rounded > 0 ? t('HR above by {count}', { count: rounded }) : t('HR below by {count}', { count: Math.abs(rounded) });
    return rounded > 0 ? t('HR above the target by {count}', { count: rounded }) : t('HR below the target by {count}', { count: Math.abs(rounded) });
  }
  if (compact) return rounded < 0 ? t('Faster by {seconds}s', { seconds: Math.abs(rounded) }) : t('Slower by {seconds}s', { seconds: rounded });
  return rounded < 0 ? t('Faster than the target by {seconds}s', { seconds: Math.abs(rounded) }) : t('Slower than the target by {seconds}s', { seconds: rounded });
}

type Props = {
  blocks: StepBlock[];
  spans?: PlanStepSpan[];
  points?: WorkoutStreamPointDto[];
  zones?: WorkoutStreamZoneBoundDto[] | null;
};

type Selection = { group: number; column: number | null } | null;

export function ExecutionProfile({ blocks, spans, points, zones }: Props) {
  const groups = useMemo(() => buildChartGroups(blocks, spans, points, zones), [blocks, spans, points, zones]);
  const axis = useMemo(() => buildChartAxis(groups), [groups]);
  const stats = useMemo(() => {
    const map = new Map<number, SegmentStreamStats>();
    for (const block of blocks) map.set(block.stepIndex, segmentStreamStats(points ?? [], spans?.find((span) => span.stepIndex === block.stepIndex), zones));
    return map;
  }, [blocks, spans, points, zones]);
  const [view, setView] = useState<ChartView>(readChartView);
  const [selection, setSelection] = useState<Selection>(() => {
    const group = defaultGroupIndex(groups, view);
    return group === null ? null : { group, column: null };
  });

  const stageRef = useRef<HTMLDivElement>(null);
  const chart = useRef<ExecutionChart | null>(null);
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const drawn = new ExecutionChart(stage, t('min/km'), (group, column) => setSelection(group === null ? null : { group, column }));
    chart.current = drawn;
    return () => { drawn.destroy(); chart.current = null; };
  }, []);
  useEffect(() => { chart.current?.setData(groups, axis); }, [groups, axis]);
  useEffect(() => { chart.current?.setView(view); saveChartView(view); }, [view]);
  // Declared after setData: new columns (the stream arrived) keep the segment and let go of a km that may be gone.
  useEffect(() => { setSelection((current) => (current ? { group: Math.min(current.group, groups.length - 1), column: null } : current)); }, [groups]);
  useEffect(() => { chart.current?.setSelection(selection); }, [selection, groups]);

  const toggle = (key: 'warm' | 'strides') => {
    const next = { ...view, [key]: !view[key] };
    setView(next);
    // A hidden segment lets go of the selection.
    if (selection && !groupVisible(groups[selection.group], next)) setSelection(null);
  };

  const steps = chartSteps(groups, view);
  const position = selection ? steps.findIndex((step) => step.group === selection.group && step.column === selection.column) : -1;
  const pickStep = (step: ChartStep | undefined) => { if (step) setSelection(step); };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowLeft') pickStep(steps[Math.min(steps.length - 1, position + 1)]);
    else if (event.key === 'ArrowRight') pickStep(steps[Math.max(0, position - 1)]);
    else if (event.key === 'Home') pickStep(steps[0]);
    else if (event.key === 'End') pickStep(steps[steps.length - 1]);
    else if (event.key === 'Escape') setSelection(null);
    else return;
    event.preventDefault();
  };

  const group = selection ? groups[selection.group] : undefined;
  const column = group && selection?.column != null ? group.columns[selection.column] : undefined;
  const model = group ? panelModel(group, column, stats) : null;
  const hasWarm = groups.some((entry) => entry.filter === 'warm');
  const hasStrides = groups.some((entry) => entry.filter === 'strides');
  const shownGroups = groups.filter((entry) => groupVisible(entry, view));

  return (
    <div className="flex min-w-0 flex-col gap-3" data-testid="execution-profile">
      {/* Controls and the picked segment are for the screen: a shared image leaves them out (owner 2026-12-15). */}
      <p className="m-0 flex items-center gap-2 t-small text-g-text-2" data-testid="execution-hint" data-capture-skip="true">
        <span aria-hidden="true" className="grid size-5 flex-none place-content-center rounded-full border-[1.5px] border-g-accent t-caption font-bold leading-none text-g-accent">i</span>
        {t('Tap a column to bring the whole segment forward')}
      </p>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2" data-testid="execution-options" data-capture-skip="true">
        {hasWarm || hasStrides ? (
          <div className="flex items-center gap-1.5" role="group" aria-label={t('What the chart shows')}>
            <span className="t-small text-g-muted">{t('Show')}</span>
            {hasWarm ? <OptionChip on={view.warm} testId="execution-filter-warm" onClick={() => toggle('warm')}>{t('Warm-up and cool-down')}</OptionChip> : null}
            {hasStrides ? <OptionChip on={view.strides} testId="execution-filter-strides" onClick={() => toggle('strides')}>{t('Strides')}</OptionChip> : null}
          </div>
        ) : null}
        <div className="flex items-center gap-1.5" role="group" aria-label={t('Column colour')}>
          <span className="t-small text-g-muted">{t('Colour')}</span>
          <OptionChip on={view.color === 'result'} testId="execution-color-result" onClick={() => setView({ ...view, color: 'result' })}>{t('Result')}</OptionChip>
          <OptionChip on={view.color === 'type'} testId="execution-color-type" onClick={() => setView({ ...view, color: 'type' })}>{t('Segment type')}</OptionChip>
        </div>
      </div>
      <div
        ref={stageRef}
        dir="rtl"
        role="slider"
        tabIndex={0}
        aria-label={t('Plan vs execution by segment')}
        aria-valuemin={1}
        aria-valuemax={Math.max(1, steps.length)}
        aria-valuenow={Math.max(1, position + 1)}
        aria-valuetext={model?.title ?? t('No segment chosen')}
        className="relative min-h-[240px] w-full min-w-0 select-none rounded-lg outline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-g-accent md:min-h-[320px]"
        style={{ touchAction: 'pan-y', WebkitUserSelect: 'none' }}
        data-testid="execution-stage"
        onKeyDown={onKeyDown}
      />
      <div className="contents" data-capture-skip="true">
      {model ? (
        <SegmentPanel
          model={model}
          onPrevious={position > 0 ? () => pickStep(steps[position - 1]) : undefined}
          onNext={position >= 0 && position < steps.length - 1 ? () => pickStep(steps[position + 1]) : undefined}
          onClose={() => setSelection(null)}
        />
      ) : (
        <p className="m-0 rounded-g-md border border-g-hair bg-[rgba(255,255,255,0.04)] px-3 py-3 t-small text-g-muted" data-testid="execution-panel-empty">{t('Pick a column to see the segment and the pace of each km.')}</p>
      )}
      </div>
      <ProfileKeys groups={shownGroups} view={view} hasRibbon={shownGroups.some((entry) => entry.columns.some((item) => item.zone != null))} />
    </div>
  );
}

function OptionChip({ on, testId, onClick, children }: { on: boolean; testId: string; onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      data-testid={testId}
      onClick={onClick}
      className={cn('h-9 cursor-pointer whitespace-nowrap rounded-full border px-3 t-small font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-g-accent', on ? 'border-[rgba(227,160,255,0.6)] bg-[rgba(227,160,255,0.16)] text-g-text' : 'border-g-hair bg-[rgba(255,255,255,0.04)] text-g-text-2')}
    >
      {children}
    </button>
  );
}

const KEY_SWATCH = 'inline-block h-2.5 w-3 shrink-0 rounded-[3px]';

function Key({ color, children }: { color: string; children: string }) {
  return <span className="inline-flex items-center gap-1"><i className={KEY_SWATCH} style={{ background: color }} />{children}</span>;
}

/** The plan, then only the colours of what the chart shows now, then the HR zones with their names. */
function ProfileKeys({ groups, view, hasRibbon }: { groups: ChartGroup[]; view: ChartView; hasRibbon: boolean }) {
  const has = (...kinds: ChartGroup['kind'][]) => groups.some((group) => kinds.includes(group.kind));
  const hasRest = groups.some((group) => group.columns.some((column) => column.rest));
  const byType = view.color === 'type';
  const { result, byResult, byType: type } = CHART_COLORS;
  return (
    <div className="flex flex-col gap-1.5 t-small text-g-muted" aria-hidden="true" data-testid="execution-profile-keys">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 whitespace-nowrap">
        <span className="inline-flex items-center gap-1"><i className={cn(KEY_SWATCH, 'border-[1.5px] border-dashed border-[rgba(203,196,216,0.6)]')} />{t('Plan')}</span>
        {byType ? <Key color={type.main}>{t('Main segment')}</Key> : (
          <>
            <Key color={result.good}>{t('In range')}</Key>
            <Key color={result.fast}>{t('Faster than the target')}</Key>
            <Key color={result.slow}>{t('Slower than the target')}</Key>
          </>
        )}
        {hasRest ? <Key color={byType ? type.rest : byResult.rest}>{t('Recovery')}</Key> : null}
        {has('warmup', 'cooldown') ? <Key color={byType ? type.warm : byResult.warm}>{t('Warm-up and cool-down')}</Key> : null}
        {has('strides') ? <Key color={byType ? type.strides : byResult.strides}>{t('Strides')}</Key> : null}
      </div>
      {hasRibbon ? (
        <div className="flex flex-wrap items-center gap-2">
          {t('Heart rate by zone')}
          <span className="inline-flex gap-[3px]" dir="ltr">
            {[1, 2, 3, 4, 5].map((zone) => <b key={zone} className="rounded-[5px] px-[5px] t-caption font-extrabold leading-4 text-[#1a1420]" style={{ background: `var(--g-z${zone})` }}>Z{zone}</b>)}
          </span>
        </div>
      ) : null}
    </div>
  );
}

type PanelPart = { label: string; value: string; unit?: string; sub?: string; zone?: number };
type PanelModel = { title: string; result: string; toneClass: string; parts: PanelPart[] };

const TONE_CLASS: Record<Exclude<ColumnTone, null>, string> = { good: 'g-tone-good', fast: 'g-tone-fast', slow: 'g-tone-slow', partial: 'g-tone-partial', bad: 'g-tone-bad' };

function targetPart(block: StepBlock): PanelPart | null {
  const target = formatBlockTarget(block);
  if (!target) return null;
  // A heart-rate target keeps its unit apart, small like "km", so the range fits its column.
  return block.targetUnit === 'hr'
    ? { label: t('Target'), value: `${Math.round(block.targetFast!)}–${Math.round(block.targetSlow!)}`, unit: t('bpm') }
    : { label: t('Target'), value: target };
}

function numberParts(numbers: { paceSeconds?: number | null; distanceKm: number | null; timeSeconds: number | null; avgHr: number | null; maxHr: number | null; cadence: number | null; zone: number | null }, target: PanelPart | null): PanelPart[] {
  const parts: PanelPart[] = [];
  const pace = paceClock(numbers.paceSeconds ?? null);
  if (pace !== '—') parts.push({ label: t('Pace'), value: pace });
  if (target) parts.push(target);
  if (numbers.distanceKm != null) parts.push({ label: t('Distance'), value: formatDistanceValue(numbers.distanceKm), unit: t('km') });
  if (numbers.timeSeconds != null) parts.push({ label: t('Duration'), value: formatDuration(numbers.timeSeconds) });
  if (numbers.avgHr != null) parts.push({ label: t('HR'), value: String(numbers.avgHr), sub: numbers.maxHr != null ? t('max {value}', { value: Math.round(numbers.maxHr) }) : undefined, zone: numbers.zone ?? undefined });
  if (numbers.cadence != null) parts.push({ label: t('Cadence'), value: String(numbers.cadence) });
  return parts;
}

function blockPanel(block: StepBlock, title: string, stats?: SegmentStreamStats): PanelModel {
  const target = targetPart(block);
  const notRun = block.status === 'not_run';
  return {
    title,
    result: describeBlockResult(block),
    toneClass: blockToneClass(block),
    parts: notRun ? (target ? [target] : []) : numberParts({
      paceSeconds: block.actualPaceSeconds,
      distanceKm: block.actualDistanceKm,
      timeSeconds: block.actualTimeSeconds,
      avgHr: stats?.avgHr ?? (block.avgHr != null ? Math.round(block.avgHr) : null),
      maxHr: stats?.maxHr ?? null,
      cadence: stats?.cadence ?? null,
      zone: stats?.zone ?? null,
    }, target),
  };
}

/** "Faster than the target by 3s" for a km or a whole set, against the block's range. */
function describeValue(tone: ColumnTone, deviation: number | null, unit: StepBlock['targetUnit']): string {
  if (tone === 'good') return t('✓ in range');
  if (deviation == null || Math.round(deviation) === 0) return '';
  const size = Math.abs(Math.round(deviation));
  if (unit === 'hr') return deviation > 0 ? t('HR above the target by {count}', { count: size }) : t('HR below the target by {count}', { count: size });
  return deviation < 0 ? t('Faster than the target by {seconds}s', { seconds: size }) : t('Slower than the target by {seconds}s', { seconds: size });
}

function panelModel(group: ChartGroup, column: ChartColumn | undefined, stats: Map<number, SegmentStreamStats>): PanelModel {
  // Strides are judged on completion only: done or not, their distance and time, no target and no deviation.
  if (group.kind === 'strides') {
    const row = stridesRows(group.blocks)[0];
    const length = stridesLength(group);
    const done = (row?.done ?? 0) > 0;
    const parts: PanelPart[] = [];
    if (row?.distanceKm != null) parts.push({ label: t('Distance'), value: formatDistanceValue(row.distanceKm), unit: t('km') });
    if (row?.timeSeconds != null) parts.push({ label: t('Duration'), value: formatDuration(row.timeSeconds) });
    return { title: length ? `${t('Strides')} · ${length}` : t('Strides'), result: done ? t('Done') : t('Not done'), toneClass: done ? 'g-tone-good' : 'g-tone-bad', parts };
  }
  if (column?.km != null) {
    const whole = segmentLength(column.block);
    // A km past the plan is not "km 15 of 14 km".
    const title = column.over ? `${column.label} · ${t('beyond the plan')}`
      : whole ? t('{part} of {total}', { part: column.label, total: whole }) : column.label;
    return {
      title,
      result: describeValue(column.tone, column.deviation, column.block.targetUnit),
      toneClass: column.tone ? TONE_CLASS[column.tone] : 'text-g-muted',
      parts: numberParts(column, targetPart(column.block)),
    };
  }
  if (group.kind === 'set') {
    const reps = group.columns.filter((entry) => !entry.rest);
    if (column) {
      const title = column.rest ? column.label : t('{part} of {total}', { part: column.label, total: reps.length });
      return blockPanel(column.block, title, stats.get(column.block.stepIndex));
    }
    const summary = groupSummary(group.columns);
    const first = reps[0].block;
    const sameTarget = reps.every(({ block }) => formatBlockTarget(block) === formatBlockTarget(first));
    const tones = reps.filter((entry) => !entry.ghost).map((entry) => entry.tone);
    const deviations = reps.flatMap((entry) => (entry.deviation != null ? [entry.deviation] : []));
    const mean = deviations.length > 0 ? deviations.reduce((sum, value) => sum + value, 0) / deviations.length : null;
    const tone: ColumnTone = !sameTarget || tones.length === 0 || tones.every((value) => value === null) ? null
      : mean == null || Math.round(mean) === 0 ? 'good' : mean < 0 ? 'fast' : 'slow';
    return {
      title: group.name,
      result: describeValue(tone, mean, first.targetUnit),
      toneClass: tone ? TONE_CLASS[tone] : 'text-g-muted',
      parts: numberParts(summary, sameTarget ? targetPart(first) : null),
    };
  }
  const block = group.blocks[0];
  const length = group.columns.length > 1 ? segmentLength(block) : '';
  return blockPanel(block, length ? `${blockName(block)} · ${length}` : blockName(block), stats.get(block.stepIndex));
}

const NAV_CLASS = 'inline-grid h-11 w-11 shrink-0 cursor-pointer place-items-center rounded-xl border border-g-hair bg-[rgba(255,255,255,0.04)] text-g-text disabled:cursor-default disabled:opacity-30 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-g-accent';

/** Details of the chosen segment or column, under the chart; the arrows walk column by column (next on the left, like the chart). */
function SegmentPanel({ model, onPrevious, onNext, onClose }: { model: PanelModel; onPrevious?: () => void; onNext?: () => void; onClose: () => void }) {
  return (
    <div className="flex flex-col gap-2.5 rounded-g-md border border-g-hair bg-[rgba(255,255,255,0.04)] px-3 py-3" aria-live="polite" data-testid="execution-segment-panel">
      <div className="flex items-center gap-2">
        <button type="button" className={NAV_CLASS} aria-label={t('Previous column')} disabled={!onPrevious} onClick={onPrevious}>
          <ChevronRight aria-hidden="true" className="h-5 w-5" strokeWidth={2.4} />
        </button>
        <button type="button" className={NAV_CLASS} aria-label={t('Next column')} disabled={!onNext} onClick={onNext}>
          <ChevronLeft aria-hidden="true" className="h-5 w-5" strokeWidth={2.4} />
        </button>
        <span className="flex min-w-0 flex-1 flex-col">
          <bdi className="text-base font-bold leading-tight text-g-text md:text-lg" data-testid="execution-panel-title">{model.title.replace(/(\d) (?=\S)/g, '$1 ')}</bdi>
          {model.result ? <span className={cn('min-w-0 t-small font-bold', model.toneClass)}><bdi>{model.result}</bdi></span> : null}
        </span>
        <button type="button" className={NAV_CLASS} aria-label={t('Clear the selection')} onClick={onClose}>
          <X aria-hidden="true" className="h-5 w-5" strokeWidth={2.4} />
        </button>
      </div>
      {model.parts.length > 0 ? (
        <dl className="m-0 grid grid-cols-3 gap-2.5 md:grid-cols-6">
          {model.parts.map((part) => (
            <div key={part.label} className="flex min-w-0 flex-col">
              <dt className="t-caption text-g-muted">
                {part.label}
                {part.zone != null ? <span className="ms-1.5 rounded-[5px] px-[5px] t-caption font-extrabold text-[#1a1420]" style={{ background: `var(--g-z${part.zone})` }}>Z{part.zone}</span> : null}
              </dt>
              <dd className="m-0 flex min-w-0 flex-wrap items-baseline g-num text-[18px] font-bold text-g-text">
                <bdi dir="ltr" className="whitespace-nowrap">{part.value}</bdi>
                {part.unit ? <small className="ms-[3px] t-small font-medium text-g-muted">{part.unit}</small> : null}
              </dd>
              {part.sub ? <span className="g-num t-small text-g-muted">{part.sub}</span> : null}
            </div>
          ))}
        </dl>
      ) : null}
    </div>
  );
}
