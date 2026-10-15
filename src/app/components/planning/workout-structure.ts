// Pure helpers for the Glass scheduled-workout screen: the proportional structure bar and the main
// target pace, built from the backend's resolved steps (no fake numbers: missing data gives null).
import { formatStepTypeTitle } from './step-labels.ts';
import type { ResolvedWorkoutStep } from '../../api/planning-contracts.ts';

export type StructureSegmentKind = 'easy' | 'work' | 'recovery';

export type StructureSegment = {
  key: string;
  kind: StructureSegmentKind;
  /** Relative width (estimated seconds when known). */
  weight: number;
  /** Share of the whole bar in percent (0–100, one decimal). */
  percent: number;
  label: string;
};

type StepLike = Pick<
  ResolvedWorkoutStep,
  'stepKey' | 'stepType' | 'durationKind' | 'durationValue' | 'durationUnit' | 'repeatCount' | 'resolvedPaceSecondsPerKm' | 'effortLabel' | 'resolvedDisplayText'
> & {
  stepEstimate?: ResolvedWorkoutStep['stepEstimate'];
  children?: StepLike[];
};

const FALLBACK_PACE_SECONDS_PER_KM = 360;
const FALLBACK_STEP_SECONDS = 60;

export function getStructureSegmentKind(stepType: string | null | undefined): StructureSegmentKind {
  switch ((stepType || '').trim().toLowerCase()) {
    case 'warmup':
    case 'cooldown':
      return 'easy';
    case 'recover':
    case 'recovery':
    case 'rest':
      return 'recovery';
    default:
      return 'work';
  }
}

function positive(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

/** Estimated seconds of one leaf step, from the backend estimate, else its duration, else a fixed fallback. */
export function estimateStepSeconds(step: StepLike): number {
  if (positive(step.stepEstimate?.estimatedDurationSeconds)) {
    return step.stepEstimate.estimatedDurationSeconds;
  }

  const unit = (step.durationUnit || '').trim().toLowerCase();
  const value = step.durationValue;
  if (positive(value)) {
    if ((step.durationKind || '').toLowerCase() === 'time') {
      return unit.startsWith('min') ? value * 60 : unit.startsWith('h') ? value * 3600 : value;
    }

    if ((step.durationKind || '').toLowerCase() === 'distance') {
      const meters = unit === 'km' ? value * 1000 : value;
      const pace = positive(step.resolvedPaceSecondsPerKm) ? step.resolvedPaceSecondsPerKm : FALLBACK_PACE_SECONDS_PER_KM;
      return (meters / 1000) * pace;
    }
  }

  return FALLBACK_STEP_SECONDS;
}

function flattenLeaves(steps: ReadonlyArray<StepLike>, prefix = ''): Array<{ step: StepLike; key: string }> {
  const leaves: Array<{ step: StepLike; key: string }> = [];
  steps.forEach((step, index) => {
    const key = `${prefix}${step.stepKey || index}`;
    if ((step.stepType || '').toLowerCase() === 'repeat') {
      const count = Math.max(1, Math.round(Number(step.repeatCount) || 1));
      for (let iteration = 0; iteration < count; iteration += 1) {
        leaves.push(...flattenLeaves(step.children ?? [], `${key}.${iteration}.`));
      }
      return;
    }

    leaves.push({ step, key });
  });
  return leaves;
}

/** Number of steps the athlete runs, with repeats expanded. */
export function countExpandedSteps(steps: ReadonlyArray<StepLike>): number {
  return flattenLeaves(steps).length;
}

/** Segments of the structure bar, repeats expanded, widths proportional to estimated time. */
export function buildWorkoutStructureSegments(steps: ReadonlyArray<StepLike>): StructureSegment[] {
  const leaves = flattenLeaves(steps);
  const weights = leaves.map(({ step }) => estimateStepSeconds(step));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  if (total <= 0) {
    return [];
  }

  return leaves.map(({ step, key }, index) => ({
    key,
    kind: getStructureSegmentKind(step.stepType),
    weight: weights[index],
    percent: Math.round((weights[index] / total) * 1000) / 10,
    label: formatStepTypeTitle(step.stepType),
  }));
}

export type MainTargetPace = {
  paceSecondsPerKm: number;
  /** Effort / zone label from the backend, e.g. "Threshold" or "Z4"; empty when none. */
  label: string;
  /** Slowest easy pace (warm-up / cool-down) when one is set. */
  easyPaceSecondsPerKm: number | null;
  /** Share of the session (by estimated time) run at work effort, 0–100. */
  workSharePercent: number;
};

/** The fastest paced work step; null when no work step has a resolved pace. */
export function findMainTargetPace(steps: ReadonlyArray<StepLike>): MainTargetPace | null {
  const leaves = flattenLeaves(steps).map(({ step }) => step);
  const work = leaves.filter((step) => getStructureSegmentKind(step.stepType) === 'work' && positive(step.resolvedPaceSecondsPerKm));
  if (work.length === 0) {
    return null;
  }

  const fastest = work.reduce((best, step) => ((step.resolvedPaceSecondsPerKm ?? Infinity) < (best.resolvedPaceSecondsPerKm ?? Infinity) ? step : best));
  const easyPaces = leaves
    .filter((step) => getStructureSegmentKind(step.stepType) === 'easy' && positive(step.resolvedPaceSecondsPerKm))
    .map((step) => step.resolvedPaceSecondsPerKm as number);
  const totalSeconds = leaves.reduce((sum, step) => sum + estimateStepSeconds(step), 0);
  const workSeconds = leaves
    .filter((step) => getStructureSegmentKind(step.stepType) === 'work')
    .reduce((sum, step) => sum + estimateStepSeconds(step), 0);

  return {
    paceSecondsPerKm: fastest.resolvedPaceSecondsPerKm as number,
    label: (fastest.effortLabel || '').trim(),
    easyPaceSecondsPerKm: easyPaces.length > 0 ? Math.max(...easyPaces) : null,
    workSharePercent: totalSeconds > 0 ? Math.round((workSeconds / totalSeconds) * 100) : 0,
  };
}
