import type { PlannedStepEstimate, WorkoutStep } from '../../api/planning-contracts.ts';
import { formatPaceText } from '../../utils/formatters.ts';
import { calculateStepSummaries, formatCoachTargetDisplay, formatDistance, formatDuration, formatPace } from './workout-step-utils.ts';
import { t, tn } from '../../i18n/i18n.ts';
import { formatStepTypeTitle, formatValueWithUnit } from './step-labels.ts';
import { formatVdotTargetLabel, parseVdotTarget } from './vdot-targets.ts';

export type WorkoutPreviewItem = {
  label: string;
  details: string;
  nested?: boolean;
};

export type AthleteWorkoutStepItem = {
  stepKey: string;
  title: string;
  details: string;
  isRepeat: boolean;
  children: AthleteWorkoutStepItem[];
};

type PreviewStep = WorkoutStep & {
  resolvedDisplayText?: string | null;
  resolvedPaceSecondsPerKm?: number | null;
  resolvedHeartRateBpm?: number | null;
  effortLabel?: string | null;
  stepEstimate?: PlannedStepEstimate | null;
  targetKind?: string | null;
  children: PreviewStep[];
};

function formatStepType(stepType: string) {
  return formatStepTypeTitle(stepType);
}

function isLapButtonPress(step: PreviewStep) {
  return step.stepType !== 'repeat' && step.advancementType === 'lap_button_press';
}

function normalizeText(value: string | null | undefined) {
  const normalized = (value || '').trim().replace(/\s+/g, ' ');
  if (!normalized) return '';
  if (['unknown', 'empty', 'no target'].includes(normalized.toLowerCase())) return '';
  return normalized;
}

function formatDurationLabel(step: PreviewStep) {
  if (step.stepType === 'repeat') {
    return '';
  }

  if (step.durationValue == null || Number.isNaN(step.durationValue) || !step.durationUnit) {
    return '';
  }

  return formatValueWithUnit(step.durationValue, step.durationUnit);
}

function resolveVdotTarget(step: PreviewStep) {
  // The target text keeps an offset ("vdot_marathon+10s"); the kind is the bare anchor.
  if (parseVdotTarget(step.plannedNotes)) return step.plannedNotes as string;
  if (parseVdotTarget(step.targetKind)) return step.targetKind as string;
  return null;
}

function formatTargetLabel(step: PreviewStep, audience: 'coach' | 'athlete') {
  const vdotTarget = resolveVdotTarget(step);
  if (vdotTarget) {
    const pace = step.resolvedPaceSecondsPerKm && step.resolvedPaceSecondsPerKm > 0
      ? formatPace(step.resolvedPaceSecondsPerKm)
      : '';
    if (audience === 'athlete') return pace;
    return [t('VDOT {label}', { label: formatVdotTargetLabel(vdotTarget) }), pace].filter(Boolean).join(' · ');
  }

  const resolved = normalizeText(step.resolvedDisplayText);
  if (resolved) {
    return formatPaceText(resolved);
  }

  if (isLapButtonPress(step)) {
    return '';
  }

  // Effort-derived pace is estimation metadata only; keep the coach-authored
  // effort label in athlete-facing instructions. Explicit pace targets have no
  // effortLabel and continue through to the pace display below.
  const effort = normalizeText(step.effortLabel);
  if (effort) {
    return effort;
  }

  if (step.resolvedPaceSecondsPerKm && step.resolvedPaceSecondsPerKm > 0) {
    return formatPace(step.resolvedPaceSecondsPerKm);
  }

  if (step.resolvedHeartRateBpm && step.resolvedHeartRateBpm > 0) {
    return t('HR {value} bpm', { value: step.resolvedHeartRateBpm });
  }

  const coachDisplay = formatCoachTargetDisplay(step.plannedNotes || '');
  return coachDisplay === t('No target') ? '' : coachDisplay;
}

