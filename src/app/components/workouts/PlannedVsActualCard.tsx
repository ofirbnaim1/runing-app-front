import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode, type Ref } from 'react';
import { ChevronDown } from 'lucide-react';
import type { WorkoutComplianceStepDto, WorkoutDetailsDto, WorkoutStepGroupDto } from '../../api/contracts';
import { GlassCard, Ring } from '../glass';
import { AccuracyInfoPopover } from './AccuracyInfoPopover';
import { formatChartPace } from './PaceByStepChart';
import { ltr, t, tn } from '../../i18n/i18n.ts';
import { formatDistanceValue, formatDuration } from '../../utils/formatters.ts';
import { AVG_PACE_LABEL, formatAvgPace } from '../../utils/paceMetrics.ts';
import type { ComplianceSummaryView } from '../../utils/workoutCompliance.ts';
import {
  blockDirection,
  buildPaceScale,
  buildStepBlocks,
  deviationDirection,
  deviationShare,
  formatSignedSeconds,
  maxAbsDeviation,
  paceHeightPercent,
  summarizeRepPace,
  summarizeReps,
  visibleRepLabels,
  type PaceScale,
  type StepBlock,
  type StepBlockStatus,
} from '../../utils/plannedVsActualSummary.ts';

const STATUS_COLOR: Record<StepBlockStatus, string> = {
  in_range: 'var(--g-actual)',
  slight: 'var(--g-partial)',
  big: 'var(--g-partial)',
  not_run: 'var(--g-missed)',
  none: 'var(--g-text-2)',
};

// Off-target colour says the direction (faster or HR above: peach; slower or HR below: blue); red is only "not run".
function statusColor(block: StepBlock) {
  const direction = blockDirection(block);
  return direction === 'fast' ? 'var(--g-fast)' : direction === 'slow' ? 'var(--g-slow)' : STATUS_COLOR[block.status];
}

// Height of a block as a share of the strip: work reps are tallest, warm-up/cool-down medium, recoveries thin.
const KIND_HEIGHT: Record<StepBlock['kind'], number> = { work: 100, warmup: 58, cooldown: 58, recovery: 30 };

const LABEL_WIDTH_PX = 34;

function statusWord(block: StepBlock) {
  const direction = blockDirection(block);
  if (direction) {
    if (block.targetUnit === 'hr') return direction === 'fast' ? t('Above the target heart-rate range') : t('Below the target heart-rate range');
    return direction === 'fast' ? t('Faster than the target') : t('Slower than the target');
  }
  switch (block.status) {
    case 'in_range': return t('In range');
    case 'slight':
    case 'big': return t('Off target');
    case 'not_run': return t('Not run');
    default: return t('No target');
  }
}

function blockName(block: StepBlock) {
  switch (block.kind) {
    case 'work': return t('Rep {number}', { number: block.repNumber ?? 0 });
    case 'warmup': return t('Warm-up');
    case 'cooldown': return t('Cool-down');
    default: return t('Recovery');
  }
}

function targetText(block: StepBlock) {
  if (block.targetFast == null || block.targetSlow == null) return null;
  const format = block.targetUnit === 'hr' ? (value: number) => String(Math.round(value)) : formatChartPace;
  const fast = format(block.targetFast);
  const slow = format(block.targetSlow);
  const range = fast === slow ? fast : `${fast}–${slow}`;
  const withUnit = block.targetUnit === 'hr' ? `${range} ${t('bpm')}` : range;
  return block.oneSided ? `${t('Easy')} · ${withUnit}` : withUnit;
}

function actualText(block: StepBlock) {
  if (block.status === 'not_run') return null;
  if (block.targetUnit === 'hr') return block.avgHr != null ? `${Math.round(block.avgHr)} ${t('bpm')}` : null;
  return block.actualPaceSeconds != null ? formatChartPace(block.actualPaceSeconds) : null;
}

function deviationText(block: StepBlock) {
  const signed = formatSignedSeconds(block.deviation);
  if (!signed) return null;
  return `${signed} ${block.targetUnit === 'hr' ? t('bpm') : t('sec')}`;
}

