// Pure helpers behind the "planned vs actual" card (S9-01): one block per workout step for the
// step strip, the per-step status, the share of reps in range, label thinning and the deviation bar.
//
// Nothing here recomputes the compliance score and nothing invents a threshold. Whether a step is in
// range, slightly off or far off comes from the backend's per-step judgement (`compliance.steps[]`):
//   - result in_range (or an easy step run at/slower than its range)  -> 'in_range'
//   - result fast/slow/above_range/below_range:
//       * `paceScore` present: 0 (twice the tolerance or worse) -> 'big', otherwise 'slight'
//         (the same split `describeComplianceResult` already uses for the pace-by-step chart)
//       * no `paceScore`, but `deviationSeconds` and `tolerance` present: |deviation| > tolerance -> 'big',
//         otherwise 'slight'
//       * neither: 'slight'
//   - result missed -> 'not_run'; no_target / completion_only done / no_data -> 'none' (no judgement)
//   - completion_only that was not completed ("Short") -> 'slight'
// Without compliance steps (older responses) the client-side pace comparison is the fallback:
// on target -> 'in_range', outside -> 'slight' (a "big" call needs the backend tolerance).
import type { WorkoutComplianceStepDto, WorkoutLapDto, WorkoutStepGroupDto } from '../api/contracts';
import { describeComplianceResult, getOneSidedPaceTarget } from './workoutCompliance.ts';
import {
  evaluatePaceAgainstTarget,
  formatWorkoutSplit,
  getActualPaceSecondsForDisplay,
  getPlannedPaceRange,
  normalizeWorkoutStepType,
} from './workoutDetailsPresentation.ts';
import { labelEvery } from './planOverlay.ts';
import { buildRepeatContextMap } from './workoutRepeatContext.ts';
import { floatFeelOf } from '../components/planning/structure-motif.ts';
import { paceAnchorOf, paceLabelOf } from '../components/planning/workout-code.ts';

export type StepBlockKind = 'work' | 'recovery' | 'warmup' | 'cooldown';
export type StepBlockStatus = 'in_range' | 'slight' | 'big' | 'none' | 'not_run';

export type StepBlock = {
  key: string;
  stepIndex: number;
  kind: StepBlockKind;
  /** 1-based rep number for work blocks, null for the other kinds. */
  repNumber: number | null;
  status: StepBlockStatus;
  /** Planned length, e.g. "1 km" / "90 sec"; '—' when unknown. */
  splitLabel: string;
  plannedDistanceKm: number | null;
  plannedTimeSeconds: number | null;
  actualDistanceKm: number | null;
  actualTimeSeconds: number | null;
  /** Target and actual in the unit of `targetUnit` (s/km for pace, bpm for heart rate). */
  targetUnit: 'pace' | 'hr' | null;
  targetFast: number | null;
  targetSlow: number | null;
  /** True for an easy step: only running faster than the range counts against it. */
  oneSided: boolean;
  actualPaceSeconds: number | null;
  avgHr: number | null;
  /** Signed distance outside the target range (negative = faster/lower, positive = slower/higher), 0 inside. */
  deviation: number | null;
  /** The backend's slack around the target (s/km or bpm): a value within it of the range still counts as in range. */
  tolerance?: number | null;
  /** Relative width of the block on the strip, in percent (sums to 100). */
  widthPercent: number;
  /** Share of the planned length that was run (distance when planned in km, else time), null when unknown. */
  completionShare: number | null;
  /** Run, but less than PARTIAL_BELOW of the planned length ("done in part"). */
  partial: boolean;
  /** Done in part and its last lap ended with the lap button: the athlete skipped the rest of the step on the watch. */
  endedByLap: boolean;
  /** Work blocks: 'rep' when every work step shares one target (5×1 km), 'segment' when the targets differ (a progression). */
  workLabel: 'rep' | 'segment';
  /** The repeat this step runs in (its parent step and 1-based iteration); absent outside a repeat. */
  repeat?: { parentStepIndex: number; iteration: number; count: number };
  /** The watch's own laps inside this step, as Garmin recorded them; absent when the step has none. */
  laps?: WorkoutLapDto[];
  /**
   * A recovery run to a target (a float): its feel, "Medium" / "Fast" (1m@medium), or its pace as a code writes it,
   * "M" / "T-5s" / "3:50" (400m@M); it is running, never a rest.
   */
  floatFeel?: string | null;
  /** A recovery's Garmin type: 'rest' when the plan stands still, 'recover' when it keeps moving; null for other kinds. */
  restKind?: 'recover' | 'rest' | null;
  /** What a work step is run at, as a code writes it after `@`: "T", "T-5s", "fast", "3:50"; null when unknown. */
  targetLabel?: string | null;
};

