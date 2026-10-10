import type { ResolvedWorkoutStep, WorkoutStep } from '../../api/planning-contracts.ts';
import { formatVdotTargetLabel, isVdotTarget } from './vdot-targets.ts';

export function generateStepKey(stepType?: string) {
  const prefix = (stepType || 'step').toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'step';
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function cloneStepWithNewKeys(step: WorkoutStep): WorkoutStep {
  return {
    ...step,
    stepKey: generateStepKey(step.stepType),
    children: (step.children || []).map((child) => cloneStepWithNewKeys(child)),
  };
}

export function cloneStepsWithNewKeys(steps: WorkoutStep[]) {
  return (steps || []).map((step) => cloneStepWithNewKeys(step));
}

export type WorkoutTotals = {
  totalSeconds: number;
  totalMeters: number;
};

export type SmartWorkoutTotals = WorkoutTotals & {
  inferredSeconds: number;
  inferredMeters: number;
  estimated: boolean;
  partial: boolean;
  notes: string[];
  unresolvedTargets: string[];
  requiresAthleteContext: boolean;
  unresolvedTimeContributions: number;
  unresolvedDistanceContributions: number;
  canComputeReliableAveragePace: boolean;
};

export type SmartWorkoutTotalsContext = {
  base10kPaceSeconds?: number | null;
};

export type StepCalculatedSummary = {
  stepKey: string;
  stepType: string;
  finalTimeSeconds: number;
  finalDistanceMeters: number;
  resolvedPaceSecondsPerKm: number | null;
  inferredTimeSeconds: number;
  inferredDistanceMeters: number;
  unresolvedTime: boolean;
  unresolvedDistance: boolean;
  children: StepCalculatedSummary[];
};

export type WorkoutEstimateAvailability = {
  leafStepCount: number;
  openStepCount: number;
  hasOnlyOpenSteps: boolean;
  hasOpenSteps: boolean;
};

function isLapButtonPressStep(step: WorkoutStep) {
  return step.stepType !== 'repeat' && step.advancementType === 'lap_button_press';
}

function collectEstimateAvailability(step: WorkoutStep): Pick<WorkoutEstimateAvailability, 'leafStepCount' | 'openStepCount'> {
  if (step.stepType === 'repeat') {
    return (step.children || []).reduce(
      (acc, child) => {
        const childAvailability = collectEstimateAvailability(child);
        acc.leafStepCount += childAvailability.leafStepCount;
        acc.openStepCount += childAvailability.openStepCount;
        return acc;
      },
      { leafStepCount: 0, openStepCount: 0 },
    );
  }

  return {
    leafStepCount: 1,
    openStepCount: isLapButtonPressStep(step) ? 1 : 0,
  };
}

export function getWorkoutEstimateAvailability(steps: WorkoutStep[]): WorkoutEstimateAvailability {
  const totals = (steps || []).reduce(
    (acc, step) => {
      const current = collectEstimateAvailability(step);
      acc.leafStepCount += current.leafStepCount;
      acc.openStepCount += current.openStepCount;
      return acc;
    },
    { leafStepCount: 0, openStepCount: 0 },
  );

  return {
    ...totals,
    hasOnlyOpenSteps: totals.leafStepCount > 0 && totals.leafStepCount === totals.openStepCount,
    hasOpenSteps: totals.openStepCount > 0,
  };
}

function unitToSeconds(value: number, unit: string) {
  if (!Number.isFinite(value)) return 0;
  if (unit === 'minutes') return value * 60;
  if (unit === 'seconds') return value;
  return 0;
}

function unitToMeters(value: number, unit: string) {
  if (!Number.isFinite(value)) return 0;
  if (unit === 'km') return value * 1000;
  if (unit === 'meters') return value;
  return 0;
}

function parseFixedPaceSecondsPerKm(plannedNotes: string): number | null {
  const value = (plannedNotes || '').trim();
  if (!value) return null;
  const fixedPaceMatch = value.match(/^(\d{1,2}):([0-5]\d)(?::\d{2})?(?:\s*\/km)?$/i);
  if (!fixedPaceMatch) return null;

  const minutes = Number(fixedPaceMatch[1]);
  const seconds = Number(fixedPaceMatch[2]);
  if (!Number.isFinite(minutes) || !Number.isFinite(seconds)) return null;
  return minutes * 60 + seconds;
}

function parseRelativePaceSecondsPerKm(plannedNotes: string, base10kPaceSeconds?: number | null): number | null {
  const value = (plannedNotes || '').trim();
  if (!value) return null;
  const effort = value.toLowerCase();
  if (effort === 'walk') return 600;
  if (!base10kPaceSeconds || !Number.isFinite(base10kPaceSeconds) || base10kPaceSeconds <= 0) return null;
  if (effort === 'easy') return base10kPaceSeconds;
  if (effort === 'medium') {
    const resolved = base10kPaceSeconds - 30;
    return resolved > 0 ? resolved : null;
  }
  if (effort === 'fast') {
    const resolved = base10kPaceSeconds - 60;
    return resolved > 0 ? resolved : null;
  }

  const offsetMatch = value.match(/^pace\s*([+-])\s*(\d+)\s*s$/i);
  if (offsetMatch) {
    const sign = offsetMatch[1];
    const delta = Number(offsetMatch[2]);
    if (!Number.isFinite(delta)) return null;
    const resolved = sign === '+' ? base10kPaceSeconds + delta : base10kPaceSeconds - delta;
    return resolved > 0 ? resolved : null;
  }

  const paceIntensityMatch = value.match(/^pace\s*intensity\s*(\d+(?:\.\d+)?)%$/i);
  if (paceIntensityMatch) {
    const intensityPercent = Number(paceIntensityMatch[1]);
    if (!Number.isFinite(intensityPercent) || intensityPercent <= 0) return null;
    const resolved = base10kPaceSeconds / (intensityPercent / 100);
    return resolved > 0 ? resolved : null;
  }

  const relativePercentMatch = value.match(/^(\d+(?:\.\d+)?)\s*%\s*(easier|slower|harder|faster)$/i);
  if (relativePercentMatch) {
    const pct = Number(relativePercentMatch[1]);
    if (!Number.isFinite(pct)) return null;
    const direction = relativePercentMatch[2].toLowerCase();
    // Backward-compat interpretation: percentages persisted from the pace-intensity editor
    // are stored as easier/faster deltas. Convert back to pace intensity first.
    const intensity = direction === 'easier' || direction === 'slower' ? 100 - pct : 100 + pct;
    if (intensity <= 0) return null;
    const factor = 100 / intensity;
    const resolved = base10kPaceSeconds * factor;
    return resolved > 0 ? resolved : null;
  }

  return null;
}

function resolveStepPaceSecondsPerKm(step: WorkoutStep, context?: SmartWorkoutTotalsContext): number | null {
  const backendResolved = (step as Partial<ResolvedWorkoutStep>).resolvedPaceSecondsPerKm;
  if (backendResolved && Number.isFinite(backendResolved) && backendResolved > 0) return backendResolved;
  return parseFixedPaceSecondsPerKm(step.plannedNotes || '') ??
    parseRelativePaceSecondsPerKm(step.plannedNotes || '', context?.base10kPaceSeconds);
}

function accumulateStep(step: WorkoutStep): WorkoutTotals {
  const totals: WorkoutTotals = { totalSeconds: 0, totalMeters: 0 };

  if (step.stepType === 'repeat') {
    const repeatCount = Number.isFinite(step.repeatCount as number) ? Math.max(1, Number(step.repeatCount)) : 1;
    const childTotals = (step.children || []).reduce<WorkoutTotals>(
      (acc, child) => {
        const childValue = accumulateStep(child);
        acc.totalSeconds += childValue.totalSeconds;
        acc.totalMeters += childValue.totalMeters;
        return acc;
      },
      { totalSeconds: 0, totalMeters: 0 },
    );
    totals.totalSeconds += childTotals.totalSeconds * repeatCount;
    totals.totalMeters += childTotals.totalMeters * repeatCount;
    return totals;
  }

  const value = Number(step.durationValue);
  if (!Number.isFinite(value) || value <= 0) return totals;

  if (step.durationKind === 'time') {
    totals.totalSeconds += unitToSeconds(value, step.durationUnit);
  } else if (step.durationKind === 'distance') {
    totals.totalMeters += unitToMeters(value, step.durationUnit);
  }

  return totals;
}

function accumulateSmartStep(step: WorkoutStep, context?: SmartWorkoutTotalsContext): SmartWorkoutTotals {
  const totals: SmartWorkoutTotals = {
    totalSeconds: 0,
    totalMeters: 0,
    inferredSeconds: 0,
    inferredMeters: 0,
    estimated: false,
    partial: false,
    notes: [],
    unresolvedTargets: [],
    requiresAthleteContext: false,
    unresolvedTimeContributions: 0,
    unresolvedDistanceContributions: 0,
    canComputeReliableAveragePace: false,
  };

  if (step.stepType === 'repeat') {
    const repeatCount = Number.isFinite(step.repeatCount as number) ? Math.max(1, Number(step.repeatCount)) : 1;
    const children = step.children || [];
    children.forEach((child) => {
      const childTotals = accumulateSmartStep(child, context);
      totals.totalSeconds += childTotals.totalSeconds * repeatCount;
      totals.totalMeters += childTotals.totalMeters * repeatCount;
      totals.inferredSeconds += childTotals.inferredSeconds * repeatCount;
      totals.inferredMeters += childTotals.inferredMeters * repeatCount;
      totals.estimated = totals.estimated || childTotals.estimated;
      totals.partial = totals.partial || childTotals.partial;
      totals.notes.push(...childTotals.notes);
      totals.unresolvedTargets.push(...childTotals.unresolvedTargets);
      totals.requiresAthleteContext = totals.requiresAthleteContext || childTotals.requiresAthleteContext;
      totals.unresolvedTimeContributions += childTotals.unresolvedTimeContributions * repeatCount;
      totals.unresolvedDistanceContributions += childTotals.unresolvedDistanceContributions * repeatCount;
    });
    return totals;
  }

  const value = Number(step.durationValue);
  if (!Number.isFinite(value) || value <= 0) return totals;

  const paceSecondsPerKm = resolveStepPaceSecondsPerKm(step, context);

  if (step.durationKind === 'time') {
    const explicitSeconds = unitToSeconds(value, step.durationUnit);
    totals.totalSeconds += explicitSeconds;
    if (paceSecondsPerKm && explicitSeconds > 0) {
      const inferredMeters = (explicitSeconds / paceSecondsPerKm) * 1000;
      totals.totalMeters += inferredMeters;
      totals.inferredMeters += inferredMeters;
      totals.estimated = true;
    } else if (explicitSeconds > 0) {
      totals.partial = true;
      totals.unresolvedDistanceContributions += 1;
    }
  } else if (step.durationKind === 'distance') {
    const explicitMeters = unitToMeters(value, step.durationUnit);
    totals.totalMeters += explicitMeters;
    if (paceSecondsPerKm && explicitMeters > 0) {
      const inferredSeconds = (explicitMeters / 1000) * paceSecondsPerKm;
      totals.totalSeconds += inferredSeconds;
      totals.inferredSeconds += inferredSeconds;
      totals.estimated = true;
    } else if (explicitMeters > 0) {
      totals.partial = true;
      totals.unresolvedTimeContributions += 1;
    }
  }

  if (!paceSecondsPerKm && (isVdotTarget(step.plannedNotes) || /(pace\s*[+-]\s*\d+\s*s|pace\s*intensity\s*\d+(?:\.\d+)?%|\d+(?:\.\d+)?%\s*(faster|easier|slower|harder)|^(easy|medium|fast))$/i.test((step.plannedNotes || '').trim()))) {
    totals.partial = true;
    totals.notes.push('Relative pace targets could not be resolved without athlete/base pace context.');
    totals.unresolvedTargets.push(step.plannedNotes || 'relative pace target');
    totals.requiresAthleteContext = true;
  }

  return totals;
}

function calculateStepSummary(step: WorkoutStep, context?: SmartWorkoutTotalsContext): StepCalculatedSummary {
  if (step.stepType === 'repeat') {
    const repeatCount = Number.isFinite(step.repeatCount as number) ? Math.max(1, Number(step.repeatCount)) : 1;
    const childSummaries = (step.children || []).map((child) => calculateStepSummary(child, context));
    return {
      stepKey: step.stepKey,
      stepType: step.stepType,
      finalTimeSeconds: childSummaries.reduce((sum, child) => sum + child.finalTimeSeconds, 0) * repeatCount,
      finalDistanceMeters: childSummaries.reduce((sum, child) => sum + child.finalDistanceMeters, 0) * repeatCount,
      resolvedPaceSecondsPerKm: null,
      inferredTimeSeconds: childSummaries.reduce((sum, child) => sum + child.inferredTimeSeconds, 0) * repeatCount,
      inferredDistanceMeters: childSummaries.reduce((sum, child) => sum + child.inferredDistanceMeters, 0) * repeatCount,
      unresolvedTime: childSummaries.some((child) => child.unresolvedTime),
      unresolvedDistance: childSummaries.some((child) => child.unresolvedDistance),
      children: childSummaries,
    };
  }

  const value = Number(step.durationValue);
  const paceSecondsPerKm = resolveStepPaceSecondsPerKm(step, context);
  let explicitSeconds = 0;
  let explicitMeters = 0;
  let inferredSeconds = 0;
  let inferredMeters = 0;
  let unresolvedTime = false;
  let unresolvedDistance = false;

  if (Number.isFinite(value) && value > 0) {
    if (step.durationKind === 'time') {
      explicitSeconds = unitToSeconds(value, step.durationUnit);
      if (paceSecondsPerKm && explicitSeconds > 0) {
        inferredMeters = (explicitSeconds / paceSecondsPerKm) * 1000;
      } else {
        unresolvedDistance = true;
      }
    } else if (step.durationKind === 'distance') {
      explicitMeters = unitToMeters(value, step.durationUnit);
      if (paceSecondsPerKm && explicitMeters > 0) {
        inferredSeconds = (explicitMeters / 1000) * paceSecondsPerKm;
      } else {
        unresolvedTime = true;
      }
    }
  }

  return {
    stepKey: step.stepKey,
    stepType: step.stepType,
    finalTimeSeconds: explicitSeconds + inferredSeconds,
    finalDistanceMeters: explicitMeters + inferredMeters,
    resolvedPaceSecondsPerKm: paceSecondsPerKm,
    inferredTimeSeconds: inferredSeconds,
    inferredDistanceMeters: inferredMeters,
    unresolvedTime,
    unresolvedDistance,
    children: [],
  };
}

export function calculateWorkoutTotals(steps: WorkoutStep[]): WorkoutTotals {
  return (steps || []).reduce<WorkoutTotals>(
    (acc, step) => {
      const stepTotals = accumulateStep(step);
      acc.totalSeconds += stepTotals.totalSeconds;
      acc.totalMeters += stepTotals.totalMeters;
      return acc;
    },
    { totalSeconds: 0, totalMeters: 0 },
  );
}

// Used by workout preview today and intended for future planned-vs-actual Compare planned-side values.
export function calculateSmartWorkoutTotals(
  steps: WorkoutStep[],
  context?: SmartWorkoutTotalsContext,
): SmartWorkoutTotals {
  const totals = (steps || []).reduce<SmartWorkoutTotals>(
    (acc, step) => {
      const current = accumulateSmartStep(step, context);
      acc.totalSeconds += current.totalSeconds;
      acc.totalMeters += current.totalMeters;
      acc.inferredSeconds += current.inferredSeconds;
      acc.inferredMeters += current.inferredMeters;
      acc.estimated = acc.estimated || current.estimated;
      acc.partial = acc.partial || current.partial;
      acc.notes.push(...current.notes);
      acc.unresolvedTargets.push(...current.unresolvedTargets);
      acc.requiresAthleteContext = acc.requiresAthleteContext || current.requiresAthleteContext;
      acc.unresolvedTimeContributions += current.unresolvedTimeContributions;
      acc.unresolvedDistanceContributions += current.unresolvedDistanceContributions;
      return acc;
    },
    {
      totalSeconds: 0,
      totalMeters: 0,
      inferredSeconds: 0,
      inferredMeters: 0,
      estimated: false,
      partial: false,
      notes: [],
      unresolvedTargets: [],
      requiresAthleteContext: false,
      unresolvedTimeContributions: 0,
      unresolvedDistanceContributions: 0,
      canComputeReliableAveragePace: false,
    },
  );

  totals.canComputeReliableAveragePace =
    totals.totalSeconds > 0 &&
    totals.totalMeters > 0 &&
    totals.unresolvedTimeContributions === 0 &&
    totals.unresolvedDistanceContributions === 0;

  return totals;
}

export function calculateStepSummaries(
  steps: WorkoutStep[],
  context?: SmartWorkoutTotalsContext,
): StepCalculatedSummary[] {
  return (steps || []).map((step) => calculateStepSummary(step, context));
}

export function formatDuration(totalSeconds: number) {
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) return '—';
  const seconds = Math.round(totalSeconds);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainingSeconds = seconds % 60;
  return [hours, minutes, remainingSeconds].map((part) => String(part).padStart(2, '0')).join(':');
}

