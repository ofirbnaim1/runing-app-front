import type { WorkoutStep } from '../../api/planning-contracts.ts';
import { calculateSmartWorkoutTotals } from './workout-step-utils.ts';
import { normalizeCoachEffortLevel } from './effort-options.ts';
import { isVdotTarget, type VdotTarget } from './vdot-targets.ts';

// Presentation helpers for the Glass workout builder and library: a coloured "structure bar"
// (one block per executed step, repeats expanded), headline totals and VDOT zone chips.
// They only read the existing step model; nothing here changes what is saved.

export type StepIntensity = 'recovery' | 'easy' | 'hard';

export type StructureSegment = {
  key: string;
  intensity: StepIntensity;
  /** Relative width; roughly the step's duration in seconds. */
  weight: number;
  stepType: string;
  /** The step behind the block, for the hover / tap details (S7-03). */
  durationValue?: number | null;
  durationUnit?: string;
  advancementType?: string;
  plannedNotes?: string;
  /** Which repetition of a repeat group this block belongs to. */
  repeat?: { index: number; total: number };
};

export type WorkoutStructureSummary = {
  segments: StructureSegment[];
  /** Executed steps with repeats expanded (warm-up + 3 × (run + recover) + cool-down = 8). */
  stepCount: number;
  /** Share of the structure (by weight) that is hard running, 0–100. */
  hardSharePercent: number;
  /** Planned totals without athlete context; 0 means "not estimated". */
  totalSeconds: number;
  totalMeters: number;
  /** Some step could not be converted without a pace, so a total leaves part of the workout out. */
  partial: boolean;
  /** Time-only steps without a pace are missing from totalMeters. */
  distancePartial: boolean;
  /** Distance-only steps without a pace are missing from totalSeconds. */
  timePartial: boolean;
};

/** Marks a total that leaves part of the workout out: "≈ 7.2 km". */
export function formatApproxTotal(text: string, partial: boolean): string {
  return partial ? `≈ ${text}` : text;
}

/** Repeats are expanded at most this many times in the bar so a 50 × 100 m session stays readable. */
export const MAX_EXPANDED_REPEATS = 12;

const DEFAULT_SEGMENT_WEIGHT = 60;
/** Weight per metre for distance steps (5:00 /km); only used for bar proportions. */
const SECONDS_PER_METRE = 0.3;

const HARD_VDOT_TARGETS = new Set<VdotTarget>(['vdot_marathon', 'vdot_threshold', 'vdot_interval', 'vdot_repetition']);

/** VDOT training paces mapped to HR zones, as in the backend pace table (E=Z2, M=Z3, T=Z4, I/R=Z5). */
export const VDOT_ZONE_BY_TARGET: Readonly<Record<VdotTarget, { code: string; zone: number }>> = {
  vdot_easy: { code: 'E', zone: 2 },
  vdot_marathon: { code: 'M', zone: 3 },
  vdot_threshold: { code: 'T', zone: 4 },
  vdot_interval: { code: 'I', zone: 5 },
  vdot_repetition: { code: 'R', zone: 5 },
};

/** "T · Z4" for vdot_threshold; null for anything that is not a VDOT target. */
export function formatVdotZoneChip(target: string | null | undefined): string | null {
  const value = (target ?? '').trim().toLowerCase();
  if (!isVdotTarget(value)) return null;
  const entry = VDOT_ZONE_BY_TARGET[value as VdotTarget];
  return `${entry.code} · Z${entry.zone}`;
}

function classifyRunTarget(plannedNotes: string): StepIntensity {
  const value = (plannedNotes || '').trim().toLowerCase();
  if (!value) return 'easy';

  if (isVdotTarget(value)) {
    return HARD_VDOT_TARGETS.has(value as VdotTarget) ? 'hard' : 'easy';
  }

  const effort = normalizeCoachEffortLevel(value);
  if (effort) {
    return effort === 'medium' || effort === 'fast' ? 'hard' : 'easy';
  }

  // Fixed pace ("4:15", "4:15 /km"): a coach-set pace is treated as quality running.
  if (/^\d{1,2}:[0-5]\d(?::\d{2})?(?:\s*\/km)?$/.test(value)) return 'hard';

  const offset = value.match(/^pace\s*([+-])\s*\d+\s*s$/);
  if (offset) return offset[1] === '-' ? 'hard' : 'easy';

  const intensity = value.match(/^\d+(?:\.\d+)?\s*%\s*(easier|slower|harder|faster)$/);
  if (intensity) return intensity[1] === 'harder' || intensity[1] === 'faster' ? 'hard' : 'easy';

  const hrPercent = value.match(/^(?:(\d+(?:\.\d+)?)\s*%\s*hr|hr\s*(\d+(?:\.\d+)?)\s*%)$/);
  if (hrPercent) return Number(hrPercent[1] || hrPercent[2]) >= 85 ? 'hard' : 'easy';

  return 'easy';
}

