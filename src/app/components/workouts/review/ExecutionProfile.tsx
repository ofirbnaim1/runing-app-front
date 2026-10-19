// The planned profile bar "filled" by the run (approved sketch, section 03; v3 fixes 2026-10-19): the plan is a
// dashed outline drawn over the fill (visible even when the run matched it), the execution fills it (taller = faster;
// a step done in part fills only its share), a marker above each judged block, names under the blocks and an
// HR-zone ribbon below.
import { useEffect, useMemo, useState } from 'react';
import type { WorkoutStreamPointDto, WorkoutStreamZoneBoundDto } from '../../../api/contracts';
import type { StepBlock } from '../../../utils/plannedVsActualSummary';
import type { PlanStepSpan } from '../../../utils/planOverlay';
import { defaultSelectedStep, paceClock, segmentStreamStats, type SegmentStreamStats } from '../../../utils/workoutReview';
import { formatDistanceValue, formatDuration } from '../../../utils/formatters';
import { cn } from '../../ui/utils';
import { t } from '../../../i18n/i18n.ts';

const BAR_HEIGHT = 104;
const MARKER_ROOM = 22;
const PX_PER_SECOND = 2.4;
const MAX_SHIFT_SECONDS = 15;

const RECOVERY_COLOR = 'rgba(147, 164, 255, 0.45)';
const PLAN_OUTLINE = 'color-mix(in srgb, var(--g-text) 62%, transparent)';

export function blockColor(block: Pick<StepBlock, 'kind' | 'oneSided'>): string {
  if (block.kind === 'recovery') return RECOVERY_COLOR;
  if (block.kind === 'work' && !block.oneSided) return 'var(--g-partial)';
  return 'var(--g-z2)';
}

function planHeight(block: StepBlock): number {
  if (block.kind === 'recovery') return 27;
  if (block.kind === 'work' && !block.oneSided) return 72;
  return 44;
}

/** Fill height: the plan height moved by the deviation (faster = taller for pace; higher HR = taller for HR). */
export function fillHeight(block: StepBlock): number {
  if (block.status === 'not_run') return 0;
  const plan = planHeight(block);
  if (block.deviation == null || block.targetUnit == null) return plan;
  const seconds = Math.max(-MAX_SHIFT_SECONDS, Math.min(MAX_SHIFT_SECONDS, block.deviation));
  const shift = (block.targetUnit === 'pace' ? -seconds : seconds) * PX_PER_SECOND;
  return Math.max(6, Math.min(BAR_HEIGHT - MARKER_ROOM, plan + shift));
}

export type BlockMark = { glyph: string; tone: 'good' | 'partial' | 'bad' } | null;

