// Pure helpers for D2 compliance on the Glass workout screens: score formatting, per-step result
// badges (joined to plannedVsActual.groups[] on stepIndex) and the pace-by-step chart geometry.
import { t } from '../i18n/i18n.ts';
import type {
  ActivityMatchSource,
  ComplianceSummaryDto,
  WorkoutComplianceDto,
  WorkoutComplianceStepDto,
  WorkoutStepGroupDto,
} from '../api/contracts';
import type { ExecutionStatus } from '../api/execution-status';
import {
  EASY_SLOWER_IS_FINE,
  describeOneSidedPaceDelta,
  describePaceTargetDelta,
  type PaceTargetDeltaView,
  evaluateOneSidedPace,
  evaluatePaceAgainstTarget,
  getActualPaceSecondsForDisplay,
  getPlannedPaceRange,
  normalizeWorkoutStepType,
  type OneSidedPaceTarget,
} from './workoutDetailsPresentation.ts';
import { formatPaceRange } from './formatters.ts';

export type ComplianceTone = 'actual' | 'partial' | 'missed' | 'planned' | 'neutral';

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** Whole-number score percent: `scorePercent`, else `score × 100`; null when absent. */
export function getComplianceScorePercent(compliance: Pick<ComplianceSummaryDto, 'score' | 'scorePercent'> | null | undefined): number | null {
  if (!compliance) return null;
  if (isFiniteNumber(compliance.scorePercent)) return Math.max(0, Math.round(compliance.scorePercent));
  if (isFiniteNumber(compliance.score)) return Math.max(0, Math.round(compliance.score * 100));
  return null;
}

/** Activity search sends `complianceScore` (0–1) instead of the summary object. */
export function scoreToPercent(score: number | null | undefined): number | null {
  return isFiniteNumber(score) ? Math.max(0, Math.round(score * 100)) : null;
}

/** 0–1 accuracy as a whole percent, null when absent. */
export function accuracyToPercent(value: number | null | undefined): number | null {
  return isFiniteNumber(value) ? Math.max(0, Math.min(100, Math.round(value * 100))) : null;
}

/** "Steps hit 4/6" style fraction, or null without both numbers. */
export function formatStepsFraction(hit: number | null | undefined, total: number | null | undefined): string | null {
  return isFiniteNumber(hit) && isFiniteNumber(total) && total > 0 ? `${hit}/${total}` : null;
}

/**
 * Status badge label with the compliance detail, e.g. "Partial · 4 of 6 steps". Only a partial run gets the count:
 * "Completed" stands alone (its duration-weighted status next to a plain step count read as a contradiction).
 * The status itself always comes from `executionStatus`.
 */
export function getStatusBadgeDetail(status: ExecutionStatus, compliance: ComplianceSummaryDto | null | undefined): string | null {
  if (status !== 'partial') return null;
  const hit = compliance?.stepsHit;
  const total = compliance?.stepsTotal;
  if (!isFiniteNumber(hit) || !isFiniteNumber(total) || total <= 0) return null;
  return t('Partial · {hit} of {total} steps', { hit, total });
}

export type ComplianceResultView = {
  label: string;
  tone: ComplianceTone;
  /** Screen-reader description. */
  description: string;
};

/**
 * Colour by result (backend contract): in_range hit, fast/slow and above/below range amber when
 * `paceScore` is 0.5 and red when it is 0, missed red.
 */
export function describeComplianceResult(step: WorkoutComplianceStepDto | null | undefined): ComplianceResultView | null {
  if (!step?.result) return null;
  const offTargetTone: ComplianceTone = isFiniteNumber(step.paceScore) && step.paceScore <= 0 ? 'missed' : 'partial';

  // Easy steps are one-sided: slower than the easy range is never a problem.
  if (step.oneSided === true && (step.result === 'in_range' || step.result === 'slow')) {
    return { label: t('Hit'), tone: 'actual', description: `${t('Within the easy range or slower.')} ${t(EASY_SLOWER_IS_FINE)}` };
  }

  switch (step.result) {
    case 'in_range':
      return { label: t('Hit'), tone: 'actual', description: t('Within the target range') };
    case 'fast':
      return { label: t('Fast'), tone: offTargetTone, description: t('Faster than the target range') };
    case 'slow':
      return { label: t('Slow'), tone: offTargetTone, description: t('Slower than the target range') };
    case 'above_range':
      return { label: t('Above'), tone: offTargetTone, description: t('Above the target heart-rate range') };
    case 'below_range':
      return { label: t('Below'), tone: offTargetTone, description: t('Below the target heart-rate range') };
    case 'missed':
      return { label: t('Missed'), tone: 'missed', description: t('Step not run') };
    case 'completion_only':
      return step.hit === false
        ? { label: t('Short'), tone: 'partial', description: t('Step not fully completed') }
        : { label: t('Done'), tone: 'actual', description: t('Step completed') };
    case 'no_target':
      return { label: t('No target'), tone: 'neutral', description: t('Step has no target') };
    case 'no_data':
      return { label: t('No data'), tone: 'neutral', description: t('No recorded data for this step') };
    default:
      return null;
  }
}

