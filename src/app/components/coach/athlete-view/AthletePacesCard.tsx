import { useCallback, useEffect, useState } from 'react';
import { Trophy } from 'lucide-react';
import { useLocation } from 'react-router';
import { approveMetricProposal, fetchCoachMetricProposals, rejectMetricProposal, type MetricProposalDto } from '../../../api/athlete-metrics';
import { toApiError } from '../../../api/client';
import type { AthleteTrainingProfileDto, MyProfileDto } from '../../../api/contracts';
import { ltr, t } from '../../../i18n/i18n.ts';
import { withBackNavigation } from '../../../navigation/backNavigation';
import { formatPaceSeconds, personalRecordApprovalLabel, readEasyPaceProposal } from '../../../utils/athleteMetrics';
import { formatPace } from '../../../utils/formatters';
import { buildPersonalBestTiles, deriveTrainingPaces } from '../../../utils/me';
import { describeVdotSource, formatVdotValue, mapPaceTableForDisplay } from '../../../utils/trainingProfile';
import { CardHeader, CardHeaderAction, GlassCard, ToneBadge } from '../../glass';
import type { Loadable } from '../CoachAthleteInsights';

type Props = {
  athleteId: string;
  profile: Pick<MyProfileDto, 'personalRecords' | 'personalBests' | 'base10kPaceSeconds' | 'gender'>;
  training: Loadable<AthleteTrainingProfileDto>;
  /** After the coach approves the easy pace from the runs: the paces reload. */
  onApplied?: () => void;
  /** The easy runs are faster than the VDOT range: opens the metrics section to update the VDOT. */
  onUpdateVdot?: () => void;
};

/**
 * Paces and personal bests in one card (it was two: the "Me and running" card and the VDOT table):
 * the VDOT chip with where it comes from, every training pace once (codes and paces left to right), and the bests.
 */
