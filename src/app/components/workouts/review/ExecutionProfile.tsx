// The planned profile bar "filled" by the run (approved spec of 2026-10-19): the plan is a neutral dashed outline
// drawn over the fill (visible even when the run matched it), the execution fills it (taller = faster; a step done
// in part fills only its share) in the colour of its result, deviation labels sit in one row above the columns as
// far as they fit, and a continuous HR-zone ribbon and the block names run below.
// Heights and quiet colours follow the Home wave (hard 100%, easy 40%, recovery 18% of the rep height), reps get the
// wave's light-to-full gradient, and the fill rises column after column over the plan outline.
// Charts run right to left (warm-up at the right edge, cool-down at the left); one drag or tap anywhere picks a column.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { WorkoutStreamPointDto, WorkoutStreamZoneBoundDto } from '../../../api/contracts';
import { blockDirection, buildReviewPaceScale, paceHeightPercent, type PaceScale, type StepBlock } from '../../../utils/plannedVsActualSummary';
import type { PlanStepSpan } from '../../../utils/planOverlay';
import { defaultSelectedStep, paceClock, segmentStreamStats, type SegmentStreamStats } from '../../../utils/workoutReview';
import { formatDistanceValue, formatDuration } from '../../../utils/formatters';
import {
  clampLabelCenter, columnGap, columnRadius, labelWidth, layoutColumns, mirrorColumns, nearestColumn, paceValueWidth, placeLabels, placePaceValues, profileDensity, repNumberTicks,
  type LabelCandidate,
} from '../../../utils/executionProfileLayout';
import { formatChartPace } from '../PaceByStepChart';
import { cn } from '../../ui/utils';
import { t } from '../../../i18n/i18n.ts';

const BAR_HEIGHT = 104;
const LABEL_ROW = 26;
const RIBBON_GAP = 8;
const RIBBON_HEIGHT = 6;
const TICK_ROW = 20;
const PX_PER_SECOND = 2.4;
const MAX_SHIFT_SECONDS = 15;
// The pace axis at the start (right) edge: its gutter (clear of the warm-up column and the deviation tags above) and the tallest pace's height inside the bar area (room above
// it for the pace run over each column).
const AXIS_WIDTH = 46;
const AXIS_LABEL_GAP = 8;
const PLOT_HEIGHT = BAR_HEIGHT - 22;
const PACE_VALUE_ROW = 15;
const MIN_BAND = 6;

const RECOVERY_COLOR = 'rgba(147, 164, 255, 0.34)';
const EASY_COLOR = 'rgba(196, 180, 255, 0.52)';
const REP_HEIGHT = 72;
const PLAN_BORDER = 'rgba(203, 196, 216, 0.5)';

/** The colour of a result: green in range, peach faster than the target, milky blue slower, red not run. */
const DIRECTION_COLOR = { fast: 'var(--g-fast)', slow: 'var(--g-slow)' } as const;

/** The fill takes the colour of its result (the same as the legend and the label); blocks without a verdict stay quiet. */
export function blockColor(block: Pick<StepBlock, 'kind' | 'status' | 'deviation' | 'targetUnit'>): string {
  if (block.status === 'in_range') return 'var(--g-good-soft)';
  if (block.status === 'not_run') return 'var(--g-bad)';
  const direction = blockDirection(block);
  if (direction) return DIRECTION_COLOR[direction];
  if (block.status === 'slight' || block.status === 'big') return 'var(--g-partial)';
  return block.kind === 'recovery' ? RECOVERY_COLOR : EASY_COLOR;
}

/** Text tone class of a result, the same colours as the fill. */
export function blockToneClass(block: StepBlock): string {
  if (block.status === 'not_run') return 'g-tone-bad';
  const direction = blockDirection(block);
  if (direction) return direction === 'fast' ? 'g-tone-fast' : 'g-tone-slow';
  if (block.status === 'in_range') return block.partial ? 'g-tone-partial' : 'g-tone-good';
  if (block.status === 'none') return 'text-g-muted';
  return 'g-tone-partial';
}

