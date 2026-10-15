import { t, tk } from '../i18n/i18n.ts';
import type { WorkoutStepGroupDto } from '../api/contracts';
import { EMPTY_METRIC, formatDistance, formatDuration, formatDurationText, formatPace } from './formatters.ts';

export const WORKOUT_COMPARISON_METRICS = [
  { key: 'distance', label: tk('Distance'), unit: tk('km') },
  { key: 'time', label: tk('Duration'), unit: 'h:mm:ss' },
  { key: 'pace', label: tk('Pace'), unit: tk('/km') },
  { key: 'hr', label: tk('HR'), unit: tk('bpm') },
] as const;

export type ComparisonMetricKey = (typeof WORKOUT_COMPARISON_METRICS)[number]['key'];

export type WorkoutComparisonMetricCell = {
  distanceKm: number | null;
  timeSeconds: number | null;
  paceSeconds: number | null;
  avgHr: number | null;
};

function formatRecordedDuration(totalSeconds: number | null | undefined) {
  return totalSeconds != null && totalSeconds > 0 ? formatDuration(totalSeconds) : EMPTY_METRIC;
}

function formatHeartRate(value: number | null | undefined) {
  if (!Number.isFinite(value) || (value ?? 0) <= 0) {
    return '—';
  }

  return `${Math.round(value ?? 0)} ${t('bpm')}`;
}

export function formatWorkoutComparisonMetric(
  metric: ComparisonMetricKey,
  cell: WorkoutComparisonMetricCell | null | undefined,
  _isSummary: boolean,
) {
  if (!cell) {
    return '—';
  }

  switch (metric) {
    case 'distance':
      return cell.distanceKm ? formatDistance(cell.distanceKm) : '—';
    case 'time':
      return formatRecordedDuration(cell.timeSeconds);
    case 'pace':
      return formatPace(cell.paceSeconds);
    case 'hr':
      return formatHeartRate(cell.avgHr);
    default:
      return '—';
  }
}

export const ACTUAL_STEP_METRICS = [
  { key: 'duration', label: tk('Duration') },
  { key: 'distance', label: tk('Distance') },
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
      return formatDuration(group.actualSummary.timeSeconds);
    }

    return formatDurationText(group.actualSummary.time);
  }

  if (group.actualSummary.distanceKm > 0) {
    return formatDistance(group.actualSummary.distanceKm);
  }

  return '—';
}