/**
 * A recovery's target when it is run above easy: a feel or a pace (anchor or typed), null otherwise. An easy jog
 * (@E) is the plain recovery between reps, not a float.
 */
function floatOf(notes: string | null | undefined): string | null {
  const feel = floatFeelOf({ stepType: 'recover', plannedNotes: notes });
  if (feel) return feel;
  const anchor = paceAnchorOf(notes);
  if (anchor === 'E') return null;
  return anchor || /^\d{1,2}:\d{2}$/.test((notes ?? '').trim()) ? paceLabelOf(notes) : null;
}

export type StepDirection = 'fast' | 'slow';

/**
 * Which side of its target a step missed: 'fast' (faster pace, or HR above the range) or 'slow' (slower pace,
 * HR below). Null in range, without a judgement or without a signed deviation. The colour follows the direction,
 * not the size: the score already tells how far.
 */
export function blockDirection(block: Pick<StepBlock, 'status' | 'deviation' | 'targetUnit'>): StepDirection | null {
  if (block.status !== 'slight' && block.status !== 'big') return null;
  if (!finite(block.deviation) || block.deviation === 0) return null;
  const faster = block.targetUnit === 'hr' ? block.deviation > 0 : block.deviation < 0;
  return faster ? 'fast' : 'slow';
}

/** Under this share of the planned length a step that has data is "done in part" (a lap pressed a little early is not). */
export const PARTIAL_BELOW = 0.9;

/** Actual over planned length: distance when the step is planned in km, else time; null without both sides. */
export function completionShareOf(block: Pick<StepBlock, 'plannedDistanceKm' | 'plannedTimeSeconds' | 'actualDistanceKm' | 'actualTimeSeconds'>): number | null {
  if (block.plannedDistanceKm != null && block.actualDistanceKm != null) return block.actualDistanceKm / block.plannedDistanceKm;
  if (block.plannedTimeSeconds != null && block.actualTimeSeconds != null) return block.actualTimeSeconds / block.plannedTimeSeconds;
  return null;
}

function finite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function positive(value: unknown): number | null {
  return finite(value) && value > 0 ? value : null;
}

export function blockKind(group: WorkoutStepGroupDto): StepBlockKind {
  switch (normalizeWorkoutStepType(group.intensity)) {
    case 'Warmup': return 'warmup';
    case 'Cooldown': return 'cooldown';
    case 'Recovery':
    case 'Rest': return 'recovery';
    default: return 'work';
  }
}

/** Status of one step from the backend's judgement; see the mapping in the file header. */
export function resolveStepStatus(
  group: Pick<WorkoutStepGroupDto, 'hasActualData' | 'hasReliableMapping'>,
  step: WorkoutComplianceStepDto | null | undefined,
  fallback?: { actualPaceSeconds: number | null; range: { fastestSeconds: number; slowestSeconds: number } | null },
): StepBlockStatus {
  if (!group.hasActualData || group.hasReliableMapping === false) return 'not_run';
  const result = describeComplianceResult(step);
  if (result) {
    if (step?.result === 'missed') return 'not_run';
    if (result.tone === 'actual') return 'in_range';
    if (result.tone === 'neutral') return 'none';
    if (result.tone === 'missed') return 'big';
    // tone 'partial'
    if (finite(step?.paceScore)) return 'slight';
    const deviation = step?.deviationSeconds;
    const tolerance = step?.tolerance;
    if (finite(deviation) && finite(tolerance) && tolerance > 0 && Math.abs(deviation) > tolerance) return 'big';
    return 'slight';
  }
  if (fallback && fallback.range && fallback.actualPaceSeconds != null) {
    const delta = evaluatePaceAgainstTarget(fallback.actualPaceSeconds, fallback.range);
    if (!delta) return 'none';
    return delta.status === 'on_target' ? 'in_range' : 'slight';
  }
  return 'none';
}

