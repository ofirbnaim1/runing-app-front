import { Link } from 'react-router';
import type { WorkoutSummaryListItemDto } from '../../api/contracts';
import { readExecutionStatus } from '../../api/execution-status';
import { formatDistanceValue } from '../../utils/formatters';
import { formatAvgPace } from '../../utils/paceMetrics';
import { GlassCard, WorkoutRow } from '../glass';
import { cn } from '../ui/utils';
import { t } from '../../i18n/i18n.ts';

type RecentRunsCardProps = {
  runs: WorkoutSummaryListItemDto[];
  onOpen: (run: WorkoutSummaryListItemDto) => void;
  /** Day label of a run: "Yesterday", "Tuesday". */
  formatDay: (run: WorkoutSummaryListItemDto) => string;
  /** Whether the coach wrote on this run and the athlete has not read it. */
  isUnread: (run: WorkoutSummaryListItemDto) => boolean;
  className?: string;
};

/** The last runs in the standard workout row, and "All" to the full list. */
export function RecentRunsCard({ runs, onOpen, formatDay, isUnread, className }: RecentRunsCardProps) {
  return (
    <GlassCard as="section" aria-labelledby="recent-workouts-heading" className={cn('flex min-w-0 flex-col gap-1', className)} data-testid="recent-runs">
      <div className="flex items-center justify-between gap-3">
        <h2 id="recent-workouts-heading" className="g-label m-0">{t('Recent runs')}</h2>
        <Link to="/workouts" className="g-link inline-flex min-h-[44px] items-center t-small" data-testid="recent-runs-all">{t('All')}</Link>
      </div>
      {runs.length > 0 ? (
        <ul className="g-list m-0 list-none p-0">
          {runs.map((run) => {
            const status = readExecutionStatus(run) ?? 'unplanned';
            const distance = run.totalDistanceKm > 0 ? `${formatDistanceValue(run.totalDistanceKm)} ${t('km')}` : '';
            const pace = run.avgPace ? formatAvgPace(run.avgPace) : '';
            return (
              <li key={run.activityId}>
                <WorkoutRow
                  status={status}
                  name={run.workoutName}
                  distanceText={distance}
                  paceText={pace && pace !== '—' ? pace : ''}
                  meta={(
                    <>
                      {isUnread(run) ? <span className="me-1.5 inline-block h-2 w-2 rounded-full bg-[var(--g-accent)] align-middle" role="img" aria-label={t('Unread messages')} /> : null}
                      {formatDay(run)}
                    </>
                  )}
                  onClick={() => onOpen(run)}
                />
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="g-small g-sub m-0">{t('No synced runs yet.')}</p>
      )}
    </GlassCard>
  );
}
