import type { ReactNode } from 'react';
import type { WorkoutStep } from '../../api/planning-contracts';
import { cn } from '../ui/utils';
import { t, tn } from '../../i18n/i18n.ts';
import { formatDuration } from './workout-step-utils';
import { nominalWorkoutMeters } from './workout-code';
import { StructureStrip } from '../coach-board/StructureStrip';
import { formatPlannedDistance } from '../../utils/formatters';
import { formatApproxTotal, summarizeWorkoutStructure } from './builder-structure';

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
