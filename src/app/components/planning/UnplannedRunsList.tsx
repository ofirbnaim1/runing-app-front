import { useEffect, useMemo, useState } from 'react';
import { ChevronRight, Footprints } from 'lucide-react';
import { useNavigate } from 'react-router';
import { getCoachDayReport } from '../../api/coach';
import { toApiError } from '../../api/client';
import type { CoachDayReportResponse } from '../../api/day-report-contracts';
import { GlassCard, GlassEmptyState, GlassLoadingState, ToneBadge } from '../glass';
import { t, tn } from '../../i18n/i18n.ts';
import { withBackNavigation } from '../../navigation/backNavigation';
import { formatDistance, formatDuration, formatPace } from '../../utils/formatters';
import { formatDayLabel } from './schedule-weeks';
import { flattenUnplannedRuns, unplannedDays, type UnplannedRunRow } from './unplanned-runs';

// S7-08: runs nobody scheduled ("לא מתוכנן") in the chosen dates, one card per run.

const CONCURRENCY = 4;

export function UnplannedRunsList({
  clubId,
  today,
  dateFrom,
  dateTo,
  athleteId,
  groupId,
}: {
  clubId: string;
  today: string;
  dateFrom: string;
  dateTo: string;
  athleteId: string;
  groupId: string;
}) {
  const navigate = useNavigate();
  const { days, clamped } = useMemo(() => unplannedDays(dateFrom, dateTo, today), [dateFrom, dateTo, today]);
  const [reports, setReports] = useState<CoachDayReportResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    (async () => {
      const loaded: CoachDayReportResponse[] = [];
      let next = 0;
      let failure = '';
      const worker = async () => {
        while (!cancelled && next < days.length) {
          const day = days[next];
          next += 1;
          try {
            loaded.push(await getCoachDayReport(day));
          } catch (err) {
            failure = toApiError(err).message;
          }
        }
      };
      await Promise.all(Array.from({ length: Math.min(CONCURRENCY, days.length) }, worker));
      if (cancelled) return;
      setReports(loaded);
      setError(loaded.length === 0 ? failure : '');
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [days]);

  const rows = useMemo(() => flattenUnplannedRuns(reports, { athleteId, groupId }), [athleteId, groupId, reports]);

  const open = (row: UnplannedRunRow) => {
    navigate(`/workout/${row.run.activityId}`, {
      state: withBackNavigation(
        { clubId, athleteEmail: row.athleteEmail, source: 'coach-day-report', workoutTitle: row.run.name },
        { to: '/planning/assignments?view=list', label: t('Scheduled workouts') },
      ),
    });
  };

  if (loading) return <GlassLoadingState label={t('Loading…')} />;
  if (error) return <p className="m-0 text-missed" role="alert">{error}</p>;
  return (
    <div className="flex min-w-0 flex-col gap-3" data-testid="unplanned-runs">
      <p className="g-small g-sub m-0">
        {clamped ? t('Showing the last 31 days.') : t('Runs nobody scheduled.')}
        {' '}
        {tn(rows.length, '{count} run', '{count} runs')}
      </p>
      {rows.length === 0 ? (
        <GlassEmptyState icon={<Footprints />} title={t('No unplanned runs in these dates.')} />
      ) : (
        <ul className="m-0 grid min-w-0 list-none grid-cols-1 gap-2.5 p-0 lg:grid-cols-2">
          {rows.map((row) => (
            <li key={row.key} className="min-w-0">
              <GlassCard padding="sm" className="min-w-0">
                <button
                  type="button"
                  className="flex w-full min-w-0 items-center justify-between gap-3 text-start focus-visible:outline focus-visible:outline-2 focus-visible:outline-g-accent"
                  onClick={() => open(row)}
                  aria-label={t('Open unplanned run of {athlete}', { athlete: row.athleteName })}
                >
                  <span className="flex min-w-0 flex-col gap-1">
                    <span className="break-words font-semibold text-g-text">{row.athleteName}</span>
                    <span className="g-small g-muted">{formatDayLabel(row.date)}</span>
                    <span className="g-num text-g-text-2">
                      {formatDistance(row.run.distanceKm)} · {formatDuration(row.run.durationSeconds)}
                      {row.run.avgPaceSecondsPerKm ? ` · ${formatPace(row.run.avgPaceSecondsPerKm)}` : ''}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2">
                    <ToneBadge tone="neutral">{t('Unplanned')}</ToneBadge>
                    <ChevronRight className="h-4 w-4 text-g-muted rtl:rotate-180" aria-hidden="true" />
                  </span>
                </button>
              </GlassCard>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
