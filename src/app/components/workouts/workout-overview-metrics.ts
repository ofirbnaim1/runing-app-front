import { EMPTY_METRIC } from '../../utils/formatters.ts';
import { formatRunPace, getRunPaceSeconds } from '../../utils/paceMetrics.ts';

export const EMPTY_WORKOUT_METRIC = EMPTY_METRIC;

export type ActualRunMetrics = {
  hasActualMetrics: boolean;
  actualRunAvgPaceSecondsPerKm?: number | null;
};

// Run pace (run steps only, see utils/paceMetrics) for a row with recorded metrics.
export function getWorkoutOverviewRunPaceSeconds(row: ActualRunMetrics) {
  const paceSeconds = row.actualRunAvgPaceSecondsPerKm;
  return row.hasActualMetrics ? getRunPaceSeconds(paceSeconds) : null;
}

export function formatWorkoutOverviewRunPace(row: ActualRunMetrics) {
  return formatRunPace(getWorkoutOverviewRunPaceSeconds(row));
}
