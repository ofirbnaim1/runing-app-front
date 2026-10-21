import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { WorkoutStep } from '../../api/planning-contracts';
import { cn } from '../ui/utils';
import { t, tn } from '../../i18n/i18n.ts';
import { describeSegment, segmentSummaryLine } from './segment-details';
import { formatDistance, formatDuration } from './workout-step-utils';
import { MAIN_REST_MIN_PX, MAIN_WORK_MIN_PX, STRIP_PX, buildStructureChapters, compactExtent, isRestSegment, layoutStructure } from './structure-motif';
import { formatPaceClock } from '../../utils/formatters';
import {
  formatApproxTotal,
  summarizeWorkoutStructure,
  type StructureSegment,
} from './builder-structure';

type WorkoutStructureBarProps = {
  segments: StructureSegment[];
  /** Bar height in px. */
  height?: number;
  className?: string;
  ariaLabel?: string;
  /** Lights the blocks of this step (a structureLinkKey), e.g. the line tapped in the step list. */
  linkedKey?: string | null;
  /** Called with the hovered / tapped block's link key, or null when its details close. */
  onLinkChange?: (linkKey: string | null) => void;
};

/** The entrance delay of block `index`: one after another, the whole bar within about 0.9 s. */
export function blockRiseDelay(index: number, count: number): number {
  return Math.round(Math.min(70, 900 / Math.max(count, 1)) * index);
}

/**
 * One block per step in the Home wave's language (`.g-step-fill`): amber and tall when hard, lilac at 40% when easy,
 * periwinkle at 18% for recovery; the blocks rise one after another when the bar appears.
 */
export function WorkoutStructureBar({ segments, height = 28, className, ariaLabel, linkedKey, onLinkChange }: WorkoutStructureBarProps) {
  if (segments.length === 0) {
    return (
      <div
        className={cn('w-full rounded-lg border border-dashed border-g-hair', className)}
        style={{ height }}
        role="img"
        aria-label={ariaLabel ?? t('No steps yet')}
      />
    );
  }

  const hardCount = segments.filter((segment) => segment.intensity === 'hard').length;
  const label = ariaLabel ?? t('Workout structure: {steps} steps, {hard} hard', { steps: segments.length, hard: hardCount });
  return <InteractiveStructureBar segments={segments} height={height} className={className} label={label} linkedKey={linkedKey ?? null} onLinkChange={onLinkChange} />;
}

const TOOLTIP_HALF_WIDTH = 104;
/** Pace and length are written inside a block only when the bar is tall enough and the block this wide. */
const LABEL_MIN_HEIGHT = 44;
const LABEL_MIN_WIDTH = 32;
// Rough width of a 12px ruler label, to tell when a set's description no longer fits under it.
const RULER_CHAR_PX = 6.6;

/** The bar's width in px once mounted (0 on the server and before the first measure). */
function useElementWidth(ref: { current: HTMLElement | null }) {
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const element = ref.current;
    if (!element) return undefined;
    setWidth(element.getBoundingClientRect().width);
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver((entries) => setWidth(entries[0]?.contentRect.width ?? 0));
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return width;
}

/**
 * The bar with details on hover (mouse) and tap (touch): the block's step, distance or time, target and
 * repetition. Tap again, tap elsewhere or press Escape to close. Blocks are buttons, so the keyboard reaches them.
 * A set of two or more repetitions is drawn once inside a capsule (the motif). The main set is the focus: warm-up,
 * cool-down and short easy steps are slivers, the main set takes at least 60% of the width and the ruler names it.
 */
