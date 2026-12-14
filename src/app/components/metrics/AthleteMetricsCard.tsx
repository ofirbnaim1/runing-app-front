import { useCallback, useEffect, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { fetchCoachAthleteMetrics, type AthleteMetricsDto } from '../../api/athlete-metrics';
import { toApiError } from '../../api/client';
import { ltr, t } from '../../i18n/i18n.ts';
import {
  ATHLETE_METRIC_KEYS,
  buildMetricHistoryLines,
  describeDecision,
  formatPaceSeconds,
  isPaceMetric,
  metricLabel,
  pendingByMetric,
  sortPendingProposals,
  type MetricProposalDecision,
} from '../../utils/athleteMetrics';
import { isEndpointUnavailable } from '../../utils/coachGlass';
import { formatAppDate } from '../../utils/formatters';
import { easyHrBand } from '../coach-board/weekly-targets.ts';
import { GlassCard, KeyValueRow, StatTile, ToneBadge } from '../glass';
import { MetricProposalList } from './MetricProposalList';
import { MetricSourceBadge } from './MetricSourceBadge';

type State =
  | { status: 'loading' }
  | { status: 'unavailable' }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: AthleteMetricsDto };

type AthleteMetricsCardProps = {
  athleteId: string;
  /** Called after the coach approves a value, so the VDOT and zone cards can reload. */
  onApplied?: () => void;
};

/**
 * Coach athlete view: the four training anchors with where each value came from, the latest
 * Garmin readings, updates that wait for the coach, and the change history.
 */
