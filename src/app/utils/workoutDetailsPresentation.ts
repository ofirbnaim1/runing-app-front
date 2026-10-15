import type { WorkoutStepGroupDto } from '../api/contracts';
import { formatPace, formatPaceRange } from './formatters.ts';

export function normalizeWorkoutStepType(intensity: string) {
  switch ((intensity || '').trim().toLowerCase()) {
    case 'warmup':
      return 'Warmup';
    case 'active':
    case 'main':
      return 'Run';
    case 'recovery':
      return 'Recovery';
    case 'cooldown':
      return 'Cooldown';
    case 'rest':
      return 'Rest';
    default:
      return 'Run';
  }
}

export function formatWorkoutSplit(group: WorkoutStepGroupDto) {
  const durationType = (group.durationType || '').trim().toLowerCase();

  if (durationType === 'time') {
    const totalSeconds = Math.round(group.plannedTimeSeconds || 0);
    if (totalSeconds <= 0) {
      return '—';
    }

    if (totalSeconds % 60 === 0) {
      return `${totalSeconds / 60} min`;
    }

    return `${totalSeconds} sec`;
  }

  if (durationType === 'distance') {
    const distanceKm = Number(group.plannedDistanceKm || 0);
    if (!Number.isFinite(distanceKm) || distanceKm <= 0) {
      return '—';
    }

    if (distanceKm < 1) {
      return `${Math.round(distanceKm * 1000)} m`;
    }

    const rounded = Math.round(distanceKm * 100) / 100;
    return `${Number.isInteger(rounded) ? rounded.toFixed(0) : rounded.toFixed(2).replace(/0+$/, '')} km`;
  }

  return '—';
}

function findPlannedPaceCandidate(group: WorkoutStepGroupDto) {
  const selectedSource = (group.selectedPlannedPaceSource || '').trim().toLowerCase();
  return group.plannedPaceCandidates.find(
    (candidate) => candidate.pace > 0 && candidate.source.trim().toLowerCase() === selectedSource,
  ) ?? group.plannedPaceCandidates.find((candidate) => candidate.pace > 0) ?? null;
}

export function getPlannedPaceSeconds(group: WorkoutStepGroupDto) {
  if (group.plannedPace > 0) {
    return group.plannedPace;
  }

  return findPlannedPaceCandidate(group)?.pace ?? null;
}

// Planned pace target in seconds per km; both bounds are equal for a single-value target.
export type PaceTargetRange = { fastestSeconds: number; slowestSeconds: number };

function toPaceTargetRange(...bounds: Array<number | null | undefined>): PaceTargetRange | null {
  const valid = bounds.filter((value): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0);
  if (valid.length === 0) return null;
  return { fastestSeconds: Math.min(...valid), slowestSeconds: Math.max(...valid) };
}

// Same source as getPlannedPaceSeconds, but keeps the plannedPaceMin/plannedPaceMax range.
export function getPlannedPaceRange(group: WorkoutStepGroupDto): PaceTargetRange | null {
  if (group.plannedPace > 0) {
    return toPaceTargetRange(group.plannedPaceMin, group.plannedPaceMax) ?? toPaceTargetRange(group.plannedPace);
  }

  const candidate = findPlannedPaceCandidate(group);
  if (!candidate) return null;
  return toPaceTargetRange(candidate.paceMin, candidate.paceMax) ?? toPaceTargetRange(candidate.pace);
}

export type PaceTargetStatus = 'on_target' | 'slow' | 'fast';
export type PaceTargetDelta = { status: PaceTargetStatus; deltaSeconds: number };

// A single-value target counts as met within +/-5 s/km, like the backend comparison
// (WorkoutPlannedVsActualMapper). A range target is met anywhere inside the range; outside it the
// delta is measured from the nearest bound.
export const SINGLE_TARGET_TOLERANCE_SECONDS = 5;

export function evaluatePaceAgainstTarget(actualPaceSeconds: number | null, target: PaceTargetRange | null): PaceTargetDelta | null {
  if (!target || actualPaceSeconds == null || !Number.isFinite(actualPaceSeconds) || actualPaceSeconds <= 0) {
    return null;
  }

  const actual = Math.round(actualPaceSeconds);
  const fastest = Math.round(target.fastestSeconds);
  const slowest = Math.round(target.slowestSeconds);
  const tolerance = fastest === slowest ? SINGLE_TARGET_TOLERANCE_SECONDS : 0;
  if (actual < fastest - tolerance) return { status: 'fast', deltaSeconds: actual - fastest };
  if (actual > slowest + tolerance) return { status: 'slow', deltaSeconds: actual - slowest };
  return { status: 'on_target', deltaSeconds: 0 };
}

export type PaceTargetDeltaView = {
  status: PaceTargetStatus | null;
  // Short visible value; always carries a symbol or sign so status never depends on color alone.
  text: string;
  word: string;
  description: string;
};

function formatDeltaClock(totalSeconds: number) {
  return `${Math.floor(totalSeconds / 60)}:${(totalSeconds % 60).toString().padStart(2, '0')}`;
}

export function describePaceTargetDelta(delta: PaceTargetDelta | null): PaceTargetDeltaView {
  if (!delta) {
    return { status: null, text: '—', word: '', description: 'No target comparison' };
  }

  if (delta.status === 'on_target') {
    return { status: 'on_target', text: '✓', word: 'on target', description: 'Within the target pace' };
  }

  const clock = formatDeltaClock(Math.abs(delta.deltaSeconds));
  if (delta.status === 'slow') {
    return { status: 'slow', text: `+${clock}`, word: 'slow', description: `${clock} per km slower than the target pace` };
  }

  return { status: 'fast', text: `−${clock}`, word: 'too fast', description: `${clock} per km faster than the target pace` };
}