/** Indexes compliance steps by `stepIndex` (first entry wins) for the join with plannedVsActual groups. */
export function indexComplianceSteps(steps: ReadonlyArray<WorkoutComplianceStepDto> | null | undefined): Map<number, WorkoutComplianceStepDto> {
  const index = new Map<number, WorkoutComplianceStepDto>();
  (steps ?? []).forEach((step) => {
    if (isFiniteNumber(step?.stepIndex) && !index.has(step.stepIndex)) index.set(step.stepIndex, step);
  });
  return index;
}

function positivePace(value: number | null | undefined): number | null {
  return isFiniteNumber(value) && value > 0 ? value : null;
}

/**
 * An easy step's one-sided pace target (`oneSided` with a pace target): the easy range
 * targetLow..targetHigh (fast end .. planned pace) and its tolerance. Null for any other step.
 */
export function getOneSidedPaceTarget(step: WorkoutComplianceStepDto | null | undefined): OneSidedPaceTarget | null {
  if (!step || step.oneSided !== true) return null;
  if (step.targetType && step.targetType !== 'pace') return null;
  const low = positivePace(step.targetLow);
  const high = positivePace(step.targetHigh);
  const first = low ?? high;
  const second = high ?? low;
  if (first === null || second === null) return null;
  return {
    range: { fastestSeconds: Math.min(first, second), slowestSeconds: Math.max(first, second) },
    tolerance: isFiniteNumber(step.tolerance) && step.tolerance > 0 ? step.tolerance : null,
  };
}

/**
 * The row delta (✓ / +m:ss / −m:ss) from the backend's own per-step judgement, so the row, the status
 * badge and pace accuracy always agree (same target range and tolerance). Null when the step has no
 * comparable pace result; the caller then falls back to the client-side comparison.
 */
export function describeComplianceStepDelta(step: WorkoutComplianceStepDto | null | undefined): PaceTargetDeltaView | null {
  if (!step || step.targetType !== 'pace') return null;
  if (step.result !== 'in_range' && step.result !== 'fast' && step.result !== 'slow') return null;
  let deviation = step.deviationSeconds;
  if (!isFiniteNumber(deviation)) {
    const low = positivePace(step.targetLow);
    const high = positivePace(step.targetHigh) ?? low;
    const actual = positivePace(step.actualValue);
    if (low === null || high === null || actual === null) return null;
    deviation = actual < low ? actual - low : actual > high && step.oneSided !== true ? actual - high : 0;
  }
  const rounded = Math.round(deviation);
  if (step.result === 'in_range') {
    return describeOneSidedPaceDelta({ status: 'on_target', deltaSeconds: step.oneSided === true && rounded > 0 ? rounded : 0 });
  }
  if (rounded === 0) return null;
  return describePaceTargetDelta({ status: step.result === 'fast' ? 'fast' : 'slow', deltaSeconds: step.result === 'fast' ? -Math.abs(rounded) : Math.abs(rounded) });
}

/** One-sided targets by stepIndex (first entry wins), for the step table, the chart and the summary. */
export function indexOneSidedPaceTargets(steps: ReadonlyArray<WorkoutComplianceStepDto> | null | undefined): Map<number, OneSidedPaceTarget> {
  const index = new Map<number, OneSidedPaceTarget>();
  (steps ?? []).forEach((step) => {
    if (!isFiniteNumber(step?.stepIndex) || index.has(step.stepIndex)) return;
    const target = getOneSidedPaceTarget(step);
    if (target) index.set(step.stepIndex, target);
  });
  return index;
}

