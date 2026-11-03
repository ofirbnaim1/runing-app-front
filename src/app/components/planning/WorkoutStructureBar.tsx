import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { WorkoutStep } from '../../api/planning-contracts';
import { cn } from '../ui/utils';
import { t, tn } from '../../i18n/i18n.ts';
import { describeSegment, segmentSummaryLine } from './segment-details';
import { formatDuration } from './workout-step-utils';
import { nominalWorkoutMeters } from './workout-code';
import { StructureStrip } from '../coach-board/StructureStrip';
import { MAIN_REST_MIN_PX, MAIN_STEP_MIN_PX, MAIN_WORK_MIN_PX, STRIP_PX, abbreviateChapter, buildStructureChapters, compactExtent, isRestSegment, layoutStructure, type StructureChapter } from './structure-motif';
import { formatPaceClock, formatPlannedDistance } from '../../utils/formatters';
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
  /** Blocks are plain marks (spans), for a bar inside a card that is itself a button. */
  still?: boolean;
};

/** The entrance delay of block `index`: one after another, the whole bar within about 0.9 s. */
export function blockRiseDelay(index: number, count: number): number {
  return Math.round(Math.min(70, 900 / Math.max(count, 1)) * index);
}

/**
 * One block per step in the Home wave's language (`.g-step-fill`): amber and tall when hard, lilac at 40% when easy,
 * periwinkle at 18% for recovery; the blocks rise one after another when the bar appears.
 */
export function WorkoutStructureBar({ segments, height = 28, className, ariaLabel, linkedKey, onLinkChange, still = false }: WorkoutStructureBarProps) {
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
  return <InteractiveStructureBar segments={segments} height={height} className={className} label={label} linkedKey={linkedKey ?? null} onLinkChange={onLinkChange} still={still} />;
}

const TOOLTIP_HALF_WIDTH = 104;
/** Pace and length are written inside a block only when the bar is tall enough and the block this wide. */
const LABEL_MIN_HEIGHT = 44;
const LABEL_MIN_WIDTH = 32;
// Rough width of a 12px ruler label, to tell when a set's description no longer fits under it.
const RULER_CHAR_PX = 6.6;

// The main part's paces from its slowest to its fastest step, milky gold to warm peach; one shared pace in between.
const PACE_TONE_SLOW = [241, 219, 166];
const PACE_TONE_FAST = [255, 173, 114];
const PACE_TONE_EVEN = 'rgb(255, 190, 125)';

/** The colour of a main-part pace label: `share` 0 for the slowest step, 1 for the fastest; null when all are equal. */
export function paceTone(share: number | null): string {
  if (share == null) return PACE_TONE_EVEN;
  const mix = PACE_TONE_SLOW.map((slow, index) => Math.round(slow + (PACE_TONE_FAST[index] - slow) * Math.min(Math.max(share, 0), 1)));
  return `rgb(${mix.join(', ')})`;
}

