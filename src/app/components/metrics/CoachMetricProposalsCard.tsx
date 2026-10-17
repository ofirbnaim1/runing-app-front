import { useCallback, useEffect, useState } from 'react';
import { fetchCoachMetricProposals, type MetricProposalDto } from '../../api/athlete-metrics';
import { toApiError } from '../../api/client';
import { t } from '../../i18n/i18n.ts';
import { describeDecision, sortPendingProposals, type MetricProposalDecision } from '../../utils/athleteMetrics';
import { isEndpointUnavailable } from '../../utils/coachGlass';
import { GlassCard, ToneBadge } from '../glass';
import { MetricProposalList } from './MetricProposalList';

type BackTarget = { to: string; label: string };

type State =
  | { status: 'loading' }
  | { status: 'hidden' }
  | { status: 'error'; message: string }
  | { status: 'ready'; items: MetricProposalDto[] };

/**
 * Coach home: metric updates from Garmin, the calculator or athletes that wait for the coach,
 * across the club. Hidden when nothing waits (or the server does not offer it yet).
 */
export function CoachMetricProposalsCard({ back }: { back: BackTarget }) {
  const [state, setState] = useState<State>({ status: 'loading' });
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    try {
      const data = await fetchCoachMetricProposals({ status: 'pending' });
      setState({ status: 'ready', items: sortPendingProposals(data.items ?? []) });
    } catch (error) {
      setState(isEndpointUnavailable(error)
        ? { status: 'hidden' }
        : { status: 'error', message: toApiError(error).message || t('Check your connection and try again.') });
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const onDecided = (decision: MetricProposalDecision) => {
    setState((current) => (current.status === 'ready'
      ? { status: 'ready', items: current.items.filter((item) => item.proposalId !== decision.proposal.proposalId) }
      : current));
    setNotice(describeDecision(decision, { withAthlete: true }));
  };

  if (state.status === 'loading' || state.status === 'hidden') return null;
  if (state.status === 'ready' && state.items.length === 0 && !notice) return null;

  const count = state.status === 'ready' ? state.items.length : 0;
  return (
    <GlassCard as="section" aria-labelledby="hub-metric-proposals" className="flex min-w-0 flex-col gap-2">
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
        <h2 className="g-label m-0" id="hub-metric-proposals">{t('Metric updates to approve')}</h2>
        {count > 0 ? <ToneBadge tone="partial">{t('{count} waiting', { count })}</ToneBadge> : null}
      </div>
      {count > 0 ? (
        <p className="g-small g-sub m-0">{t('Nothing changes in the profile or in workouts until you approve.')}</p>
      ) : null}

      {notice ? <p className="g-small m-0 text-g-accent" role="status">{notice}</p> : null}

      {state.status === 'error' ? (
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <p className="g-small g-warn m-0" role="alert">{state.message}</p>
          <button type="button" className="g-btn g-btn-sm" onClick={() => void load()}>{t('Try again')}</button>
        </div>
      ) : count > 0 ? (
        <MetricProposalList items={state.items} showAthlete back={back} onDecided={onDecided} />
      ) : null}
    </GlassCard>
  );
}