export function AthleteMetricsCard({ athleteId, onApplied }: AthleteMetricsCardProps) {
  const [state, setState] = useState<State>({ status: 'loading' });
  const [notice, setNotice] = useState('');

  const load = useCallback(async (quiet = false) => {
    if (!quiet) setState({ status: 'loading' });
    try {
      const data = await fetchCoachAthleteMetrics(athleteId);
      setState({ status: 'ready', data });
    } catch (error) {
      setState(isEndpointUnavailable(error)
        ? { status: 'unavailable' }
        : { status: 'error', message: toApiError(error).message || t('Check your connection and try again.') });
    }
  }, [athleteId]);

  useEffect(() => {
    setNotice('');
    void load();
  }, [load]);

  const onDecided = (decision: MetricProposalDecision) => {
    setNotice(describeDecision(decision));
    void load(true);
    if (decision.kind === 'approved') onApplied?.();
  };

  // Hidden until the server offers it, so the page reads the same as before the backend ships.
  if (state.status === 'unavailable') return null;

  const data = state.status === 'ready' ? state.data : null;
  // The easy pace from the runs waits in the paces section, not here.
  const pending = data ? sortPendingProposals((data.pending ?? []).filter((item) => item.reason !== 'easy_runs')) : [];
  const pendingMap = pendingByMetric(pending);
  const history = data ? buildMetricHistoryLines(data.history ?? []) : [];
  const garmin = data?.garmin ?? null;
  // Always shown to the coach: the easy band every heart-rate run starts from (70% of the max HR, 5 bpm wide).
  const easyBand = easyHrBand(data?.current?.maxHr?.value);

  return (
    <GlassCard as="section" aria-labelledby="athlete-metrics" className="flex min-w-0 flex-col gap-3">
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
        <h2 className="g-label m-0" id="athlete-metrics">{t('Training metrics')}</h2>
        {pending.length > 0 ? <ToneBadge tone="partial">{t('{count} waiting', { count: pending.length })}</ToneBadge> : null}
      </div>

      {state.status === 'loading' ? <p className="g-small g-muted m-0" role="status">{t('Loading...')}</p> : null}
      {state.status === 'error' ? (
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <p className="g-small g-warn m-0" role="alert">{state.message}</p>
          <button type="button" className="g-btn g-btn-sm" onClick={() => void load()}>{t('Try again')}</button>
        </div>
      ) : null}

      {notice ? <p className="g-small m-0 text-g-accent" role="status">{notice}</p> : null}

      {data ? (
        <>
          <div className="grid min-w-0 grid-cols-2 gap-2 lg:grid-cols-4">
            {ATHLETE_METRIC_KEYS.map((metric) => {
              const current = data.current?.[metric] ?? null;
              const pace = isPaceMetric(metric);
              const value = current == null ? '—' : pace ? formatPaceSeconds(current.value) : String(Math.round(current.value));
              return (
                <StatTile
                  key={metric}
                  size="sm"
                  label={metricLabel(metric)}
                  value={<span dir="ltr">{value}</span>}
                  unit={current == null ? undefined : pace ? t('/km') : t('bpm')}
                  sub={current ? (
                    <span className="flex min-w-0 flex-wrap items-center gap-1.5">
                      <MetricSourceBadge source={current.source} />
                      {current.updatedAt ? <span className="g-muted">{formatAppDate(current.updatedAt)}</span> : null}
                    </span>
                  ) : t('Not set')}
                  hint={pendingMap[metric] ? t('Update waiting for approval') : undefined}
                />
              );
            })}
          </div>

          <div data-testid="easy-hr-band-row">
            <KeyValueRow
              label={t('Heart-rate band 70%')}
              value={easyBand
                ? t('{bpm} bpm', { bpm: ltr(`${easyBand.low}–${easyBand.high}`) })
                : t('Not set')}
            />
          </div>

          {garmin ? (
            <div className="flex min-w-0 flex-col gap-1.5">
              <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3">
                <h3 className="g-small m-0 font-medium text-g-text">{t('Latest from Garmin')}</h3>
                {garmin.updatedAt ? <span className="g-small g-muted">{t('Updated {date}', { date: formatAppDate(garmin.updatedAt) })}</span> : null}
              </div>
              {garmin.vo2Max != null ? (
                <KeyValueRow label="VO2max" value={garmin.vo2Max} hint={garmin.vo2MaxDate ? formatAppDate(garmin.vo2MaxDate) : undefined} />
              ) : null}
              {garmin.fitnessAge != null ? <KeyValueRow label={t('Fitness age')} value={garmin.fitnessAge} /> : null}
              {garmin.restingHr7d != null ? (
                <KeyValueRow
                  label={t('Resting HR, 7-day average')}
                  value={t('{bpm} bpm', { bpm: garmin.restingHr7d })}
                  hint={garmin.restingHrDate ? formatAppDate(garmin.restingHrDate) : undefined}
                />
              ) : null}
              {garmin.observedMaxHr != null ? (
                <KeyValueRow
                  label={t('Highest HR in a run')}
                  value={t('{bpm} bpm', { bpm: garmin.observedMaxHr })}
                  hint={garmin.observedMaxHrDate ? formatAppDate(garmin.observedMaxHrDate) : undefined}
                />
              ) : null}
            </div>
          ) : null}

          {pending.length > 0 ? (
            <div className="flex min-w-0 flex-col gap-1.5">
              <h3 className="g-small m-0 font-medium text-g-text">{t('Metric updates to approve')}</h3>
              <p className="g-small g-sub m-0">{t('Nothing changes in the profile or in workouts until you approve.')}</p>
              <MetricProposalList items={pending} onDecided={onDecided} />
            </div>
          ) : null}

          {history.length > 0 ? (
            <details className="group min-w-0">
              <summary className="g-small flex cursor-pointer list-none items-center gap-1.5 text-g-text-2 [&::-webkit-details-marker]:hidden">
                <ChevronDown className="h-4 w-4 shrink-0 transition-transform group-open:rotate-180" aria-hidden="true" />
                {t('Change history ({count})', { count: history.length })}
              </summary>
              <ul className="g-list m-0 mt-2 list-none p-0">
                {history.map((line) => (
                  <li key={line.key} className="g-small flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <span className="g-muted shrink-0">{line.date}</span>
                    <span className="font-medium text-g-text">{line.metric}</span>
                    {line.rejected ? (
                      <ToneBadge tone="neutral" plain>{t('Rejected')}</ToneBadge>
                    ) : (
                      <span className="g-num" dir="ltr">{line.from} → {line.to}</span>
                    )}
                    <span className="g-sub">{line.source}</span>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </>
      ) : null}
    </GlassCard>
  );
}
