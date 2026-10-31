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
  /** "effort_label": run by feel, its resolved pace only estimates the length. */
  targetKind?: string;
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

/** The fastest paced work step; null when no work step has a target pace (one run by feel has none). */
export function findMainTargetPace(steps: ReadonlyArray<StepLike>): MainTargetPace | null {
  const leaves = flattenLeaves(steps).map(({ step }) => step);
  const work = leaves.filter((step) => getStructureSegmentKind(step.stepType) === 'work' && positive(step.resolvedPaceSecondsPerKm) && (step.targetKind || '').toLowerCase() !== 'effort_label');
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

/** Most blocks a structure bar draws. More than this and neighbours are merged so the bar fits any phone. */
export const MAX_STRUCTURE_BARS = 40;

/**
 * Merges runs of neighbouring segments (never reorders) until there are at most `max`, so a workout
 * with dozens of steps still fits its card. A merged block keeps the kind that holds most of its time.
 */
export function condenseStructureSegments(segments: ReadonlyArray<StructureSegment>, max = MAX_STRUCTURE_BARS): StructureSegment[] {
  if (segments.length <= max || max < 1) return [...segments];
  const group = Math.ceil(segments.length / max);
  const merged: StructureSegment[] = [];
  for (let start = 0; start < segments.length; start += group) {
    const chunk = segments.slice(start, start + group);
    const weightByKind = new Map<StructureSegmentKind, number>();
    chunk.forEach((segment) => weightByKind.set(segment.kind, (weightByKind.get(segment.kind) ?? 0) + segment.weight));
    const kind = [...weightByKind.entries()].sort((left, right) => right[1] - left[1])[0][0];
    merged.push({
      key: `${chunk[0].key}+${chunk.length}`,
      kind,
      weight: chunk.reduce((sum, segment) => sum + segment.weight, 0),
      percent: Math.round(chunk.reduce((sum, segment) => sum + segment.percent, 0) * 10) / 10,
      label: chunk.length === 1 ? chunk[0].label : `${chunk[0].label} … ${chunk[chunk.length - 1].label}`,
    });
  }
  return merged;
}

/** Space between blocks in px: roomy for a few steps, hairline for many. */
export function structureBarGap(count: number): number {
  if (count <= 16) return 4;
  if (count <= 28) return 2;
  return 1;
}
