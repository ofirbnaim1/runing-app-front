import { ArrowRight } from 'lucide-react';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { formatAppDate, formatDistance, formatDuration, formatPaceText } from '../../utils/formatters';
import { CalendarMetricRow } from './CalendarMetricRow';
import { CalendarStatusBadge } from './CalendarStatusBadge';
import type { CalendarWorkoutItem } from './types';
import { getRunOriginLabel } from '../../utils/runningActivities';

type CalendarWorkoutCardProps = {
  workout: CalendarWorkoutItem;
  onOpen?: (workout: CalendarWorkoutItem) => void;
};

function metricValue(label: string, value: string) {
  return `${label}: ${value}`;
}

export function CalendarWorkoutCard({ workout, onOpen }: CalendarWorkoutCardProps) {
  const distance = metricValue('Distance', workout.distanceMeters && workout.distanceMeters > 0 ? formatDistance(workout.distanceMeters / 1000) : '—');
  const time = metricValue('Time', workout.durationSeconds ? formatDuration(workout.durationSeconds) : '—');
  const pace = workout.avgPace?.trim() ? metricValue('Pace', formatPaceText(workout.avgPace)) : null;
  const hr = typeof workout.avgHr === 'number' && workout.avgHr > 0 ? metricValue('HR', `${workout.avgHr} bpm`) : null;
  const canOpen = Boolean(
    (workout.actionType === 'viewDetails' && workout.activityId)
      || (workout.actionType === 'viewSchedule' && workout.assignedWorkoutId),
  );

  return (
    <Card className="w-full min-w-0 border-zinc-800 bg-zinc-900/60 p-4">
      <div className="flex min-w-0 flex-col gap-3">
        <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 space-y-1">
            <CalendarStatusBadge status={workout.primaryStatus} />
            {workout.primaryStatus === 'completed' ? (
              <span className="rounded-full border border-zinc-700 bg-zinc-900 px-2 py-0.5 text-[10px] font-medium text-zinc-300">
                {getRunOriginLabel(workout.origin)}
              </span>
            ) : null}
            <h3 className="break-words text-base font-semibold leading-6 text-zinc-100">{workout.title}</h3>
            <p className="text-sm text-zinc-400">{formatAppDate(workout.displayDate) || 'Date unavailable'}</p>
          </div>
          {canOpen ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-full shrink-0 border-zinc-700 sm:w-auto"
              onClick={() => onOpen?.(workout)}
            >
              {workout.actionType === 'viewDetails' ? 'View Details' : 'View Schedule'}
              <ArrowRight className="ml-2 h-4 w-4" />
            </Button>
          ) : null}
        </div>

        <CalendarMetricRow distance={distance} time={time} pace={pace} hr={hr} />
      </div>
    </Card>
  );
}
