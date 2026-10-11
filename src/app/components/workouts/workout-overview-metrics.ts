export const EMPTY_WORKOUT_METRIC = '\u2014';

export type ActualRunMetrics = {
  hasActualMetrics: boolean;
  actualRunAvgPaceSecondsPerKm?: number | null;
};

export function getWorkoutOverviewRunPaceSeconds(row: ActualRunMetrics) {
  const paceSeconds = row.actualRunAvgPaceSecondsPerKm;
  if (
    !row.hasActualMetrics
    || typeof paceSeconds !== 'number'
    || !Number.isFinite(paceSeconds)
    || paceSeconds <= 0
  ) {
    return null;
  }

  return paceSeconds;
}

export function formatWorkoutOverviewRunPace(row: ActualRunMetrics) {
  const paceSeconds = getWorkoutOverviewRunPaceSeconds(row);
  if (paceSeconds === null) return EMPTY_WORKOUT_METRIC;

  const roundedSeconds = Math.round(paceSeconds);
  const minutes = Math.floor(roundedSeconds / 60);
  const seconds = roundedSeconds % 60;
  return `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}/km`;
}
