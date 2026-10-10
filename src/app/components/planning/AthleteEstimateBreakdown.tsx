import { ChevronDown, ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';
import type { ResolvedWorkoutStep, WorkoutStep } from '../../api/planning-contracts';
import { RunAveragePace } from './RunAveragePace';
import {
  calculateStepSummaries,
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
  if (step.stepType === 'repeat') return `Repeat ×${Math.max(1, Number(step.repeatCount) || 1)}`;
  const type = step.stepType === 'recover' ? 'Recovery' : step.stepType.charAt(0).toUpperCase() + step.stepType.slice(1);
  return type;
}

function line(step: WorkoutStep, summary: StepCalculatedSummary, depth = 0): ReactNode {
  const duration = step.durationValue && step.durationUnit ? `${step.durationValue} ${step.durationUnit}` : 'Open';
  const resolved = step as Partial<ResolvedWorkoutStep>;
  const vdotTarget = isVdotTarget(resolved.targetKind) ? resolved.targetKind : (isVdotTarget(step.plannedNotes) ? step.plannedNotes : null);
  const target = vdotTarget ? formatVdotTargetLabel(vdotTarget) : step.plannedNotes?.trim() || 'No target';
  const pace = summary.resolvedPaceSecondsPerKm ? formatPace(summary.resolvedPaceSecondsPerKm) : (vdotTarget ? 'Pace unavailable' : '—');
  const distance = summary.finalDistanceMeters > 0 ? formatDistance(summary.finalDistanceMeters) : '—';
  const children = step.stepType === 'repeat'
    ? (step.children || []).map((child, index) => line(child, summary.children[index], depth + 1))
    : null;

  return (
    <div key={step.stepKey} className={depth ? 'ml-3 border-l border-zinc-800 pl-2' : ''}>
      <div className="flex min-w-0 items-start justify-between gap-2 py-1">
        <div className="min-w-0">
          <p className="truncate text-zinc-200">{label(step, summary)}</p>
          <p className="flex min-w-0 flex-wrap items-center gap-1 text-[11px] text-zinc-500">
            <span className="truncate">{duration} · {target}</span>
            {vdotTarget ? <span className="rounded border border-blue-400/30 bg-blue-500/10 px-1 py-0.5 text-[9px] font-semibold text-blue-200">VDOT</span> : null}
          </p>
        </div>
        <div className="shrink-0 text-right text-[11px] text-zinc-400">
          <p>{pace}</p>
          <p>{distance}</p>
        </div>
      </div>
      {children}
      {step.stepType === 'repeat' && (summary.finalDistanceMeters > 0 || summary.finalTimeSeconds > 0) ? (
        <p className="pb-1 text-[11px] text-zinc-500">Subtotal · {formatDuration(summary.finalTimeSeconds)} · {formatDistance(summary.finalDistanceMeters)}</p>
      ) : null}
    </div>
  );
}

export function AthleteEstimateBreakdown({ steps, base10kPaceSeconds, expanded, onToggle, name, summary, unavailable }: Props) {
  return (
    <div className="rounded-md border border-zinc-800 bg-zinc-950/50">
      <button type="button" onClick={onToggle} aria-expanded={expanded} className="flex w-full min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-1 px-2 py-1.5 text-left">
        <span className="flex min-w-0 items-center gap-1.5">
          {expanded ? <ChevronDown className="h-3.5 w-3.5 shrink-0 text-zinc-500" /> : <ChevronRight className="h-3.5 w-3.5 shrink-0 text-zinc-500" />}
          <span className="truncate text-zinc-200">{name}</span>
        </span>
        <span className="min-w-0 text-zinc-300">
          <span className="block">{summary}</span>
          <RunAveragePace steps={steps} base10kPaceSeconds={base10kPaceSeconds} />
        </span>
      </button>
      {expanded ? (
        <div className="border-t border-zinc-800 px-2 pb-1 pt-1">
          <p className="mb-1 text-[11px] font-medium text-zinc-500">Estimated step breakdown · pace · distance</p>
          {unavailable ? <p className="py-1 text-[11px] text-zinc-500">{unavailable}</p> : calculateStepSummaries(steps, { base10kPaceSeconds }).map((item, index) => line(steps[index], item))}
        </div>
      ) : null}
    </div>
  );
}
