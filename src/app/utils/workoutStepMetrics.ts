import type { WorkoutStepGroupDto } from '../api/contracts';
import { formatDistanceKm, formatDurationHms } from './formatters.ts';

export const WORKOUT_COMPARISON_METRICS = [
  { key: 'distance', label: 'Distance', unit: 'km' },
  { key: 'time', label: 'Duration', unit: 'hh:mm:ss' },
  { key: 'pace', label: 'Pace', unit: '/km' },
  { key: 'hr', label: 'HR', unit: 'bpm' },
] as const;

export type ComparisonMetricKey = (typeof WORKOUT_COMPARISON_METRICS)[number]['key'];

export const ACTUAL_STEP_METRICS = [
  { key: 'duration', label: 'Duration' },
  { key: 'distance', label: 'Distance' },
] as const;

export type ActualStepMetricKey = (typeof ACTUAL_STEP_METRICS)[number]['key'];

type WorkoutStepActualMetricSource = Pick<WorkoutStepGroupDto, 'hasActualData' | 'actualSummary'>;

export function formatWorkoutStepActualMetric(
  group: WorkoutStepActualMetricSource,
  metric: ActualStepMetricKey,
) {
  if (!group.hasActualData) {
    return '—';
  }

  if (metric === 'duration') {
    if (group.actualSummary.timeSeconds > 0) {
      return formatDurationHms(group.actualSummary.timeSeconds);
    }

    return group.actualSummary.time?.trim() || '—';
  }

  if (group.actualSummary.distanceKm > 0) {
    return formatDistanceKm(group.actualSummary.distanceKm);
  }

  return '—';
}