/** ✓ in range, ▲3″ faster / ▼4″ slower (pace), ▲/▼ bpm (HR), ✕ not run, "partial" for a step done in part. Easy and recovery blocks only when off. */
export function blockMark(block: StepBlock): BlockMark {
  if (block.status === 'not_run') return block.kind === 'work' ? { glyph: '✕', tone: 'bad' } : null;
  if (block.partial) return { glyph: t('Partial'), tone: 'partial' };
  if (block.status === 'none' || block.deviation == null) return null;
  const quiet = block.kind !== 'work' || block.oneSided;
  const rounded = Math.round(block.deviation);
  if (rounded === 0) return quiet ? null : { glyph: '✓', tone: 'good' };
  const up = block.targetUnit === 'pace' ? rounded < 0 : rounded > 0;
  const unit = block.targetUnit === 'pace' ? '″' : '';
  return { glyph: `${up ? '▲' : '▼'}${Math.abs(rounded)}${unit}`, tone: block.status === 'big' ? 'bad' : 'partial' };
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

/** "Done in part · 1.9 of 5 km" (or by time for a timed step). */
export function describePartial(block: StepBlock): string {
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

/** "✓ in range" / "3″ faster" / "not run" for a block. */
export function describeBlockResult(block: StepBlock): string {
  if (block.status === 'not_run') return t('Not done');
  if (block.partial) return describePartial(block);
  if (block.deviation == null) return '';
  const rounded = Math.round(block.deviation);
  if (rounded === 0) return t('✓ in range');
  if (block.targetUnit === 'hr') return rounded > 0 ? t('{count} bpm above', { count: rounded }) : t('{count} bpm below', { count: Math.abs(rounded) });
  return rounded < 0 ? t('{seconds}″ faster', { seconds: Math.abs(rounded) }) : t('{seconds}″ slower', { seconds: rounded });
}

const MARK_CLASS: Record<'good' | 'partial' | 'bad', string> = {
  good: 'bg-[var(--g-good-soft)] text-[#0d2a1c] border-transparent',
  partial: 'bg-[rgba(245,199,107,0.12)] text-[var(--g-warning)] border-[rgba(245,199,107,0.55)]',
  bad: 'bg-[var(--g-bad)] text-[#2a0d06] border-transparent',
};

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
  const [hovered, setHovered] = useState<number | null>(null);
  // The fill grows from the baseline when the screen opens (CSS transition; reduced motion shows it ready).
  const [grown, setGrown] = useState(false);
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => setGrown(true));
    return () => window.cancelAnimationFrame(frame);
  }, []);

  const shownIndex = hovered ?? selected;
  const shown = blocks.find((block) => block.stepIndex === shownIndex) ?? null;
  const gap = blocks.length > 24 ? 2 : 3;

  const workCount = blocks.filter((block) => block.kind === 'work').length;
  const numberEvery = Math.max(1, Math.ceil(workCount / 12));
  const anyPartial = blocks.some((block) => block.partial);

  return (
    <div className="flex min-w-0 flex-col gap-2" data-testid="execution-profile">
      <p className="m-0 flex items-center gap-2 t-small text-g-text-2" data-testid="execution-hint">
        <span aria-hidden="true" className="grid size-5 flex-none place-content-center rounded-full border-[1.5px] border-g-accent t-caption font-bold leading-none text-g-accent">i</span>
        {t('Tap a block to see its data')}
      </p>
      <div className="flex w-full min-w-0 items-end" style={{ height: BAR_HEIGHT, gap }} role="group" aria-label={t('Plan vs execution by segment')}>
        {blocks.map((block, index) => {
          const color = blockColor(block);
          const plan = planHeight(block);
          const fill = fillHeight(block);
          const mark = blockMark(block);
          const active = block.stepIndex === shownIndex;
          const target = formatBlockTarget(block);
          const actual = block.targetUnit === 'hr' ? (block.avgHr != null ? `${Math.round(block.avgHr)} ${t('bpm')}` : '') : paceClock(block.actualPaceSeconds);
          const label = [blockName(block), target ? t('target {target}', { target }) : '', actual && actual !== '—' ? t('actual {value}', { value: actual }) : '', describeBlockResult(block)].filter(Boolean).join(', ');
          return (
            <button
              key={block.key}
              type="button"
              aria-label={label}
              aria-pressed={block.stepIndex === selected}
              data-status={block.status}
              className={cn('relative h-full min-w-[4px] cursor-pointer border-0 bg-transparent p-0 outline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-g-accent', active && 'brightness-125')}
              style={{ flexGrow: Math.max(block.widthPercent, 0.5), flexBasis: 0 }}
              onClick={() => setSelected(block.stepIndex)}
              onPointerEnter={(event) => { if (event.pointerType === 'mouse') setHovered(block.stepIndex); }}
              onPointerLeave={(event) => { if (event.pointerType === 'mouse') setHovered(null); }}
            >
              {/* plan area (tint under the fill) */}
              <span aria-hidden="true" className="absolute inset-x-0 bottom-0 rounded-[7px]" style={{ height: plan, background: `color-mix(in srgb, ${color} 16%, transparent)` }} />
              {/* execution fill; a step done in part fills only its share, from the start side */}
              <span
                aria-hidden="true"
                className="absolute bottom-0 start-0 rounded-[7px] transition-[height] duration-500 ease-out motion-reduce:transition-none"
                style={{ height: grown ? fill : 0, width: block.partial && block.completionShare != null ? `${Math.max(8, Math.round(block.completionShare * 100))}%` : '100%', background: color, transitionDelay: `${Math.min(index * 30, 400)}ms`, opacity: active ? 1 : 0.92 }}
              />
              {/* plan outline, over the fill so the plan shows even where the run matched it */}
              <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 rounded-[7px] border-[1.5px] border-dashed" style={{ height: plan, borderColor: PLAN_OUTLINE }} />
              {mark ? (
                <span
                  aria-hidden="true"
                  className={cn('pointer-events-none absolute left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-md border px-1 t-caption font-bold leading-[16px] tabular-nums', MARK_CLASS[mark.tone])}
                  style={{ bottom: Math.max(fill, plan) + 4 }}
                >
                  {mark.glyph}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
      <div className="flex w-full min-w-0" style={{ gap }} aria-hidden="true" data-testid="execution-block-labels">
        {blocks.map((block) => {
          const text = blockShortLabel(block);
          const hideNumber = block.kind === 'work' && block.repNumber != null && (block.repNumber - 1) % numberEvery !== 0;
          return (
            <span
              key={block.key}
              className={cn('min-w-0 truncate text-center t-caption', block.stepIndex === shownIndex ? 'font-semibold text-g-text' : 'text-g-muted', block.kind === 'work' && 'g-num')}
              style={{ flexGrow: Math.max(block.widthPercent, 0.5), flexBasis: 0 }}
            >
              {hideNumber ? '' : text}
            </span>
          );
        })}
      </div>
      {hasRibbon ? (
        <div className="flex w-full min-w-0" style={{ height: 8, gap }} aria-hidden="true" data-testid="execution-hr-ribbon">
          {blocks.map((block) => {
            const zone = stats.get(block.stepIndex)?.zone;
            return <span key={block.key} className="rounded-full" style={{ flexGrow: Math.max(block.widthPercent, 0.5), flexBasis: 0, background: zone ? `var(--g-z${zone})` : 'var(--g-hair)' }} />;
          })}
        </div>
      ) : null}
      <ProfileKeys hasRibbon={hasRibbon} hasPartial={anyPartial} />
      {shown ? <SegmentPanel block={shown} stats={stats.get(shown.stepIndex)} /> : null}
    </div>
  );
}

function ProfileKeys({ hasRibbon, hasPartial }: { hasRibbon: boolean; hasPartial: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 t-caption text-g-muted" aria-hidden="true">
      <span className="inline-flex items-center gap-1.5"><i className="inline-block h-2.5 w-3.5 rounded-[3px] border-[1.5px] border-dashed" style={{ borderColor: PLAN_OUTLINE }} />{t('Plan')}</span>
      <span className="inline-flex items-center gap-1.5"><i className="inline-block h-2.5 w-3.5 rounded-[3px] bg-[var(--g-partial)]" />{t('Execution')}</span>
      <span className="inline-flex items-center gap-1.5"><i className="inline-block h-2.5 w-3.5 rounded-[3px] bg-[var(--g-good-soft)]" />{t('In range')}</span>
      {hasPartial ? <span className="inline-flex items-center gap-1.5"><i className={cn('inline-block h-2.5 w-3.5 rounded-[3px] border', MARK_CLASS.partial)} />{t('Partial')}</span> : null}
      {hasRibbon ? (
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-flex gap-[2px]">{[1, 2, 3, 4, 5].map((zone) => <i key={zone} className="inline-block h-2 w-1.5 rounded-sm" style={{ background: `var(--g-z${zone})` }} />)}</span>
          {t('Heart rate Z1–Z5')}
        </span>
      ) : null}
    </div>
  );
}

/** Details of the chosen segment, under the bar (never over the markers). */
function SegmentPanel({ block, stats }: { block: StepBlock; stats?: SegmentStreamStats }) {
  const target = formatBlockTarget(block);
  const actualPace = paceClock(block.actualPaceSeconds);
  const parts: Array<{ label: string; value: string }> = [];
  if (target) parts.push({ label: t('Target'), value: target });
  if (block.status !== 'not_run') {
    if (actualPace !== '—') parts.push({ label: t('Pace'), value: actualPace });
    if (block.actualDistanceKm != null) parts.push({ label: t('Distance'), value: `${formatDistanceValue(block.actualDistanceKm)} ${t('km')}` });
    if (block.actualTimeSeconds != null) parts.push({ label: t('Duration'), value: formatDuration(block.actualTimeSeconds) });
    const hr = stats?.avgHr ?? (block.avgHr != null ? Math.round(block.avgHr) : null);
    if (hr != null) parts.push({ label: t('HR'), value: stats?.maxHr != null ? t('{avg} · max {max}', { avg: hr, max: Math.round(stats.maxHr) }) : String(hr) });
    if (stats?.zone != null) parts.push({ label: t('Zone'), value: `Z${stats.zone}` });
    if (stats?.cadence != null) parts.push({ label: t('Cadence'), value: String(stats.cadence) });
  }
  const result = describeBlockResult(block);
  return (
    <div className="rounded-g-md border border-g-hair bg-[rgba(255,255,255,0.04)] px-3 py-2.5" aria-live="polite" data-testid="execution-segment-panel">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-base font-semibold text-g-text">{blockName(block)}</span>
        {result ? <span className={cn('t-small font-semibold', block.partial ? 'g-tone-partial' : block.status === 'in_range' ? 'g-tone-good' : block.status === 'big' || block.status === 'not_run' ? 'g-tone-bad' : 'g-tone-partial')}><bdi>{result}</bdi></span> : null}
      </div>
      {parts.length > 0 ? (
        <dl className="m-0 mt-1.5 grid grid-cols-3 gap-x-3 gap-y-1.5 sm:grid-cols-4">
          {parts.map((part) => (
            <div key={part.label} className="flex min-w-0 flex-col">
              <dt className="t-caption text-g-muted">{part.label}</dt>
              <dd className="m-0 g-num text-[15px] font-semibold text-g-text"><bdi dir="ltr">{part.value}</bdi></dd>
            </div>
          ))}
        </dl>
      ) : null}
    </div>
  );
}
