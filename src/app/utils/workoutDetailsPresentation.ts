import type { WorkoutLapDto, WorkoutStepGroupDto } from '../api/contracts';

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

export function formatPacePerKm(paceSeconds: number | null | undefined) {
  if (!Number.isFinite(paceSeconds) || Number(paceSeconds) <= 0) {
    return '—';
  }

  const rounded = Math.round(Number(paceSeconds));
  const minutes = Math.floor(rounded / 60);
  const seconds = rounded % 60;
  return `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}/km`;
}

export function getPlannedPaceSeconds(group: WorkoutStepGroupDto) {
  if (group.plannedPace > 0) {
    return group.plannedPace;
  }

  const selectedSource = (group.selectedPlannedPaceSource || '').trim().toLowerCase();
  const selectedCandidate = group.plannedPaceCandidates.find(
    (candidate) => candidate.pace > 0 && candidate.source.trim().toLowerCase() === selectedSource,
  );
  if (selectedCandidate) {
    return selectedCandidate.pace;
  }

  return group.plannedPaceCandidates.find((candidate) => candidate.pace > 0)?.pace ?? null;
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

export function formatPaceDelta(actualPaceSeconds: number | null, plannedPaceSeconds: number | null) {
  if (!actualPaceSeconds || !plannedPaceSeconds) {
    return '—';
  }

  const difference = Math.round(actualPaceSeconds - plannedPaceSeconds);
  if (difference === 0) {
    return '0:00';
  }

  const absolute = Math.abs(difference);
  const minutes = Math.floor(absolute / 60);
  const seconds = absolute % 60;
  return `${difference > 0 ? '+' : '-'}${minutes}:${seconds.toString().padStart(2, '0')}`;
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
        plannedWeightedSeconds += plannedPace * plannedDistance;
        plannedDistanceKm += plannedDistance;
      }
    }

    if (group.hasActualData && group.actualSummary.distanceKm > 0 && group.actualSummary.timeSeconds > 0) {
      actualTimeSeconds += group.actualSummary.timeSeconds;
      actualDistanceKm += group.actualSummary.distanceKm;
    }
  }

  const planned = plannedDistanceKm > 0 ? plannedWeightedSeconds / plannedDistanceKm : null;
  const actual = actualDistanceKm > 0 ? actualTimeSeconds / actualDistanceKm : null;

  return {
    plannedSeconds: planned,
    actualSeconds: actual,
    plannedLabel: formatPacePerKm(planned),
    actualLabel: formatPacePerKm(actual),
    deltaLabel: formatPaceDelta(actual, planned),
  };
}

export function summarizeSupportingActuals(groups: WorkoutStepGroupDto[], extraLaps: WorkoutLapDto[]) {
  let distanceKm = 0;
  let timeSeconds = 0;

  for (const group of groups) {
    if (!group.hasActualData) continue;
    if (group.actualSummary.distanceKm > 0) distanceKm += group.actualSummary.distanceKm;
    if (group.actualSummary.timeSeconds > 0) timeSeconds += group.actualSummary.timeSeconds;
  }

  for (const lap of extraLaps) {
    if (lap.distanceKm > 0) distanceKm += lap.distanceKm;
    if (lap.timeSeconds > 0) timeSeconds += lap.timeSeconds;
  }

  return {
    distanceKm: distanceKm > 0 ? distanceKm : null,
    timeSeconds: timeSeconds > 0 ? timeSeconds : null,
    avgPaceSeconds: distanceKm > 0 && timeSeconds > 0 ? timeSeconds / distanceKm : null,
  };
}