function deviationWord(block: StepBlock) {
  const direction = deviationDirection(block.deviation);
  if (direction === 'fast') return block.targetUnit === 'hr' ? t('Below the target heart-rate range') : t('Faster than the target range');
  if (direction === 'slow') return block.targetUnit === 'hr' ? t('Above the target heart-rate range') : t('Slower than the target range');
  return direction === 'in' ? t('Within the target range') : '';
}

function blockSpoken(block: StepBlock) {
  return [
    blockName(block),
    block.splitLabel !== '—' ? block.splitLabel : null,
    statusWord(block),
    targetText(block) ? `${t('Target')} ${targetText(block)}` : null,
    actualText(block) ? `${t('Actual')} ${actualText(block)}` : null,
    deviationText(block),
  ].filter(Boolean).join(', ');
}

function useMeasuredWidth() {
  const ref = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(320);
  useEffect(() => {
    const box = ref.current;
    if (!box || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const next = Math.round(box.getBoundingClientRect().width);
      if (next > 0) setWidth(next);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

function Tile({ label, value, unit, sub, testId }: { label: string; value: ReactNode; unit?: string; sub?: ReactNode; testId: string }) {
  return (
    <GlassCard variant="tile" padding="none" className="flex min-w-0 flex-col gap-1 px-2.5 py-2.5 sm:px-4 sm:py-3" data-testid={testId}>
      <p className="g-label m-0 leading-tight">{label}</p>
      <p className="m-0 flex flex-wrap items-baseline gap-x-1 leading-none"><span className="g-num text-[22px] font-medium sm:text-[28px]">{value}</span>{unit ? <span className="g-unit m-0">{unit}</span> : null}</p>
      {sub ? <p className="g-small g-muted m-0 leading-tight">{sub}</p> : null}
    </GlassCard>
  );
}

type BlockButtonProps = Record<string, unknown> & { onClick: () => void };
const BLOCK_BUTTON = 'relative h-full min-w-0 cursor-pointer rounded-md border-0 bg-transparent p-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--g-accent)]';

/** Percent from the bottom of the plot for a grid pace (the axis ends are 0 and 100). */
function tickPercent(scale: PaceScale, pace: number) {
  return ((scale.slow - pace) / (scale.slow - scale.fast)) * 100;
}

// Pace axis at the start edge (right in Hebrew), faster paces higher, a hairline per tick across the plot.
function PaceAxis({ scale }: { scale: PaceScale }) {
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 top-5" aria-hidden="true" data-testid="step-strip-axis">
      <span className="absolute start-0 -top-5 t-caption text-g-muted">{t('min/km')}</span>
      {scale.ticks.map((pace) => (
        <div key={pace} className="absolute start-0 end-0 flex items-center gap-2" style={{ bottom: `${tickPercent(scale, pace)}%`, transform: 'translateY(50%)' }}>
          <span dir="ltr" className="g-num w-9 shrink-0 text-left t-caption text-g-muted">{formatChartPace(pace)}</span>
          <span className="h-px flex-1 bg-[var(--g-hair)]" />
        </div>
      ))}
    </div>
  );
}

// A step on the pace axis: the fill rises to the pace run, the target range is a dashed band at its own height.
function ScaledBlock({ block, scale, active, showPace, buttonProps }: { block: StepBlock; scale: PaceScale; active: boolean; showPace: boolean; buttonProps: BlockButtonProps }) {
  const color = statusColor(block);
  const ran = block.status !== 'not_run';
  const pace = ran && block.actualPaceSeconds != null && block.actualPaceSeconds > 0 ? block.actualPaceSeconds : null;
  const fill = pace != null ? paceHeightPercent(scale, pace) : null;
  const banded = block.targetUnit === 'pace' && block.targetFast != null && block.targetSlow != null;
  let bandTop = banded ? paceHeightPercent(scale, Math.min(block.targetFast as number, block.targetSlow as number)) : null;
  let bandBottom = banded ? paceHeightPercent(scale, Math.max(block.targetFast as number, block.targetSlow as number)) : null;
  if (bandTop != null && bandBottom != null && bandTop - bandBottom < 4) {
    bandTop += 2;
    bandBottom = Math.max(0, bandBottom - 2);
  }
  return (
    <button
      type="button"
      className={BLOCK_BUTTON}
      style={{ flex: `${block.widthPercent} 1 0`, background: active ? 'color-mix(in srgb, var(--g-planned) 12%, transparent)' : undefined }}
      {...buttonProps}
    >
      {bandTop != null && bandBottom != null ? (
        <span
          aria-hidden="true"
          className="absolute start-0 end-0 rounded-[5px] border-[1.5px] border-dashed"
          style={{ top: `${100 - bandTop}%`, bottom: `${bandBottom}%`, borderColor: ran ? 'var(--g-planned)' : 'var(--g-missed)', background: 'color-mix(in srgb, var(--g-planned) 10%, transparent)' }}
        />
      ) : null}
      {fill != null ? (
        <span
          aria-hidden="true"
          className="absolute bottom-0 start-[12%] end-[12%] rounded-t-[5px] border border-b-0"
          style={{ height: `${fill}%`, background: `color-mix(in srgb, ${color} ${block.kind === 'recovery' ? 32 : 62}%, transparent)`, borderColor: color }}
          data-testid={`step-strip-fill-${block.stepIndex}`}
        />
      ) : (
        <span aria-hidden="true" className="absolute bottom-0 start-[30%] end-[30%] h-2 rounded-sm" style={{ background: ran ? 'var(--g-text-2)' : 'var(--g-missed)' }} />
      )}
      {showPace && pace != null ? (
        <span
          dir="ltr"
          aria-hidden="true"
          className="g-num pointer-events-none absolute left-1/2 whitespace-nowrap text-xs font-semibold leading-none text-g-text"
          style={{ bottom: `calc(${Math.max(fill ?? 0, bandTop ?? 0)}% + 4px)`, transform: 'translateX(-50%)' }}
          data-testid={`step-strip-pace-${block.stepIndex}`}
        >
          {formatChartPace(pace)}
        </span>
      ) : null}
    </button>
  );
}

// Without any pace to draw (a heart-rate workout without GPS): fixed heights by kind, the target as the outline.
function KindBlock({ block, active, buttonProps }: { block: StepBlock; active: boolean; buttonProps: BlockButtonProps }) {
  const color = statusColor(block);
  const filled = block.status !== 'not_run';
  return (
    <button
      type="button"
      className="relative min-w-0 cursor-pointer rounded-md border-[1.5px] border-dashed bg-transparent p-0 transition-[box-shadow] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--g-accent)]"
      style={{
        flex: `${block.widthPercent} 1 0`,
        height: `${KIND_HEIGHT[block.kind]}%`,
        borderColor: filled ? 'var(--g-planned)' : 'var(--g-missed)',
        boxShadow: active ? '0 0 0 2px var(--g-text-2)' : undefined,
      }}
      {...buttonProps}
    >
      {filled ? (
        <span
          aria-hidden="true"
          className="absolute inset-[3px] rounded-[5px] border"
          style={{ background: `color-mix(in srgb, ${color} ${block.kind === 'recovery' ? 38 : 62}%, transparent)`, borderColor: color }}
        />
      ) : null}
    </button>
  );
}

function StepStrip({ blocks }: { blocks: StepBlock[] }) {
  const [boxRef, width] = useMeasuredWidth();
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const active = blocks.find((block) => block.key === selectedKey) ?? null;
  const work = blocks.filter((block) => block.kind === 'work');
  const scale = useMemo(() => buildPaceScale(blocks), [blocks]);
  // boxRef measures the plot itself (after the axis gutter).
  const narrowest = work.length > 0 ? Math.min(...work.map((block) => (block.widthPercent / 100) * width)) : width;
  const shown = visibleRepLabels(work.length, narrowest, LABEL_WIDTH_PX);
  const gapPx = 2;

  return (
    <div className="flex min-w-0 flex-col gap-2" data-testid="step-strip">
      <div className="min-w-0" role="group" aria-label={t('Workout structure: dashed outline is the target, solid fill is what you ran. Each block opens its details.')}>
        <div className={`relative h-36 sm:h-40 ${scale ? 'pt-5' : ''}`}>
          {scale ? <PaceAxis scale={scale} /> : null}
          <div ref={boxRef} className={`relative flex h-full items-end ${scale ? 'ms-11' : ''}`} style={{ gap: gapPx }}>
            {blocks.map((block) => {
              const isActive = block.key === selectedKey;
              const repIndex = block.repNumber != null ? block.repNumber - 1 : -1;
              const common = {
                'aria-pressed': isActive,
                'aria-label': blockSpoken(block),
                onClick: () => setSelectedKey(block.key),
                onMouseEnter: () => setSelectedKey(block.key),
                onFocus: () => setSelectedKey(block.key),
                'data-testid': `step-strip-block-${block.stepIndex}`,
                'data-status': block.status,
              };
              return scale
                ? <ScaledBlock key={block.key} block={block} scale={scale} active={isActive} showPace={repIndex >= 0 && shown[repIndex]} buttonProps={common} />
                : <KindBlock key={block.key} block={block} active={isActive} buttonProps={common} />;
            })}
          </div>
        </div>
        <div className={`mt-1.5 flex ${scale ? 'ms-11' : ''}`} style={{ gap: gapPx }} aria-hidden="true">
          {blocks.map((block) => {
            const repIndex = block.repNumber != null ? block.repNumber - 1 : -1;
            const showLabel = repIndex >= 0 && shown[repIndex];
            return (
              <div key={block.key} className="flex min-w-0 flex-col items-center text-center" style={{ flex: `${block.widthPercent} 1 0` }}>
                {showLabel ? (
                  <>
                    <span className="g-num text-xs leading-tight text-g-muted">{block.repNumber}</span>
                    {scale ? null : <span className="g-num text-xs font-semibold leading-tight text-g-text">{block.actualPaceSeconds != null ? formatChartPace(block.actualPaceSeconds) : '—'}</span>}
                  </>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>

      <div className="g-small min-h-[3.25rem] rounded-xl border border-[var(--g-hair)] px-3 py-2" aria-live="polite" data-testid="step-strip-detail">
        {active ? (
          <div className="flex flex-col gap-1">
            <p className="m-0 flex flex-wrap items-center gap-x-2 font-semibold text-g-text">
              <span aria-hidden="true" className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: statusColor(active) }} />
              {blockName(active)}
              {active.splitLabel !== '—' ? <span className="font-normal text-g-text-2">{active.splitLabel}</span> : null}
              <span className="font-normal text-g-muted">· {statusWord(active)}</span>
            </p>
            <dl className="m-0 flex flex-wrap gap-x-4 gap-y-0.5">
              <div className="flex gap-1.5"><dt className="g-muted">{t('Target')}</dt><dd className="g-num m-0 text-g-text-2">{targetText(active) ? ltr(targetText(active) as string) : '—'}</dd></div>
              <div className="flex gap-1.5"><dt className="g-muted">{t('Actual')}</dt><dd className="g-num m-0 font-semibold text-g-text">{actualText(active) ? ltr(actualText(active) as string) : '—'}</dd></div>
              {deviationText(active) ? <div className="flex gap-1.5"><dt className="g-muted">{t('Deviation')}</dt><dd className="g-num m-0 text-g-text">{ltr(deviationText(active) as string)} <span className="font-normal text-g-muted">{deviationWord(active)}</span></dd></div> : null}
              {active.avgHr != null && active.targetUnit !== 'hr' ? <div className="flex gap-1.5"><dt className="g-muted">{t('HR')}</dt><dd className="g-num m-0 text-g-text-2">{ltr(`${Math.round(active.avgHr)} ${t('bpm')}`)}</dd></div> : null}
            </dl>
          </div>
        ) : (
          <span className="g-muted">{t('Hover or tap a block for target, actual and deviation.')}</span>
        )}
      </div>

      <div className="g-small g-muted flex flex-wrap gap-x-4 gap-y-1" data-testid="step-strip-legend">
        <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="inline-block h-3 w-4 rounded-sm border border-dashed" style={{ borderColor: 'var(--g-planned)' }} />{t('Target')}</span>
        <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="inline-block h-3 w-4 rounded-sm border" style={{ background: 'color-mix(in srgb, var(--g-actual) 62%, transparent)', borderColor: 'var(--g-actual)' }} />{t('In range')}</span>
        <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="inline-block h-3 w-4 rounded-sm border" style={{ background: 'color-mix(in srgb, var(--g-fast) 62%, transparent)', borderColor: 'var(--g-fast)' }} />{t('Faster than the target')}</span>
        <span className="inline-flex items-center gap-1.5"><span aria-hidden="true" className="inline-block h-3 w-4 rounded-sm border" style={{ background: 'color-mix(in srgb, var(--g-slow) 62%, transparent)', borderColor: 'var(--g-slow)' }} />{t('Slower than the target')}</span>
      </div>
    </div>
  );
}

// Deviation graphic: a dot when in range; otherwise a bar from the centre, slow to the left and fast to the right.
function DeviationCell({ block, maxAbs }: { block: StepBlock; maxAbs: number }) {
  if (block.status === 'not_run') return <span className="g-muted">{t('Not run')}</span>;
  const direction = deviationDirection(block.deviation);
  if (direction === null) return <span className="g-muted" aria-label={statusWord(block)}>—</span>;
  const color = statusColor(block);
  const share = deviationShare(block.deviation, maxAbs);
  const signed = formatSignedSeconds(block.deviation);
  return (
    <div dir="ltr" className="flex items-center gap-2" aria-label={direction === 'in' ? t('In range') : `${signed} ${deviationWord(block)}`}>
      <div className="relative h-4 min-w-0 flex-1" aria-hidden="true">
        <span className="absolute inset-y-0 start-1/2 w-px bg-[var(--g-hair-strong)]" />
        {direction === 'in' ? (
          <span className="absolute start-1/2 top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full" style={{ background: color }} />
        ) : (
          <span
            className="absolute top-[3px] bottom-[3px] rounded-sm"
            style={direction === 'fast' ? { left: '50%', width: `${share * 50}%`, background: color } : { right: '50%', width: `${share * 50}%`, background: color }}
          />
        )}
      </div>
      <span className="g-num w-9 shrink-0 text-end text-g-text" aria-hidden="true">{direction === 'in' ? '' : signed}</span>
    </div>
  );
}

function StepTable({ blocks, renderStepLaps }: { blocks: StepBlock[]; renderStepLaps?: (stepIndex: number) => ReactNode | null }) {
  const [expanded, setExpanded] = useState<number[]>([]);
  const maxAbs = useMemo(() => maxAbsDeviation(blocks), [blocks]);
  const toggle = (stepIndex: number) => setExpanded((current) => (current.includes(stepIndex) ? current.filter((value) => value !== stepIndex) : [...current, stepIndex]));
  return (
    <div className="mt-2 w-full overflow-x-hidden" data-testid="main-set-table-scroll">
      <table className="w-full table-fixed border-collapse" data-testid="workout-comparison-table" data-layout="v2-main-set" aria-label={t('Step breakdown')}>
        <thead>
          <tr className="border-b border-[var(--g-hair)] text-start align-bottom text-xs font-semibold text-g-muted">
            <th className="w-[25%] px-1 py-2 text-start sm:w-[20%]">{t('Step')}</th>
            <th className="w-[22%] px-1 py-2 text-start sm:w-[16%]">{t('Target')}</th>
            <th className="w-[14%] px-1 py-2 text-start sm:w-[12%]">{t('Actual')}</th>
            <th className="px-1 py-2 text-start">
              <span className="block">{t('Deviation from target')}</span>
              <span dir="ltr" className="mt-0.5 flex justify-between font-normal"><span>{t('Slow')}</span><span>{t('Fast')}</span></span>
            </th>
            <th className="hidden w-[10%] px-1 py-2 text-start md:table-cell">{t('HR')}</th>
            <th className="hidden w-[10%] px-1 py-2 text-start md:table-cell">{t('Duration')}</th>
          </tr>
        </thead>
        <tbody>
          {blocks.map((block) => {
            const laps = renderStepLaps ? renderStepLaps(block.stepIndex) : null;
            const isOpen = laps != null && expanded.includes(block.stepIndex);
            const target = targetText(block);
            const actual = actualText(block);
            const time = block.actualTimeSeconds ?? block.plannedTimeSeconds;
            return (
              <Fragment key={block.key}>
                <tr className="border-b border-[var(--g-hair-soft)] align-middle" data-testid={`workout-step-row-${block.stepIndex}`} data-status={block.status}>
                  <td className="px-1 py-2.5">
                    <div className="flex min-w-0 items-center gap-1.5">
                      {laps != null ? (
                        <button
                          type="button"
                          className="-ms-1 inline-flex h-11 w-6 shrink-0 items-center justify-center rounded-md border-0 bg-transparent text-g-muted hover:text-g-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--g-accent)]"
                          aria-expanded={isOpen}
                          aria-controls={`workout-step-laps-${block.stepIndex}`}
                          aria-label={isOpen ? t('Collapse lap details for step {split}', { split: block.splitLabel }) : t('Expand lap details for step {split}', { split: block.splitLabel })}
                          onClick={() => toggle(block.stepIndex)}
                          data-testid={`workout-step-expand-${block.stepIndex}`}
                        >
                          <ChevronDown aria-hidden="true" className={`h-4 w-4 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                        </button>
                      ) : null}
                      <span aria-hidden="true" className="inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: statusColor(block) }} />
                      <span className="min-w-0">
                        <span className="g-small block font-semibold leading-tight text-g-text">{blockName(block)}</span>
                        {block.splitLabel !== '—' ? <span className="g-num block text-xs leading-tight text-g-muted" data-testid={`workout-step-label-${block.stepIndex}`}>{block.splitLabel}</span> : null}
                        <span className="sr-only">, {statusWord(block)}</span>
                      </span>
                    </div>
                  </td>
                  <td className="g-num g-small px-1 py-2.5 text-g-text-2">{target ? ltr(target) : '—'}</td>
                  <td className="g-num g-small px-1 py-2.5 font-semibold text-g-text">{actual ? ltr(actual) : '—'}</td>
                  <td className="g-small px-1 py-2.5"><DeviationCell block={block} maxAbs={maxAbs} /></td>
                  <td className="g-num g-small hidden px-1 py-2.5 text-g-text-2 md:table-cell">{block.avgHr != null ? Math.round(block.avgHr) : '—'}</td>
                  <td className="g-num g-small hidden px-1 py-2.5 text-g-text-2 md:table-cell">{time != null ? formatDuration(time) : '—'}</td>
                </tr>
                {isOpen ? (
                  <tr className="border-b border-[var(--g-hair-soft)]" id={`workout-step-laps-${block.stepIndex}`} data-testid={`workout-step-laps-${block.stepIndex}`}>
                    <td colSpan={6} className="px-1 py-3">{laps}</td>
                  </tr>
                ) : null}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export type PlannedVsActualCardProps = {
  workout: WorkoutDetailsDto;
  /** The meaningful step groups (planned or recorded). */
  groups: ReadonlyArray<WorkoutStepGroupDto>;
  complianceSteps: ReadonlyMap<number, WorkoutComplianceStepDto>;
  complianceView: ComplianceSummaryView | null;
  title: string;
  dateText: string;
  tone: 'actual' | 'partial';
  /** planned_only: nothing recorded; legacy_fallback: step-to-lap mapping unreliable. */
  mode: 'full' | 'planned_only' | 'legacy_fallback';
  /** Lap table of a step, when it has recorded laps (shown under the step row). */
  renderStepLaps?: (stepIndex: number) => ReactNode | null;
  sectionRef?: Ref<HTMLElement>;
  /** Start with the step breakdown open. */
  defaultOpen?: boolean;
  /** The page already shows distance, pace and heart rate above the card (activity details). */
  hideTiles?: boolean;
};

// Planned-vs-actual summary (S9-01): score ring, three metric tiles and a strip with one block per
// step (dashed = target, solid = actual), plus an expandable per-step table with a deviation graphic.
export function PlannedVsActualCard({ workout, groups, complianceSteps, complianceView, title, dateText, tone, mode, renderStepLaps, sectionRef, defaultOpen = false, hideTiles = false }: PlannedVsActualCardProps) {
  const [open, setOpen] = useState(defaultOpen);
  const blocks = useMemo(() => buildStepBlocks(mode === 'full' ? groups : groups.map((group) => ({ ...group, hasActualData: false })), complianceSteps), [groups, complianceSteps, mode]);
  const reps = useMemo(() => summarizeReps(blocks), [blocks]);
  const repPace = useMemo(() => summarizeRepPace(blocks), [blocks]);
  const recorded = mode === 'full';
  const percent = recorded ? complianceView?.percent ?? null : null;
  const plannedKm = complianceView?.plannedDistanceKm ?? null;
  const repLine = recorded && reps.judged > 0
    ? t('{hit} of {total} reps in range', { hit: reps.inRange, total: reps.judged })
    : recorded && complianceView?.stepsHitLabel
      ? t('{hit} of {total} steps hit', { hit: complianceView.stepsHit ?? 0, total: complianceView.stepsTotal ?? 0 })
      : null;
  const paceTarget = repPace.targetFast != null && repPace.targetSlow != null
    ? (Math.round(repPace.targetFast) === Math.round(repPace.targetSlow) ? formatChartPace(repPace.targetFast) : `${formatChartPace(repPace.targetFast)}–${formatChartPace(repPace.targetSlow)}`)
    : null;
  const hr = recorded && workout.avgHr > 0 ? Math.round(workout.avgHr) : null;
  const hasPace = repPace.actualSeconds != null || paceTarget != null;

  return (
    <section ref={sectionRef} id="planned-vs-actual" className="min-w-0" aria-labelledby="planned-vs-actual-heading" data-testid="planned-vs-actual-card">
      <GlassCard className="flex min-w-0 flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="planned-vs-actual-heading" className="g-label m-0">{t('Plan vs execution')}</h2>
          {recorded && (complianceView?.paceAccuracyPercent != null || complianceView?.distanceAccuracyPercent != null) ? <AccuracyInfoPopover /> : null}
        </div>

        {percent != null ? (
          <div className="flex items-center gap-4" role="group" aria-label={t('Plan compliance')}>
            <Ring value={percent} size={96} strokeWidth={9} tone={tone} label={`${percent}%`} ariaLabel={t('{percent} percent plan compliance', { percent })} />
            <div className="flex min-w-0 flex-col gap-1">
              <p className="m-0 text-lg font-semibold leading-tight text-g-text">{t('Plan compliance')}</p>
              {repLine ? <p className="g-small g-sub m-0" data-testid="planned-vs-actual-reps">{repLine}</p> : null}
              <p className="g-small g-muted m-0 break-words">{title}{dateText ? ` · ${dateText}` : ''}</p>
              {complianceView && (complianceView.paceAccuracyPercent != null || complianceView.distanceAccuracyPercent != null) ? (
                <p className="g-small g-muted m-0 flex flex-wrap gap-x-3">
                  {complianceView.paceAccuracyPercent != null ? <span>{t('Pace accuracy {percent}%', { percent: complianceView.paceAccuracyPercent })}</span> : null}
                  {complianceView.distanceAccuracyPercent != null ? <span>{t('Distance accuracy {percent}%', { percent: complianceView.distanceAccuracyPercent })}</span> : null}
                </p>
              ) : null}
              {complianceView && complianceView.tooFastSteps > 0 ? <p className="g-small m-0 text-partial">{tn(complianceView.tooFastSteps, '{count} easy step run too fast', '{count} easy steps run too fast')}</p> : null}
            </div>
          </div>
        ) : (
          <div className="flex min-w-0 flex-col gap-1">
            {repLine ? <p className="m-0 text-lg font-semibold leading-tight text-g-text" data-testid="planned-vs-actual-reps">{repLine}</p> : null}
            <p className="g-small g-muted m-0 break-words">{title}{dateText ? ` · ${dateText}` : ''}</p>
          </div>
        )}

        {hideTiles ? (
          recorded && repPace.actualSeconds != null ? (
            <p className="g-small g-sub m-0 flex flex-wrap items-baseline gap-x-2" data-testid="pva-rep-pace-line">
              <span>{t('Pace in reps')}</span>
              <strong className="g-num text-g-text">{ltr(formatChartPace(repPace.actualSeconds))}</strong>
              {paceTarget ? <span className="g-muted">{t('target {range}', { range: ltr(paceTarget) })}</span> : null}
            </p>
          ) : null
        ) : <div className="grid grid-cols-3 gap-2 sm:gap-3" data-testid="planned-vs-actual-tiles">
          <Tile
            testId="pva-tile-distance"
            label={t('Distance')}
            value={recorded ? formatDistanceValue(workout.totalDistanceKm) : '—'}
            unit={recorded ? t('km') : undefined}
            sub={plannedKm ? t('plan {km} km', { km: formatDistanceValue(plannedKm) }) : undefined}
          />
          {hasPace ? (
            <Tile
              testId="pva-tile-rep-pace"
              label={t('Pace in reps')}
              value={recorded && repPace.actualSeconds != null ? ltr(formatChartPace(repPace.actualSeconds)) : '—'}
              sub={paceTarget ? t('target {range}', { range: ltr(paceTarget) }) : undefined}
            />
          ) : (
            <Tile testId="pva-tile-rep-pace" label={t(AVG_PACE_LABEL)} value={recorded ? formatAvgPace(workout.avgPace) : '—'} />
          )}
          <Tile testId="pva-tile-hr" label={t('Avg HR')} value={hr ?? '—'} unit={hr ? t('bpm') : undefined} />
        </div>}

        {mode === 'legacy_fallback' ? <p className="g-small mt-1 border-s-2 border-[var(--g-partial)] ps-4 leading-6 text-g-text-2">{t('Reliable step-to-lap linkage is missing for this saved workout. Available planned and recorded data remain separate where a match is uncertain.')}</p> : null}
        {mode === 'planned_only' ? <p className="g-small g-muted mt-1 border-s-2 border-[var(--g-hair-strong)] ps-4 leading-6">{t('Planned workout structure is available, but no recorded laps were saved for this session.')}</p> : null}

        {blocks.length > 0 ? <StepStrip blocks={blocks} /> : null}

        {blocks.length > 0 ? (
          <div>
            <button
              type="button"
              className="flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border-0 bg-transparent px-1 text-start text-g-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--g-accent)]"
              aria-expanded={open}
              aria-controls="planned-vs-actual-steps"
              onClick={() => setOpen((value) => !value)}
              data-testid="planned-vs-actual-steps-toggle"
            >
              <span className="text-base font-semibold">{t('Step breakdown')}</span>
              <ChevronDown aria-hidden="true" className={`h-5 w-5 text-g-muted transition-transform ${open ? 'rotate-180' : ''}`} />
            </button>
            {open ? <div id="planned-vs-actual-steps"><StepTable blocks={blocks} renderStepLaps={recorded ? renderStepLaps : undefined} /></div> : null}
          </div>
        ) : null}
      </GlassCard>
    </section>
  );
}