function formatEstimateParts(
  step: PreviewStep,
  calc?: {
    inferredTimeSeconds: number;
    inferredDistanceMeters: number;
  },
) {
  const parts: string[] = [];
  const estimate = step.stepEstimate ?? null;
  const estimatedDistanceMeters = estimate?.estimatedDistanceMeters ?? calc?.inferredDistanceMeters ?? 0;
  const estimatedDurationSeconds = estimate?.estimatedDurationSeconds ?? calc?.inferredTimeSeconds ?? 0;

  if (step.stepType === 'repeat') {
    if (estimatedDistanceMeters > 0) {
      parts.push(t('est. {value}', { value: formatDistance(estimatedDistanceMeters) }));
    }
    if (estimatedDurationSeconds > 0) {
      parts.push(t('est. {value}', { value: formatDuration(estimatedDurationSeconds) }));
    }
    return parts;
  }

  if (step.durationKind === 'time') {
    if (estimatedDistanceMeters > 0) {
      parts.push(t('est. {value}', { value: formatDistance(estimatedDistanceMeters) }));
    }
    return parts;
  }

  if (step.durationKind === 'distance') {
    if (estimatedDurationSeconds > 0) {
      parts.push(t('est. {value}', { value: formatDuration(estimatedDurationSeconds) }));
    }
    return parts;
  }

  return parts;
}

function formatPreviewDetails(
  step: PreviewStep,
  calc?: {
    inferredTimeSeconds: number;
    inferredDistanceMeters: number;
  },
) {
  if (step.stepType === 'repeat') {
    return formatDurationLabel(step);
  }

  if (isLapButtonPress(step)) {
    const target = formatTargetLabel(step, 'coach');
    return [t('Lap button press'), target].filter(Boolean).join(' · ');
  }

  const parts = [formatDurationLabel(step), formatTargetLabel(step, 'coach'), ...formatEstimateParts(step, calc)].filter(Boolean);
  return parts.join(' · ');
}

function buildStepLabel(indexPath: number[], step: PreviewStep) {
  const prefix = indexPath.join('.');
  if (step.stepType === 'repeat') {
    return t('{prefix}. Repeat x{count}', { prefix, count: step.repeatCount ?? 1 });
  }

  return t('{prefix}. {type}', { prefix, type: formatStepType(step.stepType) });
}

export function buildWorkoutPreviewItems(
  steps: PreviewStep[],
  options?: {
    base10kPaceSeconds?: number | null;
  },
): WorkoutPreviewItem[] {
  const summaries = calculateStepSummaries(steps, { base10kPaceSeconds: options?.base10kPaceSeconds ?? null });
  const items: WorkoutPreviewItem[] = [];

  const append = (nodes: PreviewStep[], nodeSummaries: typeof summaries, path: number[] = []) => {
    nodes.forEach((step, index) => {
      const summary = nodeSummaries[index];
      const currentPath = [...path, index + 1];
      items.push({
        label: buildStepLabel(currentPath, step),
        details: formatPreviewDetails(step, summary),
        nested: currentPath.length > 1,
      });

      if ((step.children ?? []).length > 0) {
        append(step.children as PreviewStep[], summary?.children ?? [], currentPath);
      }
    });
  };

  append(steps, summaries);
  return items;
}

/**
 * Builds the athlete instruction list without calculated per-step estimates.
 * Total estimates belong in the summary card; these rows only describe what
 * the athlete should do and how repeat children are ordered.
 */
export function buildAthleteWorkoutStepItems(steps: PreviewStep[]): AthleteWorkoutStepItem[] {
  return steps.map((step) => {
    const isRepeat = step.stepType === 'repeat';
    const repeatCount = Math.max(1, Number(step.repeatCount) || 1);
    const target = isRepeat ? '' : formatTargetLabel(step, 'athlete');
    const details = isRepeat
      ? ''
      : isLapButtonPress(step)
        ? [t('Lap button press'), target].filter(Boolean).join(' · ')
        : [formatDurationLabel(step), target].filter(Boolean).join(' · ');

    return {
      stepKey: step.stepKey,
      title: isRepeat
        ? tn(repeatCount, 'Repeat {count} time', 'Repeat {count} times')
        : formatStepType(step.stepType),
      details,
      isRepeat,
      children: buildAthleteWorkoutStepItems(step.children ?? []),
    };
  });
}