export function AthletePacesCard({ athleteId, profile, training, onApplied, onUpdateVdot }: Props) {
  const location = useLocation();
  const easy = useEasyPaceProposal(athleteId, onApplied);
  const data = training.status === 'ready' ? training.data : null;
  const loading = training.status === 'loading' || training.status === 'idle';
  const vdot = formatVdotValue(data?.vdot);
  const source = describeVdotSource(data?.vdot);
  // E shows the coach-approved pace from the runs (fromRuns) and keeps the VDOT range beneath it.
  const chosenEasy = data?.paceTable?.find((row) => row?.code?.trim() === 'E' && row.fromRuns)?.paceSecondsPerKm;
  const rows = mapPaceTableForDisplay(data).map((row) => ({
    ...row,
    chosenPace: row.code === 'E' && chosenEasy && chosenEasy > 0 ? `${formatPaceSeconds(chosenEasy)}${t('/km')}` : null,
  }));
  const threshold = deriveTrainingPaces(profile.base10kPaceSeconds, data).threshold;
  const tiles = buildPersonalBestTiles(profile.personalRecords, profile.personalBests);
  const bests = tiles.filter((tile) => tile.time);

  return (
    <GlassCard as="section" padding="md" aria-labelledby="athlete-paces-title" className="flex min-w-0 flex-col gap-4" data-testid="athlete-paces-card">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <CardHeader id="athlete-paces-title" title={t('Paces and personal bests')} />
        <span className="flex min-w-0 flex-wrap items-center gap-2">
          {vdot ? (
            <span className="g-num inline-flex items-center gap-1.5 rounded-full border border-g-hair bg-white/[0.06] px-3 py-1 text-sm font-semibold text-g-text" data-testid="paces-vdot-chip">
              VDOT <bdi dir="ltr">{vdot}</bdi>{data?.vdot?.isProvisional ? <span className="g-muted font-normal"> · {t('estimate')}</span> : null}
            </span>
          ) : null}
          {threshold ? (
            <span className="g-num inline-flex items-center gap-1.5 rounded-full border border-g-hair bg-white/[0.06] px-3 py-1 text-sm text-g-text-2">
              {t('Threshold pace')} <bdi dir="ltr" className="font-semibold text-g-text">{threshold}</bdi>
            </span>
          ) : null}
        </span>
      </div>
      {source ? <p className="g-small g-muted -mt-2 m-0" data-testid="vdot-source">{source}</p> : null}

      {rows.length > 0 ? (
        <ul className="g-small m-0 flex list-none flex-col p-0" aria-label={t('Training paces')} data-testid="paces-table">
          {rows.map((row) => (
            <li key={`${row.code}-${row.name}`} className="grid min-w-0 grid-cols-[3rem_minmax(0,1fr)_auto] items-center gap-3 border-t border-[var(--g-hair-soft)] py-2.5 first:border-0">
              <span className="flex items-center gap-2">
                <span className={`g-dot ${row.zoneColorClass ?? ''}`} aria-hidden="true" />
                <bdi dir="ltr" className="g-num text-g-muted">{row.code}</bdi>
              </span>
              <span className="min-w-0 break-words">
                {row.name}
                {row.chosenPace ? <span className="t-caption g-muted block" data-testid="easy-pace-from-runs">{t('From the runs')} · {t('Range {range}', { range: ltr(row.pace.replace(t('/km'), '').trim()) })}</span> : null}
              </span>
              <bdi dir="ltr" className="g-num text-start text-g-text">{row.chosenPace ?? row.pace}</bdi>
            </li>
          ))}
        </ul>
      ) : (
        <p className="g-small g-muted m-0">
          {loading ? t('Loading training zones...') : training.status === 'unavailable' ? t('VDOT paces are not available yet.') : t('No VDOT yet. Add a recent race or a threshold pace to the athlete profile.')}
        </p>
      )}

      {easy.proposal ? (
        <div className="g-tile flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5" data-testid="easy-pace-suggestion">
          <div className="flex min-w-0 flex-1 basis-[12rem] flex-col gap-0.5">
            <span className="g-small flex flex-wrap items-center gap-x-2 gap-y-1">
              <ToneBadge tone={easy.proposal.vdotLow ? 'planned' : 'partial'} plain>{easy.proposal.vdotLow ? t('Runs easy faster than the range') : t('Suggested from the runs')}</ToneBadge>
              <span className="text-g-text">
                {easy.proposal.currentSeconds
                  ? t('Easy pace {pace} instead of {current}', { pace: ltr(formatPaceSeconds(easy.proposal.paceSeconds)), current: ltr(formatPaceSeconds(easy.proposal.currentSeconds)) })
                  : `${t('Easy pace')} ${ltr(formatPaceSeconds(easy.proposal.paceSeconds))}`}
              </span>
            </span>
            {easy.proposal.vdotLow && easy.proposal.medianSeconds && easy.proposal.range ? (
              <span className="g-small g-muted" data-testid="easy-pace-vdot-low">{t('{actual} in the easy runs, range {range}. The VDOT looks too low.', { actual: ltr(formatPaceSeconds(easy.proposal.medianSeconds)), range: ltr(easy.proposal.range) })}</span>
            ) : easy.proposal.runCount && easy.proposal.medianSeconds ? (
              <span className="g-small g-muted">{t('{count} easy runs in the last 8 weeks · median {pace}', { count: easy.proposal.runCount, pace: ltr(formatPaceSeconds(easy.proposal.medianSeconds)) })}</span>
            ) : null}
            {easy.error ? <span className="g-small text-missed" role="alert">{easy.error}</span> : null}
          </div>
          <span className="flex shrink-0 flex-wrap items-center gap-2">
            <button type="button" className="g-btn g-btn-sm g-btn-accent" disabled={easy.busy} onClick={() => void easy.approve()}>{t('Approve')}</button>
            <button type="button" className="g-btn g-btn-sm" disabled={easy.busy} onClick={() => void easy.reject()}>{t('Not now')}</button>
            {easy.proposal.vdotLow && onUpdateVdot ? <button type="button" className="g-btn g-btn-sm" onClick={onUpdateVdot}>{t('Update VDOT')}</button> : null}
          </span>
        </div>
      ) : null}

      <div className="min-w-0">
        <h3 className="g-small g-sub m-0 mb-2 inline-flex items-center gap-1.5">
          <Trophy aria-hidden="true" className="h-3.5 w-3.5 text-partial" />
          {t('Personal bests')}
        </h3>
        {bests.length > 0 ? (
          <ul className="m-0 flex list-none flex-wrap gap-2 p-0" data-testid="paces-bests">
            {bests.map((tile) => (
              <li key={tile.key} className="g-tile flex min-w-[7.5rem] flex-col gap-0.5 px-3 py-2">
                <span className="g-small g-sub">{tile.label}</span>
                <bdi dir="ltr" className="g-num text-[18px] font-semibold text-g-text">{tile.time}</bdi>
                {tile.paceSecondsPerKm ? <span className="g-small g-sub g-num self-end" data-testid="paces-best-pace">{formatPace(tile.paceSecondsPerKm)}</span> : null}
                <span className="g-small g-muted flex flex-wrap items-center gap-1.5">
                  <span className="g-num">{tile.date || t('No date')}</span>
                  {tile.status ? <ToneBadge tone={tile.status === 'rejected' ? 'missed' : 'partial'} plain>{personalRecordApprovalLabel(tile.status)}</ToneBadge> : null}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="g-small g-muted m-0">{t('No personal bests yet.')}</p>
        )}
      </div>

      <div className="-mb-3 -mt-2 flex">
        <CardHeaderAction to={`/planning/race-calculator?athleteId=${encodeURIComponent(athleteId)}`} state={withBackNavigation({}, { to: `${location.pathname}${location.search}`, label: t('Athlete') })}>{t('Race calculator')}</CardHeaderAction>
      </div>
    </GlassCard>
  );
}

/** The waiting easy_runs proposal for this athlete, with approve / "not now". */
function useEasyPaceProposal(athleteId: string, onApplied?: () => void) {
  const [proposal, setProposal] = useState<MetricProposalDto | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const data = await fetchCoachMetricProposals({ status: 'pending', athleteId });
      const waiting = data.items.filter((item) => item.reason === 'easy_runs' && item.status === 'pending');
      setProposal(waiting.sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? null);
    } catch {
      // The paces read the same without the suggestion.
      setProposal(null);
    }
  }, [athleteId]);

  useEffect(() => {
    setError('');
    void load();
  }, [load]);

  const decide = async (approve: boolean) => {
    if (!proposal) return;
    setBusy(true);
    setError('');
    try {
      if (approve) await approveMetricProposal(proposal.proposalId);
      else await rejectMetricProposal(proposal.proposalId);
      setProposal(null);
      if (approve) onApplied?.();
    } catch (failure) {
      setError(toApiError(failure).message || t('Check your connection and try again.'));
    } finally {
      setBusy(false);
    }
  };

  return {
    proposal: proposal ? readEasyPaceProposal(proposal) : null,
    busy,
    error,
    approve: () => decide(true),
    reject: () => decide(false),
  };
}
