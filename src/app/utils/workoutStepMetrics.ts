import type { WorkoutStepGroupDto } from '../api/contracts';
import { formatDistanceKm, formatDurationHms } from './formatters.ts';

export const WORKOUT_COMPARISON_METRICS = [
  { key: 'distance', label: 'Distance', unit: 'km' },
  { key: 'time', label: 'Duration', unit: 'hh:mm:ss' },
  { key: 'pace', label: 'Pace', unit: '/km' },
  { key: 'hr', label: 'HR', unit: 'bpm' },
] as const;

export type ComparisonMetricKey = (typeof WORKOUT_COMPARISON_METRICS)[number]['key'];

export type WorkoutComparisonMetricCell = {
  distanceKm: number | null;
  timeSeconds: number | null;
  paceSeconds: number | null;
  avgHr: number | null;
};

function formatFullDuration(totalSeconds: number | null | undefined) {
  if (!Number.isFinite(totalSeconds) || (totalSeconds ?? 0) <= 0) {
    return '—';
  }

  const safeSeconds = Math.max(0, Math.round(totalSeconds ?? 0));
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const seconds = safeSeconds % 60;
  return [hours, minutes, seconds].map((value) => value.toString().padStart(2, '0')).join(':');
}

function formatSegmentDuration(totalSeconds: number | null | undefined) {
  if (!Number.isFinite(totalSeconds) || (totalSeconds ?? 0) <= 0) {
    return '—';
  }

  return formatDurationHms(totalSeconds ?? 0);
}

function formatPaceFromSeconds(value: number | null | undefined) {
  if (!Number.isFinite(value) || (value ?? 0) <= 0) {
    return '—';
  }

  const rounded = Math.round(value ?? 0);
  const minutes = Math.floor(rounded / 60);
  const seconds = rounded % 60;
  return `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}/km`;
}

function formatHeartRate(value: number | null | undefined) {
  if (!Number.isFinite(value) || (value ?? 0) <= 0) {
    return '—';
  }

  return `${Math.round(value ?? 0)} bpm`;
}

export function formatWorkoutComparisonMetric(
  metric: ComparisonMetricKey,
  cell: WorkoutComparisonMetricCell | null | undefined,
  isSummary: boolean,
) {
  if (!cell) {
    return '—';
  }

  switch (metric) {
    case 'distance':
      return cell.distanceKm ? formatDistanceKm(cell.distanceKm) : '—';
    case 'time':
      return isSummary ? formatFullDuration(cell.timeSeconds) : formatSegmentDuration(cell.timeSeconds);
    case 'pace':
      return formatPaceFromSeconds(cell.paceSeconds);
    case 'hr':
      return formatHeartRate(cell.avgHr);
    default:
      return '—';
  }
}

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
