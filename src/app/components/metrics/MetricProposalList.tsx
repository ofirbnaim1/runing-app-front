import { useState } from 'react';
import { ArrowRight, Check, Pencil, X } from 'lucide-react';
import { Link } from 'react-router';
import {
  approveMetricProposal,
  rejectMetricProposal,
  type MetricProposalDto,
} from '../../api/athlete-metrics';
import { toApiError } from '../../api/client';
import { t } from '../../i18n/i18n.ts';
import { withBackNavigation } from '../../navigation/backNavigation';
import { RaceRecordDecision } from './RaceRecordDecision';
import {
  describeMetricChange,
  describeProposalReason,
  formatMetricValue,
  isPaceMetric,
  newRecordTag,
  metricInputValue,
  metricLabel,
  parseMetricInput,
  type MetricProposalDecision,
} from '../../utils/athleteMetrics';
import { formatRelativeTime } from '../../utils/coachInbox';
import { GlassAvatar, ToneBadge } from '../glass';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { MetricSourceBadge } from './MetricSourceBadge';

type BackTarget = { to: string; label: string };

type MetricProposalListProps = {
  items: MetricProposalDto[];
  /** Coach home: name and link each row to its athlete. */
  showAthlete?: boolean;
  back?: BackTarget;
  onDecided: (decision: MetricProposalDecision) => void;
};

type DialogState =
  | { kind: 'value'; proposal: MetricProposalDto; input: string; error: string }
  | { kind: 'reject'; proposal: MetricProposalDto; reason: string; error: string };

/**
 * Pending metric proposals with the coach's decision on each: approve as proposed, approve with
 * another value, or reject. Only an approval changes the metric and refreshes future workouts. A race that beats the
 * record asks two separate questions: is the result right (the record) and should the paces change.
 */
