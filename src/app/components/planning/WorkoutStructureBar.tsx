import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { WorkoutStep } from '../../api/planning-contracts';
import { cn } from '../ui/utils';
import { t, tn } from '../../i18n/i18n.ts';
import { describeSegment, segmentSummaryLine } from './segment-details';
import { formatDistance, formatDuration } from './workout-step-utils';
import {
  formatApproxTotal,
  summarizeWorkoutStructure,
  type StepIntensity,
  type StructureSegment,
} from './builder-structure';

const SEGMENT_BACKGROUND: Record<StepIntensity, string> = {
  recovery: 'rgba(147, 164, 255, 0.30)',
  easy: 'var(--g-z2)',
  hard: 'var(--g-partial)',
};

type WorkoutStructureBarProps = {
  segments: StructureSegment[];
  /** Bar height in px. */
  height?: number;
  className?: string;
  ariaLabel?: string;
  /** Profile look: blocks sit on a baseline and are taller the harder the step (hard 100%, easy 62%, recovery 38%). */
  profile?: boolean;
};

const PROFILE_HEIGHT: Record<StepIntensity, string> = { hard: '100%', easy: '62%', recovery: '38%' };

/** Coloured blocks, one per executed step (periwinkle = recovery, violet = easy, amber = hard). */
export function WorkoutStructureBar({ segments, height = 22, className, ariaLabel, profile = false }: WorkoutStructureBarProps) {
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
  return <InteractiveStructureBar segments={segments} height={height} className={className} label={label} profile={profile} />;
}

const TOOLTIP_HALF_WIDTH = 104;

/**
 * The bar with details on hover (mouse) and tap (touch): the block's step, distance or time, target and
 * repetition. Tap again, tap elsewhere or press Escape to close. Blocks are buttons, so the keyboard reaches them.
 */
function InteractiveStructureBar({ segments, height, className, label, profile }: { segments: StructureSegment[]; height: number; className?: string; label: string; profile: boolean }) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const [active, setActive] = useState<{ key: string; center: number } | null>(null);
  const [pinned, setPinned] = useState(false);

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

  const activeSegment = active ? segments.find((segment) => segment.key === active.key) : undefined;
  const details = activeSegment ? describeSegment(activeSegment) : null;

  return (
    <div ref={wrapRef} className={cn('relative w-full min-w-0', className)} data-testid="structure-bar">
      <div className={cn('flex w-full min-w-0', segments.length > 24 ? 'gap-[2px]' : 'gap-[3px]')} style={{ height }} role="group" aria-label={label} data-profile={profile ? 'true' : undefined}>
        {segments.map((segment) => (
          <button
            key={segment.key}
            type="button"
            aria-label={segmentSummaryLine(describeSegment(segment))}
            data-intensity={segment.intensity}
            className={cn('flex min-w-[4px] cursor-pointer items-end rounded-[7px] border-0 bg-transparent p-0 outline-offset-2 transition-[filter] hover:brightness-125 focus-visible:outline focus-visible:outline-2 focus-visible:outline-g-accent', active?.key === segment.key && 'brightness-125')}
            style={{ flexGrow: Math.max(segment.weight, 1), flexBasis: 0 }}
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
            <span aria-hidden="true" className="block w-full rounded-[7px]" style={{ height: profile ? PROFILE_HEIGHT[segment.intensity] : '100%', background: SEGMENT_BACKGROUND[segment.intensity] }} />
          </button>
        ))}
      </div>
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
export function StepsStructureBar({ steps, height, className, profile }: { steps: WorkoutStep[]; height?: number; className?: string; profile?: boolean }) {
  const summary = summarizeWorkoutStructure(steps);
  return <WorkoutStructureBar segments={summary.segments} height={height} className={className} profile={profile} />;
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