function InteractiveStructureBar({ segments, height, className, label, linkedKey, onLinkChange }: { segments: StructureSegment[]; height: number; className?: string; label: string; linkedKey: string | null; onLinkChange?: (linkKey: string | null) => void }) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const [active, setActive] = useState<{ key: string; center: number } | null>(null);
  const [pinned, setPinned] = useState(false);
  const width = useElementWidth(wrapRef);

  const show = (key: string, element: HTMLElement) => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const box = element.getBoundingClientRect();
    const wrapBox = wrap.getBoundingClientRect();
    const half = Math.min(TOOLTIP_HALF_WIDTH, wrapBox.width / 2);
    const center = Math.min(Math.max(box.left + box.width / 2 - wrapBox.left, half), Math.max(wrapBox.width - half, half));
    setActive({ key, center });
  };

  useEffect(() => {
    if (!active) return undefined;
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent && event.key !== 'Escape') return;
      if (event.type === 'pointerdown' && wrapRef.current?.contains(event.target as Node)) return;
      setActive(null);
      setPinned(false);
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', close);
    };
  }, [active]);

  const items = layoutStructure(segments);
  const chapters = buildStructureChapters(segments);
  const drawn = items.flatMap((item) => (item.kind === 'motif' ? item.steps.map((step) => step.segment) : [item.segment]));
  const blockCount = drawn.length;
  const compact = height < LABEL_MIN_HEIGHT;
  // Every item is one chapter (a step outside the sets, or a set): the chapter says whether it is a sliver and how far it grows.
  const plan = new Map(chapters.map((chapter) => [chapter.key, chapter]));
  const stripPx = compact ? Math.round(STRIP_PX * 0.6) : STRIP_PX;
  const isStrip = (key: string) => plan.get(key)?.strip === true;
  const growOf = (key: string, weight: number) => plan.get(key)?.grow ?? Math.max(weight, 1);
  const flexOf = (key: string, weight: number): CSSProperties => (isStrip(key) ? { flex: `0 0 ${stripPx}px` } : { flexGrow: growOf(key, weight), flexBasis: 0 });
  const gapPx = blockCount > 24 ? 2 : 3;
  const gapClass = gapPx === 2 ? 'gap-[2px]' : 'gap-[3px]';
  const stripCount = items.filter((item) => isStrip(item.key)).length;
  const totalGrow = items.reduce((total, item) => total + (isStrip(item.key) ? 0 : growOf(item.key, item.weight)), 0) || 1;
  const growWidth = Math.max(width - stripCount * stripPx - gapPx * (items.length - 1), 0);
  // Paces sit in one row above the chart; a block only holds its length.
  const withPaces = !compact && drawn.some((segment) => Boolean(segment.paceSecondsPerKm));
  // A set too narrow for its description hangs it on a second ruler line, off a short leader, toward the chart's middle.
  let chapterStart = 0;
  const ruler = chapters.map((chapter) => {
    const px = chapter.strip ? stripPx : (growWidth * chapter.grow) / totalGrow;
    const centre = width > 0 ? (chapterStart + px / 2) / width : 0.5;
    chapterStart += px + gapPx;
    const drop = width > 0 && Boolean(chapter.label) && chapter.label.length * RULER_CHAR_PX + 8 > px;
    return { chapter, drop, anchor: centre < 0.5 ? 'start' : 'end' };
  });

  const activeSegment = active ? drawn.find((segment) => segment.key === active.key) : undefined;
  const details = activeSegment ? describeSegment(activeSegment) : null;

  // Tell the step list which step is open here, only when that changes (not on mount).
  const activeLink = activeSegment?.linkKey ?? null;
  const onLinkChangeRef = useRef(onLinkChange);
  onLinkChangeRef.current = onLinkChange;
  const reportedLink = useRef<string | null>(null);
  useEffect(() => {
    if (reportedLink.current === activeLink) return;
    reportedLink.current = activeLink;
    onLinkChangeRef.current?.(activeLink);
  }, [activeLink]);

  let blockIndex = 0;
  const block = (segment: StructureSegment, widthPx: number, heightPercent?: number, inMotif = false, minPx = 0) => {
    const index = blockIndex;
    blockIndex += 1;
    const pace = segment.paceSecondsPerKm ? formatPaceClock(segment.paceSecondsPerKm) : '';
    const extent = compactExtent(segment);
    const strip = !inMotif && isStrip(segment.key);
    const roomy = !compact && !strip && Math.max(widthPx, minPx) >= LABEL_MIN_WIDTH;
    return (
      <button
        key={segment.key}
        type="button"
        aria-label={segmentSummaryLine(describeSegment(segment))}
        data-intensity={segment.intensity}
        data-linked={linkedKey && segment.linkKey === linkedKey ? 'true' : undefined}
        data-strip={strip ? 'true' : undefined}
        className={cn('g-structure-block relative flex min-w-[4px] cursor-pointer items-end rounded-[7px] border-0 bg-transparent p-0 outline-offset-2 transition-[filter] hover:brightness-125 focus-visible:outline focus-visible:outline-2 focus-visible:outline-g-accent', active?.key === segment.key && 'brightness-125')}
        style={inMotif ? { flexGrow: Math.max(segment.weight, 1), flexBasis: 0, ...(minPx ? { minWidth: minPx } : {}) } : flexOf(segment.key, segment.weight)}
        onPointerEnter={(event) => { if (event.pointerType === 'mouse' && !pinned) show(segment.key, event.currentTarget); }}
        onPointerLeave={(event) => { if (event.pointerType === 'mouse' && !pinned) setActive(null); }}
        onFocus={(event) => show(segment.key, event.currentTarget)}
        onBlur={() => { if (!pinned) setActive(null); }}
        onClick={(event) => {
          // A tap pins the details; a second tap on the same block closes them.
          if (pinned && active?.key === segment.key) {
            setActive(null);
            setPinned(false);
            return;
          }
          setPinned(true);
          show(segment.key, event.currentTarget);
        }}
      >
        <span aria-hidden="true" className="g-step-fill" data-intensity={segment.intensity} style={{ '--d': `${blockRiseDelay(index, blockCount)}ms`, ...(heightPercent ? { height: `${heightPercent}%` } : {}) } as CSSProperties} />
        {roomy && extent ? <span aria-hidden="true" className="g-step-label" data-intensity={segment.intensity}>{extent}</span> : null}
        {roomy && pace ? (
          <span aria-hidden="true" className="g-step-pace" data-intensity={segment.intensity} data-in-motif={inMotif ? 'true' : undefined}>{pace}</span>
        ) : null}
      </button>
    );
  };

  return (
    <div ref={wrapRef} className={cn('relative w-full min-w-0', withPaces && 'pt-6', className)} data-testid="structure-bar">
      <div className={cn('flex w-full min-w-0', gapClass)} style={{ height }} role="group" aria-label={label}>
        {items.map((item) => {
          const itemWidth = isStrip(item.key) ? stripPx : (growWidth * growOf(item.key, item.weight)) / totalGrow;
          if (item.kind === 'step') return block(item.segment, itemWidth);
          const repetitionWeight = item.steps.reduce((total, step) => total + Math.max(step.segment.weight, 1), 0) || 1;
          const main = plan.get(item.key)?.main === true;
          // The main set keeps every step readable: a work step wide enough for its pace, a rest still visible.
          const minOf = (segment: StructureSegment) => (main && !compact ? (isRestSegment(segment) ? MAIN_REST_MIN_PX : MAIN_WORK_MIN_PX) : 0);
          return (
            <div
              key={item.key}
              className="g-motif"
              data-compact={compact ? 'true' : undefined}
              data-main={main ? 'true' : undefined}
              style={flexOf(item.key, item.weight)}
              role="group"
              aria-label={tn(item.repeats, '{count} repetition', '{count} repetitions')}
            >
              {item.steps.map((step) => block(step.segment, (itemWidth * Math.max(step.segment.weight, 1)) / repetitionWeight, step.heightPercent, true, minOf(step.segment)))}
            </div>
          );
        })}
      </div>
      {chapters.length > 0 ? (
        <div className={cn('g-structure-ruler mt-1.5 flex w-full min-w-0', gapClass)} data-two-lines={ruler.some((entry) => entry.drop) ? 'true' : undefined} data-testid="structure-ruler">
          {ruler.map(({ chapter, drop, anchor }) => (
            <span key={chapter.key} data-main={chapter.main ? 'true' : undefined} data-strip={chapter.strip ? 'true' : undefined} data-drop={drop ? 'true' : undefined} title={[chapter.label, chapter.rests].filter(Boolean).join(' · ') || undefined} style={flexOf(chapter.key, chapter.weight)}>
              {drop ? <span className="g-ruler-drop" data-anchor={anchor}>{chapter.label}</span> : chapter.label}
              {chapter.rests && !compact && !drop ? <span className="g-ruler-rests">{chapter.rests}</span> : null}
            </span>
          ))}
        </div>
      ) : null}
      {active && details ? (
        <div
          role="status"
          data-testid="structure-tooltip"
          className="pointer-events-none absolute bottom-full z-40 mb-2 w-max max-w-[13rem] -translate-x-1/2 rounded-g-md border border-g-hair bg-g-bg px-3 py-2 text-start shadow-lg"
          style={{ left: active.center }}
        >
          <span className="block text-sm font-semibold text-g-text">{details.title}</span>
          {details.extent ? <span className="g-num block text-sm text-g-text-2">{details.extent}</span> : null}
          {details.target ? <span className="g-num block text-sm text-g-text-2">{details.target}</span> : null}
          {details.repetition ? <span className="g-small block text-g-muted">{details.repetition}</span> : null}
        </div>
      ) : null}
    </div>
  );
}

