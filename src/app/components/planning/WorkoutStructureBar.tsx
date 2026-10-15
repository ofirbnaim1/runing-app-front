import type { ReactNode } from 'react';
import type { WorkoutStep } from '../../api/planning-contracts';
import { cn } from '../ui/utils';
import { t, tk, tn } from '../../i18n/i18n.ts';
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

const INTENSITY_LABEL: Record<StepIntensity, string> = {
  recovery: tk('Warm-up, recovery and cool-down'),
  easy: tk('Easy running'),
  hard: tk('Hard running'),
};

type WorkoutStructureBarProps = {
  segments: StructureSegment[];
  /** Bar height in px. */
  height?: number;
  className?: string;
  ariaLabel?: string;
};

/** Coloured blocks, one per executed step (periwinkle = recovery, violet = easy, amber = hard). */
export function WorkoutStructureBar({ segments, height = 22, className, ariaLabel }: WorkoutStructureBarProps) {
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
  return (
    <div className={cn('flex w-full min-w-0 gap-[3px] overflow-hidden', className)} style={{ height }} role="img" aria-label={label}>
      {segments.map((segment) => (
        <span
          key={segment.key}
          title={t(INTENSITY_LABEL[segment.intensity])}
          className="block min-w-[4px] rounded-[7px]"
          style={{ flexGrow: Math.max(segment.weight, 1), flexBasis: 0, background: SEGMENT_BACKGROUND[segment.intensity] }}
        />
      ))}
    </div>
  );
}

/** Structure bar for a step list (used on library and planned-workout cards). */
export function StepsStructureBar({ steps, height, className }: { steps: WorkoutStep[]; height?: number; className?: string }) {
  const summary = summarizeWorkoutStructure(steps);
  return <WorkoutStructureBar segments={summary.segments} height={height} className={className} />;
}

/** "11.0 km · 54:00 · 8 steps" meta line for a step list; empty parts are skipped, partial totals get "≈". */
export function formatWorkoutMeta(steps: WorkoutStep[]): string {
  const summary = summarizeWorkoutStructure(steps);
  const parts: string[] = [];
  if (summary.totalMeters > 0) parts.push(formatApproxTotal(formatDistance(summary.totalMeters), summary.distancePartial));
  if (summary.totalSeconds > 0) parts.push(formatApproxTotal(formatDuration(summary.totalSeconds), summary.timePartial));
  parts.push(tn(summary.stepCount, '{count} step', '{count} steps'));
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
