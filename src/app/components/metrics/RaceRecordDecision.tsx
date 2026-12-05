import { useState, type ReactNode } from 'react';
import { ArrowRight, Pencil } from 'lucide-react';
import type { MetricProposalDto } from '../../api/athlete-metrics';
import { t } from '../../i18n/i18n.ts';
import { formatAppDate, formatDuration } from '../../utils/formatters';
import { formatMetricValue, isEnteredRecord, metricLabel, newRecordTag, settingRecordText } from '../../utils/athleteMetrics';
import { SegmentedControl, ToneBadge } from '../glass';
import { cn } from '../ui/utils';

/** approve = result + paces; keepPaces = the record is saved, the paces stay; wrongTime = nothing is saved. */
export type RaceRecordChoice = 'approve' | 'keepPaces' | 'wrongTime';

type RaceRecordDecisionProps = {
  proposal: MetricProposalDto;
  busy: boolean;
  onDecide: (choice: RaceRecordChoice) => void;
  /** Optional third pace option ("Another value"): the result is saved with a pace the coach types. */
  onOtherPace?: () => void;
  /** Extra controls on the result line (the "To the run" link). */
  extra?: ReactNode;
};

type ResultAnswer = 'right' | 'wrong';
type PacesAnswer = 'update' | 'keep';

/**
 * A race that beats the record asks two separate questions (2026-12-04): is the result right (the record and the
 * athlete's celebration), and should the paces change. A wrong time answers both: nothing is saved.
 */
export function RaceRecordDecision({ proposal, busy, onDecide, onOtherPace, extra }: RaceRecordDecisionProps) {
  const [result, setResult] = useState<ResultAnswer | null>(null);
  const [paces, setPaces] = useState<PacesAnswer | null>(null);
  const evidence = (proposal.evidence ?? {}) as Record<string, unknown>;
  const seconds = proposal.evidence?.timeSeconds;
  const entered = isEnteredRecord(proposal);
  // Option A (sketch): a race record goes into the profile on its own; the coach can still call it wrong.
  const saved = evidence.recordSaved === true;
  const unchanged = proposal.currentValue != null && proposal.currentValue === proposal.proposedValue;
  const pacesOpen = result !== 'wrong' && !unchanged;
  const label = metricLabel(proposal.metric);
  const effectiveResult: ResultAnswer | null = saved && result == null ? 'right' : result;
  const choice: RaceRecordChoice | null = effectiveResult === 'wrong'
    ? 'wrongTime'
    : effectiveResult === 'right' && (unchanged || paces)
      ? (unchanged || paces === 'update' ? 'approve' : 'keepPaces')
      : null;
  const enteredOn = typeof proposal.createdAt === 'string' && proposal.createdAt ? formatAppDate(proposal.createdAt) : '';
  const sameDayRace = typeof evidence.sameDayRaceName === 'string' ? evidence.sameDayRaceName : '';
  const settingRecord = settingRecordText(evidence);

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-2" data-record-decision>
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5" data-decision="result">
        <span className="g-small g-sub shrink-0">{entered ? t('The entered record') : t('The race result')}</span>
        <span className="t-body text-g-text" data-new-record>🏆 {newRecordTag(proposal)}</span>
        {typeof seconds === 'number' && seconds > 0 ? <span className="g-num font-semibold text-g-text" dir="ltr">{formatDuration(seconds)}</span> : null}
        {saved && result !== 'wrong' ? <ToneBadge tone="done" plain>{t('Saved in the profile')}</ToneBadge> : null}
        <span className="ms-auto flex flex-wrap items-center gap-2">
          {saved ? (
            <button type="button" className={cn('g-btn g-btn-sm', result === 'wrong' && 'is-active')} aria-pressed={result === 'wrong'} disabled={busy} onClick={() => setResult(result === 'wrong' ? null : 'wrong')}>
              {t('Result wrong')}
            </button>
          ) : (
          <SegmentedControl<ResultAnswer>
            ariaLabel={t('The race result')}
            value={result as ResultAnswer}
            onChange={(next) => {
              setResult(next);
              if (next === 'wrong') setPaces(null);
            }}
            options={[
              { value: 'right', label: t('Result correct'), disabled: busy },
              { value: 'wrong', label: t('Result wrong'), disabled: busy },
            ]}
          />
          )}
          {extra}
        </span>
      </div>
      {entered && (enteredOn || sameDayRace) ? (
        <p className="g-small g-sub m-0 flex min-w-0 flex-col gap-x-2 lg:flex-row lg:flex-wrap lg:items-center" data-decision="context">
          {enteredOn ? <span>{t('Entered in the profile on {date}', { date: '' })}<bdi dir="ltr" className="g-num">{enteredOn}</bdi></span> : null}
          {enteredOn && sameDayRace ? <span aria-hidden="true" className="hidden lg:inline">·</span> : null}
          {sameDayRace ? <span className="break-words">{t('Same day: {race}', { race: '' })}<bdi>{sameDayRace}</bdi></span> : null}
        </p>
      ) : null}
      <div className={cn('flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5', !pacesOpen && !unchanged && 'opacity-60')} data-decision="paces">
        <span className="g-small g-sub shrink-0">{label}</span>
        {unchanged ? (
          <>
            <span className="g-num text-g-text" dir="auto">{formatMetricValue(proposal.metric, proposal.proposedValue)}</span>
            <span className="g-small g-sub">· {t('No change')}</span>
            {settingRecord ? (
              <span className="g-small g-sub basis-full lg:basis-auto" data-setting-record>
                <span aria-hidden="true" className="hidden lg:inline">· </span>{t('Set by {result}', { result: settingRecord })}
              </span>
            ) : null}
          </>
        ) : (
          <>
            <span className="g-num g-sub" dir="auto">{formatMetricValue(proposal.metric, proposal.currentValue)}</span>
            <ArrowRight className="h-3.5 w-3.5 shrink-0 text-g-text-2 rtl:rotate-180" aria-hidden="true" />
            <span className="g-num text-g-text" dir="auto">{formatMetricValue(proposal.metric, proposal.proposedValue)}</span>
          </>
        )}
        {unchanged ? null : pacesOpen ? (
          <span className="ms-auto flex flex-wrap items-center gap-2">
            <SegmentedControl<PacesAnswer>
              ariaLabel={label}
              value={paces as PacesAnswer}
              onChange={setPaces}
              options={[
                { value: 'update', label: t('Update the paces'), disabled: busy },
                { value: 'keep', label: t('Keep the paces'), disabled: busy },
              ]}
            />
            {onOtherPace ? (
              <button type="button" className="g-btn g-btn-sm" data-paces-other disabled={busy || effectiveResult !== 'right'} onClick={onOtherPace}>
                <Pencil aria-hidden="true" />
                {t('Another value')}
              </button>
            ) : null}
          </span>
        ) : (
          <span className="g-small g-muted ms-auto">{t('The paces stay')}</span>
        )}
      </div>
      {/* Always shown: a saved record with unchanged paces still needs one save, or the card never leaves the inbox. */}
      <div className="flex justify-end">
        <button
          type="button"
          className="g-btn g-btn-sm g-btn-accent"
          data-decision-save
          disabled={busy || choice == null}
          onClick={() => (choice ? onDecide(choice) : undefined)}
        >
          {t('Save the decision')}
        </button>
      </div>
    </div>
  );
}
