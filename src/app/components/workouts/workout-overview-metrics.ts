import { EMPTY_METRIC, formatPace } from '../../utils/formatters.ts';

export const EMPTY_WORKOUT_METRIC = EMPTY_METRIC;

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
  return formatPace(getWorkoutOverviewRunPaceSeconds(row));
}
