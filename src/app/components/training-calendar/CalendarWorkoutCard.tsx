import { t } from '../../i18n/i18n.ts';
import { ArrowRight } from 'lucide-react';
import { StatusBadge, StatTile, ToneBadge } from '../glass';
import { formatDistanceValue, formatDuration } from '../../utils/formatters';
import { AVG_PACE_LABEL, formatAvgPace } from '../../utils/paceMetrics';
import type { CalendarWorkoutItem } from './types';

type CalendarWorkoutCardProps = {
  workout: CalendarWorkoutItem;
  onOpen?: (workout: CalendarWorkoutItem) => void;
  /** Show the planned step summary as a list (desktop side panel). */
  showSteps?: boolean;
};

export function canOpenCalendarWorkout(workout: CalendarWorkoutItem) {
  return Boolean(
    (workout.actionType === 'viewDetails' && workout.activityId)
      || (workout.actionType === 'viewSchedule' && workout.assignedWorkoutId),
  );
}

function splitTargetSummary(summary: string) {
  return summary
    .split(' / ')
    .map((part) => part.trim())
    .filter(Boolean);
}

export function CalendarWorkoutCard({ workout, onOpen, showSteps = true }: CalendarWorkoutCardProps) {
  const isPlan = Boolean(workout.assignedWorkoutId);
  const isRun = workout.primaryStatus === 'completed';
  const hasDistance = Boolean(workout.distanceMeters && workout.distanceMeters > 0);
  const hasDuration = Boolean(workout.durationSeconds && workout.durationSeconds > 0);
  const pace = workout.avgPace?.trim() ? formatAvgPace(workout.avgPace) : '';
  const steps = showSteps && !isRun ? splitTargetSummary(workout.targetSummary) : [];
  const canOpen = canOpenCalendarWorkout(workout);

  return (
    <article className="flex min-w-0 flex-col gap-4">
      <div className="flex min-w-0 flex-col gap-2">
        <h3 className="g-h2 break-words">{workout.title}</h3>
        <div className="flex flex-wrap items-center gap-2">
          {workout.executionStatus ? <StatusBadge status={workout.executionStatus} /> : null}
          {isPlan ? <ToneBadge tone="neutral" plain>{t('Coach plan')}</ToneBadge> : null}
          {!isPlan && !workout.executionStatus ? <ToneBadge tone="neutral" plain>{t('Unplanned')}</ToneBadge> : null}
          {workout.compliancePercent !== null ? (
            <ToneBadge tone="neutral" plain title={t('How closely the run followed the plan')}>
              {t('{percent}% compliance', { percent: workout.compliancePercent })}
            </ToneBadge>
          ) : null}
        </div>
      </div>

      {hasDistance || hasDuration || pace ? (
        <div className="flex flex-wrap gap-x-7 gap-y-3">
          {hasDistance ? (
            <StatTile
              variant="none"
              label={isRun ? t('Distance') : t('Est. distance')}
              value={formatDistanceValue((workout.distanceMeters ?? 0) / 1000)}
              unit={` ${t('km')}`}
            />
          ) : null}
          {hasDuration ? (
            <StatTile variant="none" label={isRun ? t('Duration') : t('Est. duration')} value={formatDuration(workout.durationSeconds)} />
          ) : null}
          {pace && isRun ? <StatTile variant="none" label={t(AVG_PACE_LABEL)} value={pace} /> : null}
        </div>
      ) : null}

      {steps.length > 0 ? (
        <ul className="g-list m-0 list-none p-0" aria-label={t('Planned steps')}>
          {steps.map((step, index) => (
            <li key={`${step}-${index}`} className="flex min-w-0 items-center gap-3 border-b border-g-hair-soft py-2.5 last:border-0">
              <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-planned" />
              <span className="min-w-0 break-words text-[14px] text-g-text">{step}</span>
            </li>
          ))}
        </ul>
      ) : null}

      {canOpen ? (
        <button type="button" className="g-btn g-btn-accent g-btn-block" onClick={() => onOpen?.(workout)}>
          {workout.actionType === 'viewDetails' ? t('Open run') : t('Open workout')}
          <ArrowRight aria-hidden="true" className="h-4 w-4 rtl:rotate-180" />
        </button>
      ) : null}
    </article>
  );
}
