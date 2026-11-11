import type { WorkoutStep } from '../../api/planning-contracts.ts';
import { calculateSmartWorkoutTotals, formatPace } from './workout-step-utils.ts';
import { normalizeCoachEffortLevel } from './effort-options.ts';
import { formatVdotAdjustment, parseVdotTarget, type VdotTarget } from './vdot-targets.ts';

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
  /** The resolved effort word ("Medium") of an assigned step; marks a float when the notes are missing. */
  effortLabel?: string;
  /** Resolved target for the athlete ("4:05 /km"); wins over the raw plannedNotes in the hover / tap details. */
  targetText?: string;
  /** Which repetition of a repeat group this block belongs to. */
  repeat?: { index: number; total: number };
  /** The step behind the block, the same for every repetition ("r" or "r/a"); links the chart to the step list. */
  linkKey?: string;
  /** The repeat step behind the block (its key), so a set can be drawn as one motif. */
  groupKey?: string;
  /** Planned pace in seconds per km (the resolved pace, else a fixed coach pace); sets the step's height in a motif. */
  paceSecondsPerKm?: number;
  /** Drawn once for the whole set (a motif): the details describe every repetition, not one. */
  folded?: boolean;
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

const HARD_VDOT_TARGETS = new Set<VdotTarget>(['vdot_marathon', 'vdot_half', 'vdot_threshold', 'vdot_10k', 'vdot_5k', 'vdot_interval', 'vdot_repetition']);

/** VDOT training paces mapped to HR zones, as in the backend pace table (E=Z2, M/HM=Z3, T/10K=Z4, 5K/I/R=Z5). */
export const VDOT_ZONE_BY_TARGET: Readonly<Record<VdotTarget, { code: string; zone: number }>> = {
  vdot_easy: { code: 'E', zone: 2 },
  vdot_marathon: { code: 'M', zone: 3 },
  vdot_half: { code: 'HM', zone: 3 },
  vdot_threshold: { code: 'T', zone: 4 },
  vdot_10k: { code: '10K', zone: 4 },
  vdot_5k: { code: '5K', zone: 5 },
  vdot_interval: { code: 'I', zone: 5 },
  vdot_repetition: { code: 'R', zone: 5 },
};

/** "T · Z4" for vdot_threshold, "M+10s · Z3" for vdot_marathon+10s, "M 95% · Z3" for vdot_marathon@95%; null for anything that is not a VDOT target. */
export function formatVdotZoneChip(target: string | null | undefined): string | null {
  const parsed = parseVdotTarget(target);
  if (!parsed) return null;
  const entry = VDOT_ZONE_BY_TARGET[parsed.target];
  const adjustment = formatVdotAdjustment(parsed);
  return `${entry.code}${parsed.percent !== 100 ? ` ${adjustment}` : adjustment} · Z${entry.zone}`;
}