/** Structure bar for a step list (used on library and planned-workout cards). */
export function StepsStructureBar({ steps, height, className }: { steps: WorkoutStep[]; height?: number; className?: string }) {
  const summary = summarizeWorkoutStructure(steps);
  return <WorkoutStructureBar segments={summary.segments} height={height} className={className} />;
}

/** "11.0 km · 54:00 · 8 steps" meta line for a step list; empty parts are skipped, partial totals get "≈". */
export function formatWorkoutMeta(steps: WorkoutStep[], options: { withSteps?: boolean } = {}): string {
  const summary = summarizeWorkoutStructure(steps);
  const parts: string[] = [];
  if (summary.totalMeters > 0) parts.push(formatApproxTotal(formatDistance(summary.totalMeters), summary.distancePartial));
  if (summary.totalSeconds > 0) parts.push(formatApproxTotal(formatDuration(summary.totalSeconds), summary.timePartial));
  if (options.withSteps !== false) parts.push(tn(summary.stepCount, '{count} step', '{count} steps'));
  return parts.join(' · ');
}

function SummaryStat({ label, value, unit, approximate = false }: { label: string; value: string; unit?: string; approximate?: boolean }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <span className="g-label">{label}</span>
      <span className="g-num text-[22px] font-normal leading-tight text-g-text" data-approximate={approximate ? 'true' : undefined}>
        {formatApproxTotal(value, approximate)}
        {unit ? <span className="g-unit ms-1">{unit}</span> : null}
      </span>
    </div>
  );
}