/**
 * Widths in percent that sum to 100: proportional to `weights`, but never below `minShare`
 * (a thin recovery must stay visible and tappable). Blocks above the minimum shrink to make room.
 */
export function relativeWidths(weights: ReadonlyArray<number>, minShare = 2.5): number[] {
  const count = weights.length;
  if (count === 0) return [];
  const safe = weights.map((weight) => (finite(weight) && weight > 0 ? weight : 0));
  const total = safe.reduce((sum, weight) => sum + weight, 0);
  if (total <= 0) return safe.map(() => 100 / count);
  const floor = Math.min(minShare, 100 / count);
  const widths = safe.map((weight) => (weight / total) * 100);
  const clamped = new Set<number>();
  for (let pass = 0; pass < count; pass += 1) {
    let changed = false;
    widths.forEach((width, index) => {
      if (!clamped.has(index) && width < floor) { clamped.add(index); changed = true; }
    });
    if (!changed) break;
    const fixed = clamped.size * floor;
    const free = safe.reduce((sum, weight, index) => (clamped.has(index) ? sum : sum + weight), 0);
    widths.forEach((_, index) => {
      widths[index] = clamped.has(index) ? floor : free > 0 ? (safe[index] / free) * (100 - fixed) : 0;
    });
  }
  return widths.map((width) => Math.round(width * 100) / 100);
}

/** Basis for block widths: distance when every step has one, else duration, else a mix converted by pace. */
export function blockWeights(blocks: ReadonlyArray<Pick<StepBlock, 'plannedDistanceKm' | 'plannedTimeSeconds' | 'actualDistanceKm' | 'actualTimeSeconds'>>): number[] {
  const distance = blocks.map((block) => block.plannedDistanceKm ?? block.actualDistanceKm);
  if (blocks.length > 0 && distance.every((value) => value != null)) return distance as number[];
  const time = blocks.map((block) => block.plannedTimeSeconds ?? block.actualTimeSeconds);
  if (blocks.length > 0 && time.every((value) => value != null)) return time as number[];
  // Mixed units: express time-only steps in km at the pace of the steps that have both.
  let km = 0;
  let seconds = 0;
  blocks.forEach((block, index) => {
    if (distance[index] != null && time[index] != null) { km += distance[index] as number; seconds += time[index] as number; }
  });
  const secondsPerKm = km > 0 ? seconds / km : 360;
  return blocks.map((block, index) => distance[index] ?? ((time[index] ?? 0) / secondsPerKm));
}

/** Two work steps with different pace targets at least (more than a second apart): separate segments, not reps. */
function workTargetsDiffer(blocks: ReadonlyArray<StepBlock>): boolean {
  const mids = blocks
    .filter((block) => block.kind === 'work' && !block.oneSided && block.targetUnit === 'pace' && block.targetFast != null && block.targetSlow != null)
    .map((block) => ((block.targetFast as number) + (block.targetSlow as number)) / 2);
  return mids.some((mid) => Math.abs(mid - mids[0]) > 1);
}

