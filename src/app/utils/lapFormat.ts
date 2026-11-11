import type { WorkoutLapDto } from '../api/contracts';
import { formatDuration, formatDurationText, formatPace, formatPaceText } from './formatters';
import { formatLapTenths, lapSeconds } from './lapTime';

/** A recorded lap's duration; Garmin's "00:00" placeholder reads as "—". */
export function formatWorkoutLapDuration(lap: WorkoutLapDto) {
  if (lap.timeSeconds > 0) return formatLapTenths(lap) ?? formatDuration(lapSeconds(lap));
  const source = lap.time?.trim() || '';
  return source && source !== '00:00' && source !== '00:00:00' ? formatDurationText(source) : '—';
}

export function formatLapPace(lap: WorkoutLapDto) {
  if (lap.avgPace?.trim()) return formatPaceText(lap.avgPace);
  return formatPace(lap.distanceKm > 0 ? lapSeconds(lap) / lap.distanceKm : null);
}