function classifyRunTarget(plannedNotes: string): StepIntensity {
  const value = (plannedNotes || '').trim().toLowerCase();
  if (!value) return 'easy';

  const vdot = parseVdotTarget(value);
  if (vdot) {
    return HARD_VDOT_TARGETS.has(vdot.target) ? 'hard' : 'easy';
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

export type StructureOptions = {
  /** Warm-up and cool-down count as easy running instead of recovery (the athlete's scheduled-workout profile). */
  warmupCooldownAsEasy?: boolean;
};

/** warm-up / cool-down / recover / rest are recovery; a run is easy or hard depending on its target. */
export function classifyStepIntensity(step: Pick<WorkoutStep, 'stepType' | 'plannedNotes'>, options?: StructureOptions): StepIntensity {
  const type = (step.stepType || '').trim().toLowerCase();
  if (type !== 'run') return options?.warmupCooldownAsEasy && (type === 'warmup' || type === 'cooldown') ? 'easy' : 'recovery';
  return classifyRunTarget(step.plannedNotes);
}

type ResolvedStepFields = { resolvedPaceSecondsPerKm?: number | null; resolvedDisplayText?: string | null };

/** Seconds per metre: the athlete's resolved pace when the step has one, else the fixed 5:00 /km used for proportions. */
function resolvedSecondsPerMetre(step: WorkoutStep): number {
  const pace = (step as WorkoutStep & ResolvedStepFields).resolvedPaceSecondsPerKm;
  return typeof pace === 'number' && Number.isFinite(pace) && pace > 0 ? pace / 1000 : SECONDS_PER_METRE;
}

/** "4:05 /km" for a scheduled step that has a resolved pace (else its resolved text); '' for a plain builder step. */
function resolvedTarget(step: WorkoutStep): string {
  const resolved = step as WorkoutStep & ResolvedStepFields;
  if (typeof resolved.resolvedPaceSecondsPerKm === 'number' && resolved.resolvedPaceSecondsPerKm > 0) {
    return formatPace(resolved.resolvedPaceSecondsPerKm);
  }
  const text = (resolved.resolvedDisplayText || '').trim();
  return ['unknown', 'empty', 'no target'].includes(text.toLowerCase()) ? '' : text;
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
      return value * resolvedSecondsPerMetre(step);
    case 'km':
      return value * 1000 * resolvedSecondsPerMetre(step);
    default:
      return DEFAULT_SEGMENT_WEIGHT;
  }
}

function repeatTimes(step: WorkoutStep) {
  const count = Number(step.repeatCount);
  return Number.isFinite(count) && count >= 1 ? Math.floor(count) : 1;
}

/** The resolved pace, else a fixed "4:15" or "4:15 /km" coach pace; undefined for VDOT, effort or HR targets. */
function plannedPaceSeconds(step: WorkoutStep): number | undefined {
  const resolved = (step as WorkoutStep & ResolvedStepFields).resolvedPaceSecondsPerKm;
  if (typeof resolved === 'number' && Number.isFinite(resolved) && resolved > 0) return resolved;
  const fixed = (step.plannedNotes || '').trim().toLowerCase().match(/^(\d{1,2}):([0-5]\d)(?:\s*\/km)?$/);
  return fixed ? Number(fixed[1]) * 60 + Number(fixed[2]) : undefined;
}

function stepDetail(step: WorkoutStep) {
  const effortLabel = ((step as WorkoutStep & { effortLabel?: string | null }).effortLabel || '').trim();
  return {
    paceSecondsPerKm: plannedPaceSeconds(step),
    durationValue: step.durationValue,
    durationUnit: step.durationUnit,
    advancementType: step.advancementType,
    plannedNotes: step.plannedNotes,
    ...(effortLabel ? { effortLabel } : {}),
    targetText: resolvedTarget(step) || undefined,
  };
}

/** Key of a step inside a repeat, shared by its chart blocks and its row in the step list. */
export function structureLinkKey(repeatKey: string, childKey: string): string {
  return `${repeatKey}/${childKey}`;
}

/** One segment per executed step; repeats are expanded (capped at MAX_EXPANDED_REPEATS in the bar). */
export function buildStructureSegments(steps: WorkoutStep[], options?: StructureOptions): StructureSegment[] {
  const segments: StructureSegment[] = [];

  (steps || []).forEach((step, index) => {
    const baseKey = step.stepKey || `step-${index}`;
    if ((step.stepType || '').trim().toLowerCase() === 'repeat') {
      const times = Math.min(repeatTimes(step), MAX_EXPANDED_REPEATS);
      for (let iteration = 0; iteration < times; iteration += 1) {
        (step.children || []).forEach((child, childIndex) => {
          segments.push({
            key: `${baseKey}:${iteration}:${child.stepKey || childIndex}`,
            intensity: classifyStepIntensity(child, options),
            weight: segmentWeight(child),
            stepType: child.stepType,
            ...stepDetail(child),
            repeat: { index: iteration + 1, total: repeatTimes(step) },
            groupKey: baseKey,
            linkKey: structureLinkKey(baseKey, child.stepKey || String(childIndex)),
          });
        });
      }
      return;
    }

    segments.push({
      key: baseKey,
      linkKey: baseKey,
      intensity: classifyStepIntensity(step, options),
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

export type IntensityShare = { intensity: StepIntensity; percent: number };

/**
 * Share of the session (by weight, repeats fully expanded) at each intensity, whole percents adding up to 100,
 * in the order easy, hard, recovery; intensities with no weight are left out. Empty without steps.
 */
export function summarizeIntensityShares(steps: WorkoutStep[], options?: StructureOptions): IntensityShare[] {
  const weights: Record<StepIntensity, number> = { easy: 0, hard: 0, recovery: 0 };
  const visit = (nodes: WorkoutStep[], multiplier: number) => {
    nodes.forEach((step) => {
      if ((step.stepType || '').trim().toLowerCase() === 'repeat') {
        visit(step.children || [], multiplier * repeatTimes(step));
        return;
      }
      weights[classifyStepIntensity(step, options)] += segmentWeight(step) * multiplier;
    });
  };
  visit(Array.isArray(steps) ? steps : [], 1);
  const total = weights.easy + weights.hard + weights.recovery;
  if (total <= 0) return [];
  const shares = (['easy', 'hard', 'recovery'] as StepIntensity[])
    .filter((intensity) => weights[intensity] > 0)
    .map((intensity) => ({ intensity, raw: (weights[intensity] / total) * 100 }));
  // Largest-remainder rounding so the whole percents always add up to 100.
  const floors = shares.map((entry) => Math.floor(entry.raw));
  let missing = 100 - floors.reduce((sum, value) => sum + value, 0);
  const byRemainder = shares.map((entry, index) => ({ index, remainder: entry.raw - floors[index] })).sort((left, right) => right.remainder - left.remainder);
  for (const { index } of byRemainder) {
    if (missing <= 0) break;
    floors[index] += 1;
    missing -= 1;
  }
  return shares.map((entry, index) => ({ intensity: entry.intensity, percent: floors[index] }));
}