/** "Easy · 5:20–5:45 /km": an easy step's target always reads as a range. */
export function formatEasyTargetLabel(target: OneSidedPaceTarget): string {
  return t('Easy · {range}', { range: formatPaceRange(target.range.fastestSeconds, target.range.slowestSeconds) });
}

/** "Linked from your watch workout" / "Linked manually", or null when not linked. */
export function describeActivityMatchSource(source: ActivityMatchSource | null | undefined): string | null {
  const normalized = (source || '').trim().toLowerCase();
  if (normalized === 'fit_workout') return t('Linked from watch workout');
  if (normalized === 'manual') return t('Linked manually');
  return null;
}

export type PaceChartInput = {
  key: string;
  label: string;
  /** Actual pace in s/km, null when not run. */
  actualSeconds: number | null;
  /** Planned range in s/km (fastest, slowest), null without a pace target. */
  plannedFastest: number | null;
  plannedSlowest: number | null;
  tone: ComplianceTone;
  /** Average heart rate of the step's laps, when recorded. */
  avgHr?: number | null;
};

export type PaceChartBar = PaceChartInput & {
  /** Bar height as a 0–100 share of the plot (faster = taller). */
  actualPercent: number | null;
  /** Planned band as 0–100 shares: top (fast end) and bottom (slow end). */
  plannedTopPercent: number | null;
  plannedBottomPercent: number | null;
};

export type PaceChart = {
  bars: PaceChartBar[];
  /** Pace at the top (fastest) and bottom (slowest) of the plot, s/km. */
  fastestSeconds: number;
  slowestSeconds: number;
};

const MIN_BAR_PERCENT = 6;

/**
 * Maps paces onto a 0–100 plot where faster is taller. The scale spans every actual and planned
 * pace with a margin, so the slowest bar still shows. Returns null when there is nothing to plot.
 */
export function buildPaceChart(inputs: ReadonlyArray<PaceChartInput>): PaceChart | null {
  const values = inputs.flatMap((input) => [input.actualSeconds, input.plannedFastest, input.plannedSlowest])
    .filter((value): value is number => isFiniteNumber(value) && value > 0);
  if (values.length === 0 || inputs.every((input) => !isFiniteNumber(input.actualSeconds))) return null;

  const minValue = Math.min(...values);
  const maxValue = Math.max(...values);
  const margin = Math.max(10, (maxValue - minValue) * 0.15);
  const fastestSeconds = Math.max(1, minValue - margin);
  const slowestSeconds = maxValue + margin;
  const span = slowestSeconds - fastestSeconds;
  const toPercent = (seconds: number) => {
    const share = ((slowestSeconds - seconds) / span) * 100;
    return Math.round(Math.max(MIN_BAR_PERCENT, Math.min(100, share)) * 10) / 10;
  };

  return {
    fastestSeconds,
    slowestSeconds,
    bars: inputs.map((input) => {
      const hasActual = isFiniteNumber(input.actualSeconds) && input.actualSeconds > 0;
      const fast = isFiniteNumber(input.plannedFastest) && input.plannedFastest > 0 ? input.plannedFastest : null;
      const slow = isFiniteNumber(input.plannedSlowest) && input.plannedSlowest > 0 ? input.plannedSlowest : null;
      const top = fast ?? slow;
      const bottom = slow ?? fast;
      return {
        ...input,
        actualPercent: hasActual ? toPercent(input.actualSeconds as number) : null,
        plannedTopPercent: top != null ? toPercent(Math.min(top, bottom as number)) : null,
        plannedBottomPercent: bottom != null ? toPercent(Math.max(top as number, bottom)) : null,
      };
    }),
  };
}

export type ComplianceSummaryView = {
  percent: number | null;
  /** "4/6" active steps hit. */
  stepsHitLabel: string | null;
  stepsHit: number | null;
  stepsTotal: number | null;
  /** "7/8" steps completed (any step type). */
  stepsCompletedLabel: string | null;
  paceAccuracyPercent: number | null;
  distanceAccuracyPercent: number | null;
  plannedDistanceKm: number | null;
  /** Steps with result `missed`. */
  missedSteps: number;
  /** Steps flagged `tooFast`. */
  tooFastSteps: number;
};