/** warm-up / cool-down / recover / rest are recovery; a run is easy or hard depending on its target. */
export function classifyStepIntensity(step: Pick<WorkoutStep, 'stepType' | 'plannedNotes'>): StepIntensity {
  const type = (step.stepType || '').trim().toLowerCase();
  if (type !== 'run') return 'recovery';
  return classifyRunTarget(step.plannedNotes);
}

function segmentWeight(step: WorkoutStep): number {
  if (step.advancementType === 'lap_button_press') return DEFAULT_SEGMENT_WEIGHT;
  const value = Number(step.durationValue);
  if (!Number.isFinite(value) || value <= 0) return DEFAULT_SEGMENT_WEIGHT;
  switch (step.durationUnit) {
    case 'seconds':
      return value;
    case 'minutes':
      return value * 60;
    case 'meters':
      return value * SECONDS_PER_METRE;
    case 'km':
      return value * 1000 * SECONDS_PER_METRE;
    default:
      return DEFAULT_SEGMENT_WEIGHT;
  }
}

function repeatTimes(step: WorkoutStep) {
  const count = Number(step.repeatCount);
  return Number.isFinite(count) && count >= 1 ? Math.floor(count) : 1;
}

function stepDetail(step: WorkoutStep) {
  return {
    durationValue: step.durationValue,
    durationUnit: step.durationUnit,
    advancementType: step.advancementType,
    plannedNotes: step.plannedNotes,
  };
}

/** One segment per executed step; repeats are expanded (capped at MAX_EXPANDED_REPEATS in the bar). */
export function buildStructureSegments(steps: WorkoutStep[]): StructureSegment[] {
  const segments: StructureSegment[] = [];

  (steps || []).forEach((step, index) => {
    const baseKey = step.stepKey || `step-${index}`;
    if ((step.stepType || '').trim().toLowerCase() === 'repeat') {
      const times = Math.min(repeatTimes(step), MAX_EXPANDED_REPEATS);
      for (let iteration = 0; iteration < times; iteration += 1) {
        (step.children || []).forEach((child, childIndex) => {
          segments.push({
            key: `${baseKey}:${iteration}:${child.stepKey || childIndex}`,
            intensity: classifyStepIntensity(child),
            weight: segmentWeight(child),
            stepType: child.stepType,
            ...stepDetail(child),
            repeat: { index: iteration + 1, total: repeatTimes(step) },
          });
        });
      }
      return;
    }

    segments.push({
      key: baseKey,
      intensity: classifyStepIntensity(step),
      weight: segmentWeight(step),
      stepType: step.stepType,
      ...stepDetail(step),
    });
  });

  return segments;
}

function countExecutedSteps(steps: WorkoutStep[]): number {
  return (steps || []).reduce((total, step) => {
    if ((step.stepType || '').trim().toLowerCase() === 'repeat') {
      return total + repeatTimes(step) * (step.children || []).length;
    }
    return total + 1;
  }, 0);
}

function hardShare(steps: WorkoutStep[]): number {
  let hard = 0;
  let total = 0;
  const visit = (nodes: WorkoutStep[], multiplier: number) => {
    nodes.forEach((step) => {
      if ((step.stepType || '').trim().toLowerCase() === 'repeat') {
        visit(step.children || [], multiplier * repeatTimes(step));
        return;
      }
      const weight = segmentWeight(step) * multiplier;
      total += weight;
      if (classifyStepIntensity(step) === 'hard') hard += weight;
    });
  };
  visit(steps || [], 1);
  return total > 0 ? Math.round((hard / total) * 100) : 0;
}

export function summarizeWorkoutStructure(steps: WorkoutStep[]): WorkoutStructureSummary {
  const safeSteps = Array.isArray(steps) ? steps : [];
  const totals = calculateSmartWorkoutTotals(safeSteps);
  return {
    segments: buildStructureSegments(safeSteps),
    stepCount: countExecutedSteps(safeSteps),
    hardSharePercent: hardShare(safeSteps),
    totalSeconds: totals.totalSeconds,
    totalMeters: totals.totalMeters,
    partial: totals.partial,
    distancePartial: totals.totalMeters > 0 && totals.unresolvedDistanceContributions > 0,
    timePartial: totals.totalSeconds > 0 && totals.unresolvedTimeContributions > 0,
  };
}