export function buildStepBlocks(
  groups: ReadonlyArray<WorkoutStepGroupDto>,
  complianceSteps: ReadonlyMap<number, WorkoutComplianceStepDto>,
): StepBlock[] {
  let repNumber = 0;
  const repeats = buildRepeatContextMap([...groups]);
  const blocks: StepBlock[] = groups.map((group) => {
    const kind = blockKind(group);
    const repeat = repeats.get(group.stepIndex);
    const step = complianceSteps.get(group.stepIndex);
    const easy = getOneSidedPaceTarget(step);
    const paceRange = easy?.range ?? getPlannedPaceRange(group);
    const stepIsHr = step?.targetType === 'heart_rate';
    const low = positive(step?.targetLow);
    const high = positive(step?.targetHigh) ?? low;
    let targetUnit: StepBlock['targetUnit'] = null;
    let targetFast: number | null = null;
    let targetSlow: number | null = null;
    if (stepIsHr && low != null && high != null) {
      targetUnit = 'hr';
      targetFast = Math.min(low, high);
      targetSlow = Math.max(low, high);
    } else if (paceRange) {
      targetUnit = 'pace';
      targetFast = paceRange.fastestSeconds;
      targetSlow = paceRange.slowestSeconds;
    } else if (step?.targetType === 'pace' && low != null && high != null) {
      targetUnit = 'pace';
      targetFast = Math.min(low, high);
      targetSlow = Math.max(low, high);
    }
    const hasActual = group.hasActualData && group.hasReliableMapping !== false;
    const actualPace = hasActual ? getActualPaceSecondsForDisplay(group) : null;
    // "Not done" only when nothing was recorded: a step the server called missed (older rule, under 50%)
    // but that has data is judged here by its pace and shown as done in part.
    const ranSome = hasActual && (positive(group.actualSummary?.distanceKm) != null || positive(group.actualSummary?.timeSeconds) != null);
    const judgedStep = step?.result === 'missed' && ranSome ? null : step;
    const status = resolveStepStatus(group, judgedStep, { actualPaceSeconds: actualPace, range: paceRange });
    const deviation = status === 'not_run' || targetUnit === null
      ? null
      : status === 'in_range' ? 0 : finite(judgedStep?.deviationSeconds) ? judgedStep.deviationSeconds : null;
    if (kind === 'work') repNumber += 1;
    return {
      key: `step-${group.stepIndex}`,
      stepIndex: group.stepIndex,
      kind,
      repNumber: kind === 'work' ? repNumber : null,
      floatFeel: kind === 'recovery' ? floatOf(group.plannedNotes) : null,
      restKind: kind === 'recovery' ? (normalizeWorkoutStepType(group.intensity) === 'Rest' ? 'rest' : 'recover') : null,
      targetLabel: kind === 'work' ? paceLabelOf(group.plannedNotes) : null,
      status,
      splitLabel: formatWorkoutSplit(group),
      plannedDistanceKm: positive(group.plannedDistanceKm),
      plannedTimeSeconds: positive(group.plannedTimeSeconds),
      actualDistanceKm: hasActual ? positive(group.actualSummary?.distanceKm) : null,
      actualTimeSeconds: hasActual ? positive(group.actualSummary?.timeSeconds) : null,
      targetUnit,
      targetFast,
      targetSlow,
      oneSided: easy != null,
      actualPaceSeconds: actualPace,
      avgHr: hasActual ? positive(group.actualSummary?.avgHr) : null,
      deviation,
      tolerance: targetUnit !== null && finite(judgedStep?.tolerance) && judgedStep.tolerance > 0 ? judgedStep.tolerance : null,
      widthPercent: 0,
      completionShare: null,
      partial: false,
      endedByLap: hasActual && lastLapIsManual(group),
      workLabel: 'rep' as const,
      ...(repeat ? { repeat: { parentStepIndex: repeat.parentStepIndex, iteration: repeat.iterationIndex, count: repeat.repeatCount } } : {}),
      ...(hasActual && group.actualLaps?.length ? { laps: group.actualLaps } : {}),
    };
  });
  const widths = relativeWidths(blockWeights(blocks));
  const workLabel = workTargetsDiffer(blocks) ? 'segment' : 'rep';
  return blocks.map((block, index) => {
    const share = block.status === 'not_run' ? null : completionShareOf(block);
    const partial = share != null && share < PARTIAL_BELOW;
    return { ...block, widthPercent: widths[index], completionShare: share, partial, endedByLap: partial && block.endedByLap, workLabel };
  });
}