export function planHeight(block: Pick<StepBlock, 'kind' | 'oneSided'>): number {
  if (block.kind === 'recovery') return Math.round(REP_HEIGHT * 0.18);
  if (block.kind === 'work' && !block.oneSided) return REP_HEIGHT;
  return Math.round(REP_HEIGHT * 0.4);
}

/** Reps take the Home wave's gradient (lighter at the top); easy and recovery blocks stay flat. */
export function fillBackground(block: Pick<StepBlock, 'kind' | 'status' | 'deviation' | 'targetUnit' | 'oneSided'>): string {
  const color = blockColor(block);
  if (block.kind !== 'work' || block.oneSided) return color;
  return `linear-gradient(180deg, color-mix(in srgb, ${color} 55%, #fff) 0%, ${color} 100%)`;
}

/** Fill height: the plan height moved by the deviation (faster = taller for pace; higher HR = taller for HR). */
export function fillHeight(block: StepBlock): number {
  if (block.status === 'not_run') return 0;
  const plan = planHeight(block);
  if (block.deviation == null || block.targetUnit == null) return plan;
  const seconds = Math.max(-MAX_SHIFT_SECONDS, Math.min(MAX_SHIFT_SECONDS, block.deviation));
  const shift = (block.targetUnit === 'pace' ? -seconds : seconds) * PX_PER_SECOND;
  return Math.max(6, Math.min(BAR_HEIGHT - 4, plan + shift));
}

/** Height in px of a pace on the pace axis (faster is taller). */
function paceHeight(scale: PaceScale, pace: number): number {
  return Math.round((paceHeightPercent(scale, pace) / 100) * PLOT_HEIGHT);
}

function positive(value: number | null | undefined): value is number {
  return value != null && Number.isFinite(value) && value > 0;
}

/** On the pace axis the plan outline reaches the target pace (the middle of a range); a step without one follows the run. */
export function scaledPlanHeight(block: StepBlock, scale: PaceScale | null): number {
  if (!scale) return planHeight(block);
  const targets = block.targetUnit === 'pace' ? [block.targetFast, block.targetSlow].filter(positive) : [];
  if (targets.length > 0) return paceHeight(scale, targets.reduce((sum, value) => sum + value, 0) / targets.length);
  return positive(block.actualPaceSeconds) ? paceHeight(scale, block.actualPaceSeconds) : planHeight(block);
}

/** On the pace axis the fill reaches the pace run; without a pace it keeps the plan height. */
export function scaledFillHeight(block: StepBlock, scale: PaceScale | null): number {
  if (!scale) return fillHeight(block);
  if (block.status === 'not_run') return 0;
  return positive(block.actualPaceSeconds) ? paceHeight(scale, block.actualPaceSeconds) : scaledPlanHeight(block, scale);
}

/** The target range on the pace axis as a dashed band (approved image of 2026-10-21); null without a two-sided pace target. */
export function targetBand(block: StepBlock, scale: PaceScale | null): { bottom: number; height: number } | null {
  if (!scale || block.targetUnit !== 'pace' || block.oneSided || !positive(block.targetFast) || !positive(block.targetSlow)) return null;
  const high = paceHeight(scale, Math.min(block.targetFast, block.targetSlow));
  const low = paceHeight(scale, Math.max(block.targetFast, block.targetSlow));
  const height = Math.max(MIN_BAND, high - low);
  return { bottom: Math.max(0, Math.round((high + low) / 2 - height / 2)), height };
}

/** The pace run, written over its column: reps, warm-up, cool-down and steady blocks; not recoveries or steps not run. */
export function paceValueText(block: StepBlock, scale: PaceScale | null): string | null {
  if (!scale || block.kind === 'recovery' || block.status === 'not_run' || !positive(block.actualPaceSeconds)) return null;
  return formatChartPace(block.actualPaceSeconds);
}