/** The bar's width in px once mounted (0 on the server and before the first measure). */
export function useElementWidth(ref: { current: HTMLElement | null }) {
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
 * cool-down and short easy steps are slivers, the main set takes at least 60% of the width. Three fixed floors: the
 * target pace above the chart, nothing inside a block, and a ruler under it with each chapter's name and length.
 */
function InteractiveStructureBar({ segments, height, className, label, linkedKey, onLinkChange, still }: { segments: StructureSegment[]; height: number; className?: string; label: string; linkedKey: string | null; onLinkChange?: (linkKey: string | null) => void; still: boolean }) {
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
  // Every item belongs to one chapter (a step outside the sets, a set, or a step of a main part without a set): the
  // chapter says whether it is a sliver and how far it grows; a main part's steps share its growth by their length.
  const plan = new Map<string, StructureChapter>();
  for (const chapter of chapters) for (const member of chapter.members) plan.set(member, chapter);
  const runOf = (key: string) => {
    const chapter = plan.get(key);
    return chapter && chapter.members.length > 1 ? chapter : undefined;
  };
  const stripPx = compact ? Math.round(STRIP_PX * 0.6) : STRIP_PX;
  const isStrip = (key: string) => plan.get(key)?.strip === true;
  const growOf = (key: string, weight: number) => {
    const chapter = plan.get(key);
    if (!chapter) return Math.max(weight, 1);
    return chapter.members.length > 1 ? Math.max((chapter.grow * weight) / Math.max(chapter.weight, 1), 1) : chapter.grow;
  };
  const gapPx = blockCount > 24 ? 2 : 3;
  const runMinPx = (key: string) => (!compact && runOf(key)?.main ? MAIN_STEP_MIN_PX : 0);
  const flexOf = (key: string, weight: number): CSSProperties => {
    if (isStrip(key)) return { flex: `0 0 ${stripPx}px` };
    const minPx = runMinPx(key);
    return { flexGrow: growOf(key, weight), flexBasis: 0, ...(minPx ? { minWidth: minPx } : {}) };
  };
  const chapterFlex = (chapter: StructureChapter): CSSProperties => {
    if (chapter.members.length === 1) return flexOf(chapter.key, chapter.weight);
    const minPx = !compact && chapter.main ? chapter.members.length * MAIN_STEP_MIN_PX + gapPx * (chapter.members.length - 1) : 0;
    return { flexGrow: chapter.grow, flexBasis: 0, ...(minPx ? { minWidth: minPx } : {}) };
  };
  const gapClass = gapPx === 2 ? 'gap-[2px]' : 'gap-[3px]';
  const stripCount = items.filter((item) => isStrip(item.key)).length;
  const totalGrow = items.reduce((total, item) => total + (isStrip(item.key) ? 0 : growOf(item.key, item.weight)), 0) || 1;
  const growWidth = Math.max(width - stripCount * stripPx - gapPx * (items.length - 1), 0);
  // Paces sit in one row above the chart; the blocks themselves stay clean. A rest has no pace label (it would overlap its rep).
  const withPaces = !compact && drawn.some((segment) => Boolean(segment.paceSecondsPerKm));
  // The main part's paces are coloured from milky (its slowest step) to peach (its fastest).
  const mainChapter = chapters.find((chapter) => chapter.main);
  const mainItem = mainChapter ? items.find((item) => item.key === mainChapter.key) : undefined;
  const mainSegments = mainChapter
    ? mainItem?.kind === 'motif' ? mainItem.steps.map((step) => step.segment) : drawn.filter((segment) => plan.get(segment.key) === mainChapter)
    : [];
  const mainPaces = mainSegments.filter((segment) => !isRestSegment(segment) && segment.paceSecondsPerKm).map((segment) => segment.paceSecondsPerKm as number);
  const mainFastest = Math.min(...mainPaces);
  const mainSlowest = Math.max(...mainPaces);
  const toneOf = (segment: StructureSegment) => {
    if (!mainSegments.includes(segment) || isRestSegment(segment) || !segment.paceSecondsPerKm) return undefined;
    return paceTone(mainSlowest > mainFastest ? (mainSlowest - segment.paceSecondsPerKm) / (mainSlowest - mainFastest) : null);
  };
  // Under the main part, one length per block ("20′ 20′ 15′" or a round's "2′ 1′ 1′ 1′"), lined up with the blocks.
  const mainLengths = mainChapter && !compact
    ? mainSegments.map((segment) => ({
      key: segment.key,
      text: compactExtent(segment),
      style: {
        flexGrow: Math.max(segment.weight, 1),
        flexBasis: 0,
        minWidth: mainItem?.kind === 'motif' ? (isRestSegment(segment) ? MAIN_REST_MIN_PX : MAIN_WORK_MIN_PX) : MAIN_STEP_MIN_PX,
      } as CSSProperties,
    }))
    : [];
  // A sliver's name is in its title only; a chapter too narrow for its name shortens it ("Warm." / "חימ׳").
  const ruler = chapters.map((chapter) => {
    const room = chapter.strip ? stripPx : (growWidth * chapter.grow) / totalGrow;
    const narrow = width > 0 && chapter.label.length * RULER_CHAR_PX + 8 > room;
    return { chapter, name: chapter.strip ? '' : narrow ? abbreviateChapter(chapter.label) : chapter.label };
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
    const strip = !inMotif && isStrip(segment.key);
    const roomy = !compact && !strip && Math.max(widthPx, minPx, runMinPx(segment.key)) >= LABEL_MIN_WIDTH;
    const height = heightPercent ?? runOf(segment.key)?.heights?.[segment.key];
    const tone = toneOf(segment);
    const fill = (
      <>
        <span aria-hidden="true" className="g-step-fill" data-intensity={segment.intensity} style={{ '--d': `${blockRiseDelay(index, blockCount)}ms`, ...(height ? { height: `${height}%` } : {}) } as CSSProperties} />
        {roomy && pace && !isRestSegment(segment) ? (
          <span aria-hidden="true" className="g-step-pace" data-intensity={segment.intensity} data-in-motif={inMotif ? 'true' : undefined} data-main={tone ? 'true' : undefined} style={tone ? { color: tone } : undefined}>{pace}</span>
        ) : null}
      </>
    );
    const style = inMotif ? { flexGrow: Math.max(segment.weight, 1), flexBasis: 0, ...(minPx ? { minWidth: minPx } : {}) } : flexOf(segment.key, segment.weight);
    if (still) {
      return (
        <span key={segment.key} data-intensity={segment.intensity} data-strip={strip ? 'true' : undefined} className="g-structure-block relative flex min-w-[4px] items-end rounded-[7px]" style={style}>
          {fill}
        </span>
      );
    }
    return (
      <button
        key={segment.key}
        type="button"
        aria-label={segmentSummaryLine(describeSegment(segment))}
        data-intensity={segment.intensity}
        data-linked={linkedKey && segment.linkKey === linkedKey ? 'true' : undefined}
        data-strip={strip ? 'true' : undefined}
        className={cn('g-structure-block relative flex min-w-[4px] cursor-pointer items-end rounded-[7px] border-0 bg-transparent p-0 outline-offset-2 transition-[filter] hover:brightness-125 focus-visible:outline focus-visible:outline-2 focus-visible:outline-g-accent', active?.key === segment.key && 'brightness-125')}
        style={style}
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
        {fill}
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
        <div className={cn('g-structure-ruler mt-1.5 flex w-full min-w-0', gapClass)} data-testid="structure-ruler">
          {ruler.map(({ chapter, name }) => (
            <span key={chapter.key} data-main={chapter.main ? 'true' : undefined} data-strip={chapter.strip ? 'true' : undefined} data-lengths={chapter.main && mainLengths.some((length) => length.text) ? 'true' : undefined} title={[chapter.label, chapter.detail].filter(Boolean).join(' · ') || undefined} style={chapterFlex(chapter)}>
              {chapter.main && mainLengths.some((length) => length.text) ? (
                <span className={cn('g-ruler-lengths', gapClass, mainItem?.kind === 'motif' && 'px-1')} data-testid="structure-lengths">
                  {mainLengths.map((length) => <span key={length.key} className="g-num" dir="ltr" style={length.style}>{length.text}</span>)}
                </span>
              ) : null}
              <span className="g-ruler-name">{name}</span>
              <span className="g-ruler-detail">{(chapter.strip ? '' : chapter.detail) || ' '}</span>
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
export function StepsStructureBar({ steps, height, className, still }: { steps: WorkoutStep[]; height?: number; className?: string; still?: boolean }) {
  const summary = summarizeWorkoutStructure(steps);
  return <WorkoutStructureBar segments={summary.segments} height={height} className={className} still={still} />;
}

/** "11.0 km · 54:00 · 8 steps" meta line for a step list; empty parts are skipped, partial totals get "≈". */
export function formatWorkoutMeta(steps: WorkoutStep[], options: { withSteps?: boolean } = {}): string {
  const summary = summarizeWorkoutStructure(steps);
  const parts: string[] = [];
  // One decimal, like the workout code's total, so the code and the meta line never disagree.
  if (summary.totalMeters > 0) parts.push(formatApproxTotal(formatPlannedDistance(summary.totalMeters / 1000), summary.distancePartial));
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
  // Distance matches the workout code: timed steps count at an estimated pace.
  const meters = nominalWorkoutMeters(steps);
  const estimated = summary.distancePartial || Math.round(meters) !== Math.round(summary.totalMeters);
  return (
    <section className={cn('g-card g-glass flex min-w-0 flex-col gap-4 p-[18px] lg:p-[22px]', className)} aria-label={t('Workout summary')}>
      <span className="g-label">{t('Summary')}</span>
      <StructureStrip steps={steps} />
      <div className="grid grid-cols-2 gap-3">
        <SummaryStat
          label={t('Distance')}
          value={meters > 0 ? (meters / 1000).toFixed(1) : '—'}
          unit={meters > 0 ? t('km') : undefined}
          approximate={estimated}
        />
        <SummaryStat label={t('Est. time')} value={formatDuration(summary.totalSeconds)} approximate={summary.timePartial} />
        <SummaryStat label={t('Steps')} value={String(summary.stepCount)} />
        <SummaryStat label={t('Hard')} value={String(summary.hardSharePercent)} unit="%" />
      </div>
      {children}
      <p className="g-small g-muted m-0">
        {estimated ? `${t('Timed steps count in the distance at an estimated pace, as in the workout code.')} ` : ''}
        {summary.timePartial ? `${t('≈ means some steps have no pace yet, so they are left out of that total.')} ` : ''}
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
