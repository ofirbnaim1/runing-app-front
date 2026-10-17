import { ChevronDown, ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';
import type { ResolvedWorkoutStep, WorkoutStep } from '../../api/planning-contracts';
import { t } from '../../i18n/i18n.ts';
import { formatStepTypeTitle, formatValueWithUnit } from './step-labels';
import { RunAveragePace } from './RunAveragePace';
import {
  calculateStepSummaries,
  formatCoachTargetDisplay,
  formatDistance,
  formatDuration,
  formatPace,
  type StepCalculatedSummary,
} from './workout-step-utils';
import { formatVdotTargetLabel, isVdotTarget } from './vdot-targets';

type Props = {
  steps: WorkoutStep[];
  base10kPaceSeconds: number | null;
  expanded: boolean;
  onToggle: () => void;
  name: string;
  summary: string;
  unavailable?: string | null;
};

function label(step: WorkoutStep, summary: StepCalculatedSummary) {
  if (step.stepType === 'repeat') return t('Repeat ×{count}', { count: Math.max(1, Number(step.repeatCount) || 1) });
  return step.stepType === 'recover' ? t('Recovery') : formatStepTypeTitle(step.stepType);
}

function line(step: WorkoutStep, summary: StepCalculatedSummary, depth = 0): ReactNode {
  const duration = step.durationValue && step.durationUnit ? formatValueWithUnit(step.durationValue, step.durationUnit) : t('Open');
  const resolved = step as Partial<ResolvedWorkoutStep>;
  const vdotTarget = isVdotTarget(resolved.targetKind) ? resolved.targetKind : (isVdotTarget(step.plannedNotes) ? step.plannedNotes : null);
  const target = vdotTarget ? formatVdotTargetLabel(vdotTarget) : formatCoachTargetDisplay(step.plannedNotes || '');
  const pace = summary.resolvedPaceSecondsPerKm ? formatPace(summary.resolvedPaceSecondsPerKm) : (vdotTarget ? t('Pace unavailable') : '—');
  const distance = summary.finalDistanceMeters > 0 ? formatDistance(summary.finalDistanceMeters) : '—';
  const children = step.stepType === 'repeat'
    ? (step.children || []).map((child, index) => line(child, summary.children[index], depth + 1))
    : null;

  return (
    <div key={step.stepKey} className={depth ? 'ms-3 border-s border-g-hair ps-2' : ''}>
      <div className="flex min-w-0 items-start justify-between gap-2 py-1">
        <div className="min-w-0">
          <p className="truncate text-g-text">{label(step, summary)}</p>
          <p className="flex min-w-0 flex-wrap items-center gap-1 text-[12px] text-g-muted">
            <span className="truncate">{duration} · {target}</span>
            {vdotTarget ? <span className="g-badge g-badge-planned g-badge-plain h-auto px-1.5 py-0.5 text-[12px]">VDOT</span> : null}
          </p>
        </div>
        <div className="shrink-0 text-end text-[12px] text-g-muted">
          <p>{pace}</p>
          <p>{distance}</p>
        </div>
      </div>
      {children}
      {step.stepType === 'repeat' && (summary.finalDistanceMeters > 0 || summary.finalTimeSeconds > 0) ? (
        <p className="pb-1 text-[12px] text-g-muted">{t('Subtotal · {duration} · {distance}', { duration: formatDuration(summary.finalTimeSeconds), distance: formatDistance(summary.finalDistanceMeters) })}</p>
      ) : null}
    </div>
  );
}

export function AthleteEstimateBreakdown({ steps, base10kPaceSeconds, expanded, onToggle, name, summary, unavailable }: Props) {
  return (
    <div className="rounded-md border border-g-hair bg-black/50">
      <button type="button" onClick={onToggle} aria-expanded={expanded} className="flex w-full min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-1 px-2 py-1.5 text-start">
        <span className="flex min-w-0 items-center gap-1.5">
          {expanded ? <ChevronDown className="h-3.5 w-3.5 shrink-0 text-g-muted" /> : <ChevronRight className="h-3.5 w-3.5 shrink-0 text-g-muted rtl:rotate-180" />}
          <span className="truncate text-g-text">{name}</span>
        </span>
        <span className="min-w-0 text-g-text-2">
          <span className="block">{summary}</span>
          <RunAveragePace steps={steps} base10kPaceSeconds={base10kPaceSeconds} />
        </span>
      </button>
      {expanded ? (
        <div className="border-t border-g-hair px-2 pb-1 pt-1">
          <p className="mb-1 text-[12px] font-medium text-g-muted">{t('Estimated step breakdown · pace · distance')}</p>
          {unavailable ? <p className="py-1 text-[12px] text-g-muted">{unavailable}</p> : calculateStepSummaries(steps, { base10kPaceSeconds }).map((item, index) => line(steps[index], item))}
        </div>
      ) : null}
    </div>
  );
}