export function getActualPaceSecondsForDisplay(group: WorkoutStepGroupDto) {
  if (!group.hasActualData) {
    return null;
  }

  if (group.actualPace > 0) {
    return group.actualPace;
  }

  if (group.actualSummary.distanceKm > 0 && group.actualSummary.timeSeconds > 0) {
    return group.actualSummary.timeSeconds / group.actualSummary.distanceKm;
  }

  return null;
}

export function getPlannedRestLabel(groups: WorkoutStepGroupDto[], runGroup: WorkoutStepGroupDto) {
  const runIndex = groups.findIndex((group) => group.stepIndex === runGroup.stepIndex);
  if (runIndex < 0) {
    return '—';
  }

  for (let index = runIndex + 1; index < groups.length; index += 1) {
    const candidate = groups[index];
    const candidateType = normalizeWorkoutStepType(candidate.intensity);
    const sameRepeatOccurrence = Boolean(
      runGroup.isInsideRepeat
      && candidate.isInsideRepeat
      && runGroup.repeatParentStepIndex === candidate.repeatParentStepIndex
      && runGroup.repeatIterationIndex === candidate.repeatIterationIndex,
    );

    if (runGroup.isInsideRepeat && !sameRepeatOccurrence) {
      break;
    }

    if (candidateType === 'Recovery' || candidateType === 'Rest') {
      if ((candidate.durationType || '').trim().toLowerCase() === 'time' && Math.round(candidate.plannedTimeSeconds || 0) === 60) {
        return '1:00';
      }
      return formatWorkoutSplit(candidate);
    }

    if (candidateType === 'Run') {
      break;
    }
  }

  return '—';
}

export function summarizeMainSetPaces(groups: WorkoutStepGroupDto[]) {
  let plannedWeightedSeconds = 0;
  let plannedWeightedFastest = 0;
  let plannedWeightedSlowest = 0;
  let plannedDistanceKm = 0;
  let actualTimeSeconds = 0;
  let actualDistanceKm = 0;

  for (const group of groups) {
    const plannedPace = getPlannedPaceSeconds(group);
    if (plannedPace) {
      const plannedDistance = group.plannedDistanceKm > 0
        ? group.plannedDistanceKm
        : group.plannedTimeSeconds > 0
          ? group.plannedTimeSeconds / plannedPace
          : 0;
      if (plannedDistance > 0) {
        const range = getPlannedPaceRange(group) ?? { fastestSeconds: plannedPace, slowestSeconds: plannedPace };
        plannedWeightedSeconds += plannedPace * plannedDistance;
        plannedWeightedFastest += range.fastestSeconds * plannedDistance;
        plannedWeightedSlowest += range.slowestSeconds * plannedDistance;
        plannedDistanceKm += plannedDistance;
      }
    }

    if (group.hasActualData && group.actualSummary.distanceKm > 0 && group.actualSummary.timeSeconds > 0) {
      actualTimeSeconds += group.actualSummary.timeSeconds;
      actualDistanceKm += group.actualSummary.distanceKm;
    }
  }

  const planned = plannedDistanceKm > 0 ? plannedWeightedSeconds / plannedDistanceKm : null;
  const plannedRange = plannedDistanceKm > 0
    ? { fastestSeconds: plannedWeightedFastest / plannedDistanceKm, slowestSeconds: plannedWeightedSlowest / plannedDistanceKm }
    : null;
  const actual = actualDistanceKm > 0 ? actualTimeSeconds / actualDistanceKm : null;
  const delta = describePaceTargetDelta(evaluatePaceAgainstTarget(actual, plannedRange));

  return {
    plannedSeconds: planned,
    actualSeconds: actual,
    plannedLabel: plannedRange ? formatPaceRange(plannedRange.fastestSeconds, plannedRange.slowestSeconds) : formatPace(planned),
    actualLabel: formatPace(actual),
    deltaLabel: delta.text,
    delta,
  };
}

export type SupportingPhaseKey = 'warmup' | 'rest' | 'cooldown';

export type SupportingPhaseSummary = {
  key: SupportingPhaseKey;
  label: string;
  distanceKm: number | null;
  timeSeconds: number | null;
  avgPaceSeconds: number | null;
};

const SUPPORTING_PHASES: { key: SupportingPhaseKey; label: string; types: string[] }[] = [
  { key: 'warmup', label: 'Warm-up', types: ['Warmup'] },
  { key: 'rest', label: 'Rests', types: ['Rest', 'Recovery'] },
  { key: 'cooldown', label: 'Cool-down', types: ['Cooldown'] },
];

// Actual totals for the planned warm-up, the rests between reps and the cool-down, each on its own.
// Only phases the plan contains are returned, in workout order.
export function summarizeSupportingPhases(groups: WorkoutStepGroupDto[]): SupportingPhaseSummary[] {
  return SUPPORTING_PHASES.flatMap(({ key, label, types }) => {
    const phaseGroups = groups.filter((group) => types.includes(normalizeWorkoutStepType(group.intensity)));
    if (phaseGroups.length === 0) return [];

    let distanceKm = 0;
    let timeSeconds = 0;
    for (const group of phaseGroups) {
      if (!group.hasActualData) continue;
      if (group.actualSummary.distanceKm > 0) distanceKm += group.actualSummary.distanceKm;
      if (group.actualSummary.timeSeconds > 0) timeSeconds += group.actualSummary.timeSeconds;
    }

    return [{
      key,
      label,
      distanceKm: distanceKm > 0 ? distanceKm : null,
      timeSeconds: timeSeconds > 0 ? timeSeconds : null,
      avgPaceSeconds: distanceKm > 0 && timeSeconds > 0 ? timeSeconds / distanceKm : null,
    }];
  });
}