type WorkoutSummaryPanelProps = {
  steps: WorkoutStep[];
  /** Extra content under the stats, e.g. the notes field. */
  children?: ReactNode;
  className?: string;
};

/** Builder "Summary" card: structure bar, planned distance / time, executed steps and hard share. */
export function WorkoutSummaryPanel({ steps, children, className }: WorkoutSummaryPanelProps) {
  const summary = summarizeWorkoutStructure(steps);
  return (
    <section className={cn('g-card g-glass flex min-w-0 flex-col gap-4 p-[18px] lg:p-[22px]', className)} aria-label={t('Workout summary')}>
      <span className="g-label">{t('Summary')}</span>
      <WorkoutStructureBar segments={summary.segments} height={30} />
      <div className="grid grid-cols-2 gap-3">
        <SummaryStat
          label={t('Distance')}
          value={summary.totalMeters > 0 ? (summary.totalMeters / 1000).toFixed(1) : '—'}
          unit={summary.totalMeters > 0 ? t('km') : undefined}
          approximate={summary.distancePartial}
        />
        <SummaryStat label={t('Est. time')} value={formatDuration(summary.totalSeconds)} approximate={summary.timePartial} />
        <SummaryStat label={t('Steps')} value={String(summary.stepCount)} />
        <SummaryStat label={t('Hard')} value={String(summary.hardSharePercent)} unit="%" />
      </div>
      {children}
      <p className="g-small g-muted m-0">
        {summary.distancePartial || summary.timePartial
          ? `${t('≈ means some steps have no pace yet, so they are left out of that total.')} `
          : ''}
        {t("Totals use fixed distances and paces only. VDOT targets resolve to each athlete's training pace when scheduled.")}
      </p>
    </section>
  );
}

type PlanningNoticeProps = {
  tone: 'success' | 'error' | 'info';
  children: ReactNode;
  className?: string;
};

/** Inline status message (success / error / info) in Glass tones. */
export function PlanningNotice({ tone, children, className }: PlanningNoticeProps) {
  const toneClass =
    tone === 'error'
      ? 'border-missed/40 bg-missed/10 text-[#FFB4A3]'
      : tone === 'success'
        ? 'border-actual/35 bg-actual/10 text-g-text'
        : 'border-g-hair bg-white/[0.03] text-g-text-2';
  return (
    <div
      className={cn('rounded-g-md border px-4 py-3 text-sm break-words', toneClass, className)}
      role={tone === 'error' ? 'alert' : 'status'}
    >
      {children}
    </div>
  );
}