// The watch ends a timed or distance step early only when the lap button is pressed (FIT lap trigger "Manual").
function lastLapIsManual(group: WorkoutStepGroupDto): boolean {
  const laps = group.actualLaps ?? [];
  if (laps.length === 0) return false;
  const last = laps.reduce((latest, lap) => (lap.lapIndex > latest.lapIndex ? lap : latest));
  return (last.lapTrigger ?? '').toLowerCase() === 'manual';
}

export type RepsSummary = {
  /** Work reps that have a judgement (a target and a recorded result). */
  judged: number;
  inRange: number;
  total: number;
};

/** Work reps in range out of the judged work reps (counted from the backend's per-step results). */
export function summarizeReps(blocks: ReadonlyArray<StepBlock>): RepsSummary {
  const work = blocks.filter((block) => block.kind === 'work');
  const judged = work.filter((block) => block.status === 'in_range' || block.status === 'slight' || block.status === 'big' || block.status === 'not_run');
  return {
    total: work.length,
    judged: judged.length,
    inRange: work.filter((block) => block.status === 'in_range').length,
  };
}

export type RepPaceSummary = {
  actualSeconds: number | null;
  targetFast: number | null;
  targetSlow: number | null;
};

/** Distance-weighted actual pace of the work reps and the envelope of their pace targets. */
export function summarizeRepPace(blocks: ReadonlyArray<StepBlock>): RepPaceSummary {
  let seconds = 0;
  let km = 0;
  let fast: number | null = null;
  let slow: number | null = null;
  for (const block of blocks) {
    if (block.kind !== 'work') continue;
    if (block.actualDistanceKm != null && block.actualTimeSeconds != null) { km += block.actualDistanceKm; seconds += block.actualTimeSeconds; }
    if (block.targetUnit === 'pace' && block.targetFast != null && block.targetSlow != null) {
      fast = fast == null ? block.targetFast : Math.min(fast, block.targetFast);
      slow = slow == null ? block.targetSlow : Math.max(slow, block.targetSlow);
    }
  }
  return { actualSeconds: km > 0 ? seconds / km : null, targetFast: fast, targetSlow: slow };
}

/** Which work reps keep their label under the strip when the blocks are narrow (every nth). */
export function visibleRepLabels(repCount: number, narrowestWorkBlockPx: number, labelWidthPx: number): boolean[] {
  const every = labelEvery(narrowestWorkBlockPx, labelWidthPx);
  return Array.from({ length: repCount }, (_, index) => index % every === 0);
}

/** Bar length for the deviation column as a 0-1 share of the half-width; scaled to the worst step. */
export function deviationShare(deviation: number | null | undefined, maxAbs: number): number {
  if (!finite(deviation) || deviation === 0 || !(maxAbs > 0)) return 0;
  return Math.max(0.12, Math.min(1, Math.abs(deviation) / maxAbs));
}

export function maxAbsDeviation(blocks: ReadonlyArray<Pick<StepBlock, 'deviation'>>): number {
  return Math.max(10, ...blocks.map((block) => (finite(block.deviation) ? Math.abs(block.deviation) : 0)));
}

/** "+8" / "−12" (true minus sign); empty for zero or unknown. */
export function formatSignedSeconds(deviation: number | null | undefined): string {
  if (!finite(deviation)) return '';
  const rounded = Math.round(deviation);
  if (rounded === 0) return '';
  return `${rounded > 0 ? '+' : '−'}${Math.abs(rounded)}`;
}

/** Direction of a deviation: negative = faster/lower. */
export function deviationDirection(deviation: number | null | undefined): 'in' | 'fast' | 'slow' | null {
  if (!finite(deviation)) return null;
  const rounded = Math.round(deviation);
  return rounded === 0 ? 'in' : rounded < 0 ? 'fast' : 'slow';
}