/** Everything the details screen shows about D2 compliance; null when the API sent none. */
export function buildComplianceSummaryView(compliance: WorkoutComplianceDto | null | undefined): ComplianceSummaryView | null {
  if (!compliance) return null;
  const percent = getComplianceScorePercent(compliance);
  const steps = compliance.steps ?? [];
  const view: ComplianceSummaryView = {
    percent,
    stepsHitLabel: formatStepsFraction(compliance.stepsHit, compliance.stepsTotal),
    stepsHit: isFiniteNumber(compliance.stepsHit) ? compliance.stepsHit : null,
    stepsTotal: isFiniteNumber(compliance.stepsTotal) ? compliance.stepsTotal : null,
    stepsCompletedLabel: formatStepsFraction(compliance.stepsCompleted, compliance.stepsCount),
    paceAccuracyPercent: accuracyToPercent(compliance.paceAccuracy),
    distanceAccuracyPercent: accuracyToPercent(compliance.distanceAccuracy),
    plannedDistanceKm: isFiniteNumber(compliance.plannedDistanceKm) && compliance.plannedDistanceKm > 0 ? compliance.plannedDistanceKm : null,
    missedSteps: steps.filter((step) => step?.result === 'missed').length,
    tooFastSteps: steps.filter((step) => step?.tooFast === true).length,
  };
  const hasAnything = view.percent != null || view.stepsHitLabel != null || view.paceAccuracyPercent != null || view.distanceAccuracyPercent != null;
  return hasAnything ? view : null;
}

function getChartLabel(group: WorkoutStepGroupDto, runNumber: number, restNumber = 0) {
  const type = normalizeWorkoutStepType(group.intensity);
  if (type === 'Recovery' || type === 'Rest') return t('M{number}', { number: restNumber });
  if (type === 'Warmup') return t('WU');
  if (type === 'Cooldown') return t('CD');
  return t('R{number}', { number: runNumber });
}

/**
 * Chart inputs for the pace-by-step chart: warm-up, run and cool-down groups in order (recovery
 * and rest are left out). The tone follows the compliance result when there is one, else the
 * pace-vs-target evaluation.
 */
export function buildPaceChartInputs(
  groups: ReadonlyArray<WorkoutStepGroupDto>,
  complianceSteps: ReadonlyMap<number, WorkoutComplianceStepDto>,
  options: { includeActual: boolean; /** Fartlek: draw every rest segment too, not only the work. */ includeRecovery?: boolean },
): PaceChartInput[] {
  let runNumber = 0;
  let restNumber = 0;
  return groups
    .filter((group) => {
      const type = normalizeWorkoutStepType(group.intensity);
      return options.includeRecovery || (type !== 'Recovery' && type !== 'Rest');
    })
    .map((group) => {
      const stepType = normalizeWorkoutStepType(group.intensity);
      if (stepType === 'Run') runNumber += 1;
      if (stepType === 'Recovery' || stepType === 'Rest') restNumber += 1;
      const complianceStep = complianceSteps.get(group.stepIndex);
      // An easy step draws its easy range, so a slower bar still sits on target.
      const easy = getOneSidedPaceTarget(complianceStep);
      const range = easy?.range ?? getPlannedPaceRange(group);
      const actual = options.includeActual && group.hasReliableMapping !== false ? getActualPaceSecondsForDisplay(group) : null;
      const result = describeComplianceResult(complianceStep);
      let tone: ComplianceTone = 'neutral';
      if (result) tone = result.tone;
      else if (actual == null) tone = range ? 'missed' : 'neutral';
      else {
        const delta = easy ? evaluateOneSidedPace(actual, easy.range, easy.tolerance) : evaluatePaceAgainstTarget(actual, range);
        tone = !delta ? 'actual' : delta.status === 'on_target' ? 'actual' : 'partial';
      }
      return {
        key: `step-${group.stepIndex}`,
        label: getChartLabel(group, runNumber, restNumber),
        actualSeconds: actual,
        plannedFastest: range?.fastestSeconds ?? null,
        plannedSlowest: range?.slowestSeconds ?? null,
        tone,
        avgHr: options.includeActual && group.actualSummary?.avgHr > 0 ? Math.round(group.actualSummary.avgHr) : null,
      };
    });
}
