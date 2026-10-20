import type { WorkoutLapDto } from '../api/contracts';
import { formatDuration, formatDurationText, formatPace, formatPaceText } from './formatters';

/** A recorded lap's duration; Garmin's "00:00" placeholder reads as "—". */
export function formatWorkoutLapDuration(lap: WorkoutLapDto) {
  if (lap.timeSeconds > 0) return formatDuration(lap.timeSeconds);
  const source = lap.time?.trim() || '';
  return source && source !== '00:00' && source !== '00:00:00' ? formatDurationText(source) : '—';
}

export function formatLapPace(lap: WorkoutLapDto) {
  if (lap.avgPace?.trim()) return formatPaceText(lap.avgPace);
  return formatPace(lap.distanceKm > 0 ? lap.timeSeconds / lap.distanceKm : null);
}