export function MetricProposalList({ items, showAthlete = false, back, onDecided }: MetricProposalListProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const now = new Date();

  const setRowError = (id: string, message: string) => {
    setRowErrors((current) => {
      const next = { ...current };
      if (message) next[id] = message;
      else delete next[id];
      return next;
    });
  };

  const approve = async (proposal: MetricProposalDto, value?: number) => {
    setBusyId(proposal.proposalId);
    setRowError(proposal.proposalId, '');
    try {
      const result = await approveMetricProposal(proposal.proposalId, value);
      setDialog(null);
      onDecided({ kind: 'approved', proposal, result });
    } catch (error) {
      const message = toApiError(error).message || t('Check your connection and try again.');
      if (dialog?.kind === 'value') setDialog({ ...dialog, error: message });
      else setRowError(proposal.proposalId, t("Couldn't approve. {message}", { message }));
    } finally {
      setBusyId(null);
    }
  };

  const reject = async (proposal: MetricProposalDto, reason: string, keepRecord = false) => {
    setBusyId(proposal.proposalId);
    setRowError(proposal.proposalId, '');
    try {
      const result = await rejectMetricProposal(proposal.proposalId, reason.trim() || undefined, keepRecord);
      setDialog(null);
      onDecided({ kind: 'rejected', proposal: result.proposal ?? proposal, recordKept: keepRecord });
    } catch (error) {
      const message = toApiError(error).message || t('Check your connection and try again.');
      if (dialog?.kind === 'reject') setDialog({ ...dialog, error: t("Couldn't reject. {message}", { message }) });
      else setRowError(proposal.proposalId, t("Couldn't reject. {message}", { message }));
    } finally {
      setBusyId(null);
    }
  };

  const submitValue = () => {
    if (dialog?.kind !== 'value') return;
    const parsed = parseMetricInput(dialog.proposal.metric, dialog.input);
    if (parsed.error) {
      setDialog({ ...dialog, error: parsed.error });
      return;
    }
    void approve(dialog.proposal, parsed.value);
  };

  const renderRow = (proposal: MetricProposalDto) => {
    const busy = busyId === proposal.proposalId;
    const label = metricLabel(proposal.metric);
    const change = describeMetricChange(proposal.metric, proposal.currentValue, proposal.proposedValue);
    const reason = describeProposalReason(proposal);
    const time = formatRelativeTime(proposal.createdAt, now);
    const name = proposal.athleteName?.trim() || t('Athlete');
    const error = rowErrors[proposal.proposalId];
    // A race that beats the record: the result and the paces are two separate decisions (2026-12-04).
    const recordRace = Boolean(newRecordTag(proposal));
    return (
      <li key={proposal.proposalId} className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-start" aria-busy={busy || undefined}>
        <div className="flex min-w-0 flex-1 items-start gap-3">
          {showAthlete ? <GlassAvatar name={name} size="sm" /> : null}
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
              {showAthlete ? (
                <Link
                  className="truncate text-sm text-g-text no-underline hover:underline"
                  to={`/planning/athlete-view?athleteId=${encodeURIComponent(proposal.athleteId)}`}
                  state={back ? withBackNavigation({}, back) : undefined}
                >
                  {name}
                </Link>
              ) : null}
              <span className="text-sm font-medium text-g-text">{label}</span>
              <MetricSourceBadge source={proposal.source} />
              {time ? <time className="g-small g-muted" dateTime={proposal.createdAt}>{time}</time> : null}
            </div>
            {recordRace ? (
              <RaceRecordDecision
                proposal={proposal}
                busy={busy}
                onDecide={(choice) => void (choice === 'approve' ? approve(proposal) : reject(proposal, '', choice === 'keepPaces'))}
                onOtherPace={() => setDialog({ kind: 'value', proposal, input: metricInputValue(proposal.metric, proposal.proposedValue), error: '' })}
              />
            ) : (
              <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                <span className="g-num g-sub text-sm" dir="ltr">{formatMetricValue(proposal.metric, proposal.currentValue)}</span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0 text-g-text-2 rtl:rotate-180" aria-hidden="true" />
                <span className="sr-only">{t('to')}</span>
                <span className="g-num text-base font-semibold text-g-text" dir="ltr">{formatMetricValue(proposal.metric, proposal.proposedValue)}</span>
                {change ? <ToneBadge tone={change.tone} plain>{change.text}</ToneBadge> : null}
              </div>
            )}
            {reason ? <p className="g-small g-sub m-0 break-words">{reason}</p> : null}
            {error ? <p className="g-small m-0 break-words text-missed" role="alert">{error}</p> : null}
          </div>
        </div>
        {recordRace ? null : <div className={`flex min-w-0 flex-wrap items-center gap-2 sm:shrink-0 sm:justify-end ${showAthlete ? 'ps-11 sm:ps-0' : ''}`}>
          <button
            type="button"
            className="g-btn g-btn-sm g-btn-accent"
            disabled={busy}
            onClick={() => void approve(proposal)}
            aria-label={t('Approve {metric} {value}', { metric: label, value: formatMetricValue(proposal.metric, proposal.proposedValue) })}
          >
            <Check aria-hidden="true" />
            {t('Approve')}
          </button>
          <button
            type="button"
            className="g-btn g-btn-sm"
            disabled={busy}
            onClick={() => setDialog({ kind: 'value', proposal, input: metricInputValue(proposal.metric, proposal.proposedValue), error: '' })}
          >
            <Pencil aria-hidden="true" />
            {t('Another value')}
          </button>
          <button
            type="button"
            className="g-btn g-btn-sm"
            disabled={busy}
            onClick={() => setDialog({ kind: 'reject', proposal, reason: '', error: '' })}
            aria-label={t('Reject {metric} {value}', { metric: label, value: formatMetricValue(proposal.metric, proposal.proposedValue) })}
          >
            <X aria-hidden="true" />
            {t('Reject')}
          </button>
        </div>}
      </li>
    );
  };

  const dialogProposal = dialog?.proposal;
  const dialogBusy = Boolean(dialogProposal && busyId === dialogProposal.proposalId);

  return (
    <>
      <ul className="g-list m-0 list-none p-0" aria-label={t('Metric updates to approve')}>
        {items.map(renderRow)}
      </ul>

      <Dialog open={dialog != null} onOpenChange={(open) => (!open && !dialogBusy ? setDialog(null) : undefined)}>
        <DialogContent className="sm:max-w-md">
          {dialog?.kind === 'value' ? (
            <form
              className="flex flex-col gap-4"
              onSubmit={(event) => {
                event.preventDefault();
                submitValue();
              }}
            >
              <DialogHeader>
                <DialogTitle>{t('Approve with another value')}</DialogTitle>
                <DialogDescription>
                  {t('{metric}: proposed {value}. The value you approve goes to the profile and to future workouts.', {
                    metric: metricLabel(dialog.proposal.metric),
                    value: formatMetricValue(dialog.proposal.metric, dialog.proposal.proposedValue),
                  })}
                </DialogDescription>
              </DialogHeader>
              <div className="g-field">
                <label htmlFor="metric-proposal-value">
                  {isPaceMetric(dialog.proposal.metric) ? t('{metric} (mm:ss per km)', { metric: metricLabel(dialog.proposal.metric) }) : t('{metric} (bpm)', { metric: metricLabel(dialog.proposal.metric) })}
                </label>
                <input
                  id="metric-proposal-value"
                  inputMode={isPaceMetric(dialog.proposal.metric) ? 'text' : 'numeric'}
                  dir="ltr"
                  autoFocus
                  value={dialog.input}
                  aria-invalid={Boolean(dialog.error)}
                  aria-describedby={dialog.error ? 'metric-proposal-value-error' : undefined}
                  onChange={(event) => setDialog({ ...dialog, input: event.target.value, error: '' })}
                />
              </div>
              {dialog.error ? <p id="metric-proposal-value-error" className="g-small text-missed m-0" role="alert">{dialog.error}</p> : null}
              <DialogFooter className="flex-wrap gap-2">
                <button type="button" className="g-btn" disabled={dialogBusy} onClick={() => setDialog(null)}>{t('Cancel')}</button>
                <button type="submit" className="g-btn g-btn-accent" disabled={dialogBusy}>{t('Approve')}</button>
              </DialogFooter>
            </form>
          ) : dialog?.kind === 'reject' ? (
            <form
              className="flex flex-col gap-4"
              onSubmit={(event) => {
                event.preventDefault();
                void reject(dialog.proposal, dialog.reason);
              }}
            >
              <DialogHeader>
                <DialogTitle>{t('Reject the update?')}</DialogTitle>
                <DialogDescription>
                  {t('{metric} stays {value}. Nothing changes in the profile or in workouts.', {
                    metric: metricLabel(dialog.proposal.metric),
                    value: formatMetricValue(dialog.proposal.metric, dialog.proposal.currentValue),
                  })}
                </DialogDescription>
              </DialogHeader>
              <div className="g-field">
                <label htmlFor="metric-proposal-reason">{t('Reason (optional)')}</label>
                <input
                  id="metric-proposal-reason"
                  maxLength={200}
                  value={dialog.reason}
                  onChange={(event) => setDialog({ ...dialog, reason: event.target.value, error: '' })}
                />
              </div>
              {dialog.error ? <p className="g-small text-missed m-0" role="alert">{dialog.error}</p> : null}
              <DialogFooter className="flex-wrap gap-2">
                <button type="button" className="g-btn" disabled={dialogBusy} onClick={() => setDialog(null)}>{t('Cancel')}</button>
                <button type="submit" className="g-btn g-btn-accent" disabled={dialogBusy}>{t('Reject')}</button>
              </DialogFooter>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
