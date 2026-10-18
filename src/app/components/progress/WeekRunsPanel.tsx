import type { WorkoutSummaryListItemDto } from '../../api/contracts';
import { readExecutionStatus } from '../../api/execution-status';
import { WorkoutRow } from '../glass';
import { formatAppDate, formatDistanceValue, formatWeekRangeCompact } from '../../utils/formatters';
import { formatAvgPace } from '../../utils/paceMetrics';
import { getRunDay } from '../../utils/weeklySummary';
import { t } from '../../i18n/i18n.ts';

type WeekRunsPanelProps = {
  weekStart: string;
  weekEnd: string;
  runs: WorkoutSummaryListItemDto[];
  onOpen: (run: WorkoutSummaryListItemDto) => void;
  onClose: () => void;
};

/** The runs of the week tapped in the chart: the same workout row used everywhere. */
export function WeekRunsPanel({ weekStart, weekEnd, runs, onOpen, onClose }: WeekRunsPanelProps) {
  return (
    <div className="g-tile flex min-w-0 flex-col gap-1" data-testid="week-runs-panel" role="region" aria-label={t('Runs of the selected week')}>
      <div className="flex items-center justify-between gap-3">
        <h3 className="g-label m-0"><bdi dir="ltr" className="g-num">{formatWeekRangeCompact(weekStart, weekEnd)}</bdi></h3>
        <button type="button" className="g-btn g-btn-sm min-h-11" onClick={onClose}>{t('Close')}</button>
      </div>
      {runs.length === 0 ? (
        <p className="t-small g-sub m-0">{t('No runs this week')}</p>
      ) : (
        <ul className="g-list m-0 list-none p-0">
          {runs.map((run) => {
            const pace = run.avgPace ? formatAvgPace(run.avgPace) : '';
            return (
              <li key={run.activityId}>
                <WorkoutRow
                  status={readExecutionStatus(run) ?? 'unplanned'}
                  name={run.workoutName}
                  distanceText={run.totalDistanceKm > 0 ? `${formatDistanceValue(run.totalDistanceKm)} ${t('km')}` : ''}
                  paceText={pace && pace !== '—' ? pace : ''}
                  meta={formatAppDate(getRunDay(run))}
                  onClick={() => onOpen(run)}
                />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