export type BlockMark = { glyph: string; tone: 'good' | 'fast' | 'slow' | 'partial' | 'bad' } | null;

/** ✓ in range, ▲3″ faster / ▼4″ slower (pace), ▲/▼ bpm (HR), ✕ not run, "partial" for a step done in part. Easy and recovery blocks only when off. */
export function blockMark(block: StepBlock): BlockMark {
  if (block.status === 'not_run') return block.kind === 'work' ? { glyph: '✕', tone: 'bad' } : null;
  const direction = blockDirection(block);
  if (block.partial) return { glyph: block.endedByLap ? t('Skipped') : t('Partial'), tone: direction ?? 'partial' };
  if (block.status === 'none' || block.deviation == null) return null;
  const quiet = block.kind !== 'work' || block.oneSided;
  const rounded = Math.round(block.deviation);
  if (rounded === 0) return quiet ? null : { glyph: '✓', tone: 'good' };
  const up = block.targetUnit === 'pace' ? rounded < 0 : rounded > 0;
  const unit = block.targetUnit === 'pace' ? 's' : '';
  return { glyph: `${up ? '▲' : '▼'}${Math.abs(rounded)}${unit}`, tone: direction ?? 'partial' };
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

/** Short name under a block: "Warm-up", the rep or segment number, "Cool-down"; nothing for recoveries. */
export function blockShortLabel(block: StepBlock): string {
  switch (block.kind) {
    case 'warmup': return t('Warm-up');
    case 'cooldown': return t('Cool-down');
    case 'recovery': return '';
    default: return block.repNumber != null && !block.oneSided ? String(block.repNumber) : t('Main segment');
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

type LabelTone = 'good' | 'fast' | 'slow' | 'partial' | 'bad' | 'neutral';

const LABEL_CLASS: Record<LabelTone, string> = {
  good: 'bg-[rgba(139,229,182,0.9)] text-[#0d2a1c] border-transparent',
  fast: 'bg-[rgba(255,176,122,0.16)] text-[var(--g-fast)] border-[rgba(255,176,122,0.6)]',
  slow: 'bg-[rgba(143,200,255,0.16)] text-[var(--g-slow)] border-[rgba(143,200,255,0.6)]',
  partial: 'bg-[rgba(245,199,107,0.16)] text-[var(--g-partial)] border-[rgba(245,199,107,0.6)]',
  bad: 'bg-[rgba(255,122,92,0.18)] text-[var(--g-bad)] border-[rgba(255,122,92,0.65)]',
  neutral: 'bg-[rgba(255,255,255,0.12)] text-g-text border-transparent',
};
const LABEL_SELECTED_CLASS: Record<LabelTone, string> = {
  good: '',
  fast: 'bg-[var(--g-fast)] text-[#2e1606]',
  slow: 'bg-[var(--g-slow)] text-[#071c2e]',
  partial: 'bg-[var(--g-partial)] text-[#2a1f05]',
  bad: 'bg-[var(--g-bad)] text-[#2a0d06]',
  neutral: '',
};
const LABEL_BASE = 'pointer-events-none absolute -translate-x-1/2 whitespace-nowrap rounded-md border px-[5px] t-caption font-bold leading-[18px] tabular-nums';

function blockLabel(block: StepBlock): string {
  const target = formatBlockTarget(block);
  const actual = block.targetUnit === 'hr' ? (block.avgHr != null ? `${Math.round(block.avgHr)} ${t('bpm')}` : '') : paceClock(block.actualPaceSeconds);
  return [blockName(block), target ? t('target {target}', { target }) : '', actual && actual !== '—' ? t('actual {value}', { value: actual }) : '', describeBlockResult(block)].filter(Boolean).join(', ');
}

const isRep = (block: StepBlock) => block.kind === 'work' && !block.oneSided;

type Props = {
  blocks: StepBlock[];
  spans?: PlanStepSpan[];
  points?: WorkoutStreamPointDto[];
  zones?: WorkoutStreamZoneBoundDto[] | null;
};

export function ExecutionProfile({ blocks, spans, points, zones }: Props) {
  const stats = useMemo(() => {
    const map = new Map<number, SegmentStreamStats>();
    for (const block of blocks) map.set(block.stepIndex, segmentStreamStats(points ?? [], spans?.find((span) => span.stepIndex === block.stepIndex), zones));
    return map;
  }, [blocks, spans, points, zones]);
  const hasRibbon = [...stats.values()].some((entry) => entry.zone != null);
  const [selected, setSelected] = useState<number | null>(() => defaultSelectedStep(blocks));
  // The fill grows from the baseline when the screen opens (CSS transition; reduced motion shows it ready).
  const [grown, setGrown] = useState(false);
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => setGrown(true));
    return () => window.cancelAnimationFrame(frame);
  }, []);

  const chartRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(320);
  useLayoutEffect(() => {
    const node = chartRef.current;
    if (!node) return;
    const measure = () => { if (node.clientWidth > 0) setWidth(node.clientWidth); };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const scale = useMemo(() => buildReviewPaceScale(blocks), [blocks]);
  const plotWidth = scale ? Math.max(width - AXIS_WIDTH, 40) : width;
  const gap = columnGap(blocks.length);
  const boxes = useMemo(() => mirrorColumns(layoutColumns(blocks.map((block) => Math.max(block.widthPercent, 0.5)), plotWidth, gap)), [blocks, plotWidth, gap]);
  const selectedIndex = Math.max(0, blocks.findIndex((block) => block.stepIndex === selected));
  const shown = blocks[selectedIndex] ?? null;
  const selectedBox = boxes[selectedIndex];
  const chartWidth = boxes.length > 0 ? boxes[0].x + boxes[0].w : width;

  const repWidths = blocks.flatMap((block, index) => (isRep(block) ? [boxes[index]?.w ?? 0] : []));
  const density = profileDensity(repWidths.length > 0 ? Math.min(...repWidths) : Math.min(...boxes.map((box) => box.w)));

  const labels = useMemo(() => {
    const candidates: LabelCandidate[] = [];
    blocks.forEach((block, index) => {
      const mark = blockMark(block);
      if (mark) candidates.push({ index, text: mark.glyph, good: mark.tone === 'good', magnitude: block.status === 'not_run' ? 999 : block.partial ? 500 : Math.abs(block.deviation ?? 0) });
    });
    return placeLabels(candidates, boxes, selectedIndex, density);
  }, [blocks, boxes, selectedIndex, density]);
  const selectedHasLabel = labels.some((label) => label.selected);

  const reps = blocks.flatMap((block, index) => (isRep(block) && block.repNumber != null ? [{ index, repNumber: block.repNumber }] : []));
  const ticks = repNumberTicks(reps, boxes, selectedIndex, density);
  // Warm-up, cool-down and a single main segment are named in the same row, only where the name fits its column.
  const names = blocks.flatMap((block, index) => {
    const text = isRep(block) ? '' : blockShortLabel(block);
    const box = boxes[index];
    return text && box && box.w >= labelWidth(text) ? [{ index, text }] : [];
  });

  const baseline = LABEL_ROW + BAR_HEIGHT;
  const paceTexts = blocks.flatMap((block, index) => {
    const text = paceValueText(block, scale);
    return text ? [{ index, text }] : [];
  });
  const pacePlacement = placePaceValues(paceTexts, boxes, selectedIndex, chartWidth);
  const placedPace = new Set(pacePlacement.indexes);
  const paceValues = paceTexts.flatMap(({ index, text }) => {
    if (!placedPace.has(index)) return [];
    const block = blocks[index];
    const band = targetBand(block, scale);
    const top = Math.max(scaledFillHeight(block, scale), band ? band.bottom + band.height : 0);
    const row = pacePlacement.mode === 'vertical' ? paceValueWidth(text, 'vertical') + 4 : PACE_VALUE_ROW;
    return [{ index, text, top: baseline - top - row }];
  });
  const paceUpright = pacePlacement.mode === 'vertical';
  const ribbonTop = baseline + RIBBON_GAP;
  const ticksTop = (hasRibbon ? ribbonTop + RIBBON_HEIGHT : baseline) + 4;
  const contentHeight = reps.length > 0 || names.length > 0 ? ticksTop + TICK_ROW : hasRibbon ? ribbonTop + RIBBON_HEIGHT : baseline;
  // Room for the pace unit under the axis.
  const height = scale ? Math.max(contentHeight, baseline + 6 + TICK_ROW) : contentHeight;

  const pick = (index: number) => {
    const next = blocks[Math.max(0, Math.min(blocks.length - 1, index))];
    if (next && next.stepIndex !== selected) setSelected(next.stepIndex);
  };
  // A drag or tap anywhere on the chart picks the nearest column; vertical swipes keep scrolling the page.
  const dragging = useRef(false);
  const pointAt = (event: PointerEvent<HTMLDivElement>) => nearestColumn(boxes, event.clientX - event.currentTarget.getBoundingClientRect().left);
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    dragging.current = true;
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* plain tap */ }
    pick(pointAt(event));
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (dragging.current || event.pointerType === 'mouse') pick(pointAt(event));
  };
  const endDrag = (event: PointerEvent<HTMLDivElement>) => {
    dragging.current = false;
    try { if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId); } catch { /* already released */ }
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowLeft') pick(selectedIndex + 1);
    else if (event.key === 'ArrowRight') pick(selectedIndex - 1);
    else if (event.key === 'Home') pick(0);
    else if (event.key === 'End') pick(blocks.length - 1);
    else return;
    event.preventDefault();
  };

  return (
    <div className="flex min-w-0 flex-col gap-3" data-testid="execution-profile">
      <p className="m-0 flex items-center gap-2 t-small text-g-text-2" data-testid="execution-hint">
        <span aria-hidden="true" className="grid size-5 flex-none place-content-center rounded-full border-[1.5px] border-g-accent t-caption font-bold leading-none text-g-accent">i</span>
        {t('Tap a block to see its data')}
      </p>
      <div
        ref={chartRef}
        dir="ltr"
        role="slider"
        tabIndex={0}
        aria-label={t('Plan vs execution by segment')}
        aria-valuemin={1}
        aria-valuemax={blocks.length}
        aria-valuenow={selectedIndex + 1}
        aria-valuetext={shown ? blockLabel(shown) : undefined}
        className="relative w-full min-w-0 cursor-pointer select-none rounded-lg outline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-g-accent"
        style={{ height, touchAction: 'pan-y', WebkitUserSelect: 'none' }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onLostPointerCapture={() => { dragging.current = false; }}
        onKeyDown={onKeyDown}
      >
        {scale ? <PaceGrid scale={scale} plotWidth={chartWidth} /> : null}
        {selectedBox ? <span aria-hidden="true" className="pointer-events-none absolute w-px bg-[rgba(255,255,255,0.35)]" style={{ left: selectedBox.c, top: 0, height: baseline + 2 }} /> : null}
        {blocks.map((block, index) => {
          const box = boxes[index];
          if (!box) return null;
          const radius = columnRadius(box.w);
          return (
            <span key={block.key} aria-hidden="true" data-status={block.status} className="pointer-events-none absolute" style={{ left: box.x, width: box.w, top: LABEL_ROW, height: BAR_HEIGHT }}>
              {/* plan area (tint under the fill) */}
              <span className="absolute inset-x-0 bottom-0 bg-[rgba(255,255,255,0.03)]" style={{ height: scaledPlanHeight(block, scale), borderRadius: radius }} />
              {/* execution fill; a step done in part fills only its share, from the start (right) side */}
              <span
                className="absolute bottom-0 right-0 transition-[height] duration-700 motion-reduce:transition-none"
                style={{
                  height: grown ? scaledFillHeight(block, scale) : 0,
                  width: block.partial && block.completionShare != null ? `${Math.max(8, Math.round(block.completionShare * 100))}%` : '100%',
                  background: fillBackground(block),
                  borderRadius: radius,
                  // A wave: column after column (the whole chart within about 1 s), with a small bounce at the top.
                  transitionDelay: `${120 + Math.round(Math.min(70, 900 / blocks.length) * index)}ms`,
                  transitionTimingFunction: 'cubic-bezier(0.34, 1.4, 0.64, 1)',
                  opacity: block.kind === 'work' ? 0.88 : 1,
                  filter: index === selectedIndex ? 'brightness(1.18) saturate(1.1)' : undefined,
                }}
              />
              {/* plan, over the fill so it shows even where the run matched it: the target range as a dashed band on the
                  pace axis, otherwise the outline up to the plan height */}
              {(() => {
                const band = targetBand(block, scale);
                return band
                  ? <span data-testid="execution-target-band" className="absolute inset-x-0 border-[1.5px] border-dashed bg-[rgba(255,255,255,0.06)]" style={{ bottom: band.bottom, height: band.height, borderColor: PLAN_BORDER, borderRadius: 4 }} />
                  : <span className="absolute inset-x-0 bottom-0 border-[1.5px] border-dashed" style={{ height: scaledPlanHeight(block, scale), borderColor: PLAN_BORDER, borderRadius: radius }} />;
              })()}
            </span>
          );
        })}
        {paceValues.map((value) => (
          <span
            key={`pace-${value.index}`}
            aria-hidden="true"
            data-testid="execution-pace-value"
            className={cn('g-num pointer-events-none absolute -translate-x-1/2 whitespace-nowrap font-bold leading-[14px]', pacePlacement.mode === 'regular' && 't-caption', 'transition-opacity duration-500 motion-reduce:transition-none', value.index === selectedIndex ? 'text-g-text' : 'text-g-text-2')}
            style={{
              left: paceUpright ? boxes[value.index].c : clampLabelCenter(boxes[value.index].c, paceValueWidth(value.text, pacePlacement.mode), chartWidth),
              top: value.top,
              opacity: grown ? 1 : 0,
              fontSize: pacePlacement.mode === 'regular' ? undefined : 10,
              lineHeight: paceUpright ? '12px' : undefined,
              // Upright values read bottom to top, like a rotated axis label.
              writingMode: paceUpright ? 'vertical-rl' : undefined,
              rotate: paceUpright ? '180deg' : undefined,
            }}
          >
            {value.text}
          </span>
        ))}
        {labels.map((label) => {
          const block = blocks[label.index];
          const tone: LabelTone = blockMark(block)?.tone ?? 'neutral';
          return (
            <span
              key={`label-${block.key}`}
              aria-hidden="true"
              data-testid="execution-label"
              className={cn(LABEL_BASE, LABEL_CLASS[tone], label.selected && LABEL_SELECTED_CLASS[tone], label.selected && 'z-10 shadow-[0_0_0_2px_#121016,0_0_0_3.5px_var(--g-text)]')}
              style={{ left: clampLabelCenter(boxes[label.index].c, labelWidth(label.text), chartWidth), top: 4 }}
            >
              {label.text}
            </span>
          );
        })}
        {!selectedHasLabel && shown && selectedBox ? (
          <span aria-hidden="true" className={cn(LABEL_BASE, LABEL_CLASS.neutral, 'z-10')} style={{ left: clampLabelCenter(selectedBox.c, labelWidth(blockName(shown)) + 8, chartWidth), top: 4 }}>
            {blockName(shown)}
          </span>
        ) : null}
        {hasRibbon ? blocks.map((block, index) => {
          const box = boxes[index];
          if (!box) return null;
          const zone = stats.get(block.stepIndex)?.zone;
          // Columns run right to left, so each ribbon piece reaches left to the next column and leaves no gap.
          const left = index < blocks.length - 1 ? boxes[index + 1].x + boxes[index + 1].w : 0;
          const radius = blocks.length === 1 ? '999px' : index === 0 ? '0 999px 999px 0' : index === blocks.length - 1 ? '999px 0 0 999px' : undefined;
          return <span key={`zone-${block.key}`} aria-hidden="true" data-testid="execution-hr-ribbon" className="pointer-events-none absolute" style={{ left, width: box.x + box.w - left, top: ribbonTop, height: RIBBON_HEIGHT, borderRadius: radius, background: zone ? `var(--g-z${zone})` : 'var(--g-hair)' }} />;
        }) : null}
        {ticks.map((tick) => (
          <span
            key={`rep-${tick.index}`}
            aria-hidden="true"
            className={cn('pointer-events-none absolute -translate-x-1/2 t-caption tabular-nums', tick.index === selectedIndex ? 'font-bold text-g-text' : 'text-g-muted')}
            style={{ left: boxes[tick.index].c, top: ticksTop }}
          >
            {tick.repNumber}
          </span>
        ))}
        {names.map((name) => (
          <span
            key={`name-${name.index}`}
            aria-hidden="true"
            data-testid="execution-block-name"
            className={cn('pointer-events-none absolute -translate-x-1/2 whitespace-nowrap t-caption', name.index === selectedIndex ? 'font-bold text-g-text' : 'text-g-muted')}
            style={{ left: boxes[name.index].c, top: ticksTop }}
          >
            {name.text}
          </span>
        ))}
      </div>
      <ProfileKeys hasRibbon={hasRibbon} />
      {shown ? (
        <SegmentPanel
          block={shown}
          stats={stats.get(shown.stepIndex)}
          onPrevious={selectedIndex > 0 ? () => pick(selectedIndex - 1) : undefined}
          onNext={selectedIndex < blocks.length - 1 ? () => pick(selectedIndex + 1) : undefined}
        />
      ) : null}
    </div>
  );
}

