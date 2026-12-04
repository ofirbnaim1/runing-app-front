import { useState, type ReactNode } from 'react';
import { ArrowRight, Pencil } from 'lucide-react';
import type { MetricProposalDto } from '../../api/athlete-metrics';
import { t } from '../../i18n/i18n.ts';
import { formatDuration } from '../../utils/formatters';
import { formatMetricValue, metricLabel, newRecordTag } from '../../utils/athleteMetrics';
import { SegmentedControl } from '../glass';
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
  const seconds = proposal.evidence?.timeSeconds;
  const pacesOpen = result !== 'wrong';
  const label = metricLabel(proposal.metric);
  const choice: RaceRecordChoice | null = result === 'wrong'
    ? 'wrongTime'
    : result === 'right' && paces
      ? (paces === 'update' ? 'approve' : 'keepPaces')
      : null;

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-2" data-record-decision>
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5" data-decision="result">
        <span className="g-small g-sub shrink-0">{t('The race result')}</span>
        <span className="t-body text-g-text" data-new-record>🏆 {newRecordTag(proposal)}</span>
        {typeof seconds === 'number' && seconds > 0 ? <span className="g-num font-semibold text-g-text" dir="ltr">{formatDuration(seconds)}</span> : null}
        <span className="ms-auto flex flex-wrap items-center gap-2">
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
          {extra}
        </span>
      </div>
      <div className={cn('flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5', !pacesOpen && 'opacity-60')} data-decision="paces">
        <span className="g-small g-sub shrink-0">{label}</span>
        <span className="g-num g-sub" dir="ltr">{formatMetricValue(proposal.metric, proposal.currentValue)}</span>
        <ArrowRight className="h-3.5 w-3.5 shrink-0 text-g-text-2 rtl:rotate-180" aria-hidden="true" />
        <span className="g-num text-g-text" dir="ltr">{formatMetricValue(proposal.metric, proposal.proposedValue)}</span>
        {pacesOpen ? (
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
              <button type="button" className="g-btn g-btn-sm" data-paces-other disabled={busy || result !== 'right'} onClick={onOtherPace}>
                <Pencil aria-hidden="true" />
                {t('Another value')}
              </button>
            ) : null}
          </span>
        ) : (
          <span className="g-small g-muted ms-auto">{t('The paces stay')}</span>
        )}
      </div>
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