export type PaceScale = {
  /** Fastest pace on the axis (top), s/km. */
  fast: number;
  /** Slowest pace on the axis (bottom), s/km. */
  slow: number;
  /** Grid paces from fast to slow, s/km. */
  ticks: number[];
};

/**
 * Pace axis for the planned-vs-actual strip: spans the pace targets and the paces run on steps with a target, on round
 * 15/30/60-second ticks. Steps without a target (a walk recovery) do not stretch it; they clamp to the floor. Null
 * when no step has a pace to show.
 */
export function buildPaceScale(blocks: ReadonlyArray<Pick<StepBlock, 'targetUnit' | 'targetFast' | 'targetSlow' | 'actualPaceSeconds' | 'status'>>): PaceScale | null {
  const values: number[] = [];
  for (const block of blocks) {
    const paced = block.targetUnit === 'pace';
    if (paced && finite(block.targetFast)) values.push(block.targetFast);
    if (paced && finite(block.targetSlow)) values.push(block.targetSlow);
    if (block.targetUnit && block.status !== 'not_run' && finite(block.actualPaceSeconds) && block.actualPaceSeconds > 0) values.push(block.actualPaceSeconds);
  }
  if (values.length === 0) {
    for (const block of blocks) if (finite(block.actualPaceSeconds) && block.actualPaceSeconds > 0) values.push(block.actualPaceSeconds);
  }
  if (values.length === 0) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min;
  const step = span <= 60 ? 15 : span <= 150 ? 30 : 60;
  const fast = Math.floor((min - 5) / step) * step;
  const slow = Math.ceil((max + 5) / step) * step;
  const ticks: number[] = [];
  for (let pace = fast; pace <= slow; pace += step) ticks.push(pace);
  return { fast, slow, ticks };
}

const REVIEW_TICK_STEPS = [15, 30, 60, 120];
const REVIEW_MAX_TICKS = 4;

/**
 * The review chart's pace axis, fitted to the run: its range comes from the warm-up, work and cool-down (targets and
 * paces run), not from recovery jogs, which sit low at the floor; a small margin instead of snapping to whole minutes,
 * and at most four round labels inside the range.
 */
export function buildReviewPaceScale(blocks: ReadonlyArray<Pick<StepBlock, 'kind' | 'targetUnit' | 'targetFast' | 'targetSlow' | 'actualPaceSeconds' | 'status'>>): PaceScale | null {
  const values: number[] = [];
  for (const block of blocks) {
    if (block.kind === 'recovery') continue;
    if (block.targetUnit === 'pace' && finite(block.targetFast) && block.targetFast > 0) values.push(block.targetFast);
    if (block.targetUnit === 'pace' && finite(block.targetSlow) && block.targetSlow > 0) values.push(block.targetSlow);
    if (block.status !== 'not_run' && finite(block.actualPaceSeconds) && block.actualPaceSeconds > 0) values.push(block.actualPaceSeconds);
  }
  if (values.length === 0) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const pad = Math.max(5, Math.round((max - min) * 0.08));
  const fast = min - pad;
  const slow = max + pad;
  const ticksFor = (step: number) => {
    const ticks: number[] = [];
    for (let pace = Math.ceil(fast / step) * step; pace <= slow; pace += step) ticks.push(pace);
    return ticks;
  };
  const step = REVIEW_TICK_STEPS.find((candidate) => ticksFor(candidate).length <= REVIEW_MAX_TICKS) ?? REVIEW_TICK_STEPS[REVIEW_TICK_STEPS.length - 1];
  const ticks = ticksFor(step);
  if (ticks.length === 0) ticks.push(Math.round((min + max) / 10) * 5);
  return { fast, slow, ticks };
}

/** Height of a pace on the strip in percent: faster is taller, the slowest axis pace is the floor (never below 4). */
export function paceHeightPercent(scale: PaceScale, paceSeconds: number): number {
  const share = (scale.slow - paceSeconds) / (scale.slow - scale.fast);
  return Math.max(4, Math.min(100, share * 100));
}