/** Pace ticks in the gutter at the right edge, next to the warm-up, with a hairline across the bars; the unit sits under them, clear of the tags above. */
function PaceGrid({ scale, plotWidth }: { scale: PaceScale; plotWidth: number }) {
  return (
    <span aria-hidden="true" data-testid="execution-pace-axis" className="pointer-events-none absolute inset-0">
      <span className="absolute end-0 whitespace-nowrap t-caption text-g-muted" style={{ top: LABEL_ROW + BAR_HEIGHT + 6 }}>{t('min/km')}</span>
      {scale.ticks.map((pace) => {
        const top = LABEL_ROW + BAR_HEIGHT - paceHeight(scale, pace);
        return (
          <span key={pace}>
            <span className="absolute h-px bg-[var(--g-hair)]" style={{ left: 0, width: plotWidth, top }} />
            <span className="g-num absolute -translate-y-1/2 text-left t-caption text-g-muted" style={{ left: plotWidth + AXIS_LABEL_GAP, top }}>{formatChartPace(pace)}</span>
          </span>
        );
      })}
    </span>
  );
}

const KEY_SWATCH = 'inline-block h-2.5 w-3 shrink-0 rounded-[3px]';

/** Two rows: the plan and the three results (red "not done" is marked by its ✕ only), then the HR zones with their names. */
function ProfileKeys({ hasRibbon }: { hasRibbon: boolean }) {
  return (
    <div className="flex flex-col gap-1.5 t-small text-g-muted" aria-hidden="true" data-testid="execution-profile-keys">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 whitespace-nowrap">
        <span className="inline-flex items-center gap-1"><i className={cn(KEY_SWATCH, 'border-[1.5px] border-dashed border-[rgba(203,196,216,0.6)]')} />{t('Plan')}</span>
        <span className="inline-flex items-center gap-1"><i className={cn(KEY_SWATCH, 'bg-[var(--g-good-soft)]')} />{t('In range')}</span>
        <span className="inline-flex items-center gap-1"><i className={cn(KEY_SWATCH, 'bg-[var(--g-fast)]')} />{t('Faster than the target')}</span>
        <span className="inline-flex items-center gap-1"><i className={cn(KEY_SWATCH, 'bg-[var(--g-slow)]')} />{t('Slower than the target')}</span>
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

const NAV_CLASS = 'inline-grid h-11 w-11 shrink-0 cursor-pointer place-items-center rounded-xl border border-g-hair bg-[rgba(255,255,255,0.04)] text-g-text disabled:cursor-default disabled:opacity-30 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-g-accent';

/** Details of the chosen segment, under the chart, with one-step navigation (next on the right, like the chart). */
function SegmentPanel({ block, stats, onPrevious, onNext }: { block: StepBlock; stats?: SegmentStreamStats; onPrevious?: () => void; onNext?: () => void }) {
  const target = formatBlockTarget(block);
  const actualPace = paceClock(block.actualPaceSeconds);
  const parts: Array<{ label: string; value: string; unit?: string; sub?: string; zone?: number }> = [];
  if (block.status !== 'not_run' && actualPace !== '—') parts.push({ label: t('Pace'), value: actualPace });
  // A heart-rate target keeps its unit apart, small like "km", so the range fits its column.
  if (target && block.targetUnit === 'hr') parts.push({ label: t('Target'), value: `${Math.round(block.targetFast!)}–${Math.round(block.targetSlow!)}`, unit: t('bpm') });
  else if (target) parts.push({ label: t('Target'), value: target });
  if (block.status !== 'not_run') {
    if (block.actualDistanceKm != null) parts.push({ label: t('Distance'), value: formatDistanceValue(block.actualDistanceKm), unit: t('km') });
    if (block.actualTimeSeconds != null) parts.push({ label: t('Duration'), value: formatDuration(block.actualTimeSeconds) });
    const hr = stats?.avgHr ?? (block.avgHr != null ? Math.round(block.avgHr) : null);
    if (hr != null) parts.push({ label: t('HR'), value: String(hr), sub: stats?.maxHr != null ? t('max {value}', { value: Math.round(stats.maxHr) }) : undefined, zone: stats?.zone ?? undefined });
    if (stats?.cadence != null) parts.push({ label: t('Cadence'), value: String(stats.cadence) });
  }
  const result = describeBlockResult(block);
  return (
    <div className="flex flex-col gap-2.5 rounded-g-md border border-g-hair bg-[rgba(255,255,255,0.04)] px-3 py-3" aria-live="polite" data-testid="execution-segment-panel">
      {/* Segments run right to left like the chart: previous on the right, next on the left. */}
      <div className="flex items-center gap-2">
        <button type="button" className={NAV_CLASS} aria-label={t('Previous segment')} disabled={!onPrevious} onClick={onPrevious}>
          <ChevronRight aria-hidden="true" className="h-5 w-5" strokeWidth={2.4} />
        </button>
        <span className="shrink-0 whitespace-nowrap text-lg font-bold text-g-text">{blockName(block)}</span>
        <span className={cn('ms-auto min-w-0 t-small font-bold', blockToneClass(block))}><bdi>{result}</bdi></span>
        <button type="button" className={NAV_CLASS} aria-label={t('Next segment')} disabled={!onNext} onClick={onNext}>
          <ChevronLeft aria-hidden="true" className="h-5 w-5" strokeWidth={2.4} />
        </button>
      </div>
      {parts.length > 0 ? (
        <dl className="m-0 grid grid-cols-3 gap-2.5">
          {parts.map((part) => (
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