export function formatDistance(totalMeters: number) {
  if (!Number.isFinite(totalMeters) || totalMeters <= 0) return '—';
  if (totalMeters < 1000) return `${Math.round(totalMeters)} m`;

  const km = totalMeters / 1000;
  return `${km.toFixed(2)} km`;
}

export function formatPace(secondsPerKm: number) {
  if (!Number.isFinite(secondsPerKm) || secondsPerKm <= 0) return '—';
  const total = Math.round(secondsPerKm);
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')} /km`;
}

export function formatCoachTargetDisplay(plannedNotes: string) {
  const value = (plannedNotes || '').trim();
  if (!value) return 'No target';

  if (isVdotTarget(value)) {
    return `VDOT ${formatVdotTargetLabel(value)}`;
  }

  const fixedPaceMatch = value.match(/^(\d{1,2}):([0-5]\d)(?::\d{2})?(?:\s*\/km)?$/i);
  if (fixedPaceMatch) {
    return `${fixedPaceMatch[1].padStart(2, '0')}:${fixedPaceMatch[2]} /km`;
  }

  const paceOffsetMatch = value.match(/^pace\s*([+-])\s*(\d+)\s*s$/i);
  if (paceOffsetMatch) {
    return `pace ${paceOffsetMatch[1]}${paceOffsetMatch[2]}s`;
  }

  const paceIntensityMatch = value.match(/^(\d+(?:\.\d+)?)\s*%\s*(easier|slower|harder|faster)$/i);
  if (paceIntensityMatch) {
    const delta = Number(paceIntensityMatch[1]);
    const direction = paceIntensityMatch[2].toLowerCase();
    const intensity = direction === 'easier' || direction === 'slower' ? 100 - delta : 100 + delta;
    return `Pace intensity ${Math.max(0, intensity)}%`;
  }

  const hrIntensityMatch = value.match(/^(?:(\d+(?:\.\d+)?)\s*%\s*hr|hr\s*(\d+(?:\.\d+)?)\s*%)$/i);
  if (hrIntensityMatch) {
    return `HR intensity ${Number(hrIntensityMatch[1] || hrIntensityMatch[2])}%`;
  }

  const hrRangeMatch = value.match(/^hr\s*(\d{2,3})\s*-\s*(\d{2,3})\s*bpm$/i);
  if (hrRangeMatch) {
    return `HR ${hrRangeMatch[1]}-${hrRangeMatch[2]} bpm`;
  }

  const hrBpmMatch = value.match(/^hr\s*(\d{2,3})\s*bpm$/i);
  if (hrBpmMatch) {
    return `HR ${hrBpmMatch[1]} bpm`;
  }

  const effortMatch = value.match(/^(easy|medium|fast)$/i);
  if (effortMatch) {
    const normalized = effortMatch[1].toLowerCase();
    return normalized[0].toUpperCase() + normalized.slice(1);
  }

  return value;
}
