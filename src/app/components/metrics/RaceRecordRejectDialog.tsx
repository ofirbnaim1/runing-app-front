import type { MetricProposalDto } from '../../api/athlete-metrics';
import { t } from '../../i18n/i18n.ts';
import { formatDuration } from '../../utils/formatters';
import { newRecordTag } from '../../utils/athleteMetrics';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';

type RaceRecordRejectDialogProps = {
  proposal: MetricProposalDto | null;
  onChoose: (proposal: MetricProposalDto, keepRecord: boolean) => void;
  onClose: () => void;
};

/**
 * Rejecting a race that beats the record: the coach may be turning down the paces or the time itself (a stopped watch),
 * and only the coach can tell them apart. A wrong time never becomes the record.
 */
export function RaceRecordRejectDialog({ proposal, onChoose, onClose }: RaceRecordRejectDialogProps) {
  const seconds = proposal?.evidence?.timeSeconds;
  return (
    <Dialog open={proposal != null} onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent className="sm:max-w-md">
        {proposal ? (
          <div className="flex flex-col gap-4" data-record-reject>
            <DialogHeader>
              <DialogTitle>{t('Is the race time correct?')}</DialogTitle>
              <DialogDescription>{t('It is faster than the record. Either way the paces stay as they are.')}</DialogDescription>
            </DialogHeader>
            <p className="m-0 flex min-w-0 flex-wrap items-baseline gap-x-2 text-sm text-g-text">
              <span>{newRecordTag(proposal)}</span>
              {seconds ? <span className="g-num font-semibold" dir="ltr">{formatDuration(seconds)}</span> : null}
            </p>
            <DialogFooter className="flex-wrap gap-2">
              <button type="button" className="g-btn" onClick={onClose}>{t('Cancel')}</button>
              <button type="button" className="g-btn" data-record-wrong onClick={() => onChoose(proposal, false)}>{t('Wrong, do not save')}</button>
              <button type="button" className="g-btn g-btn-accent" data-record-right onClick={() => onChoose(proposal, true)}>{t('Correct, save as record')}</button>
            </DialogFooter>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
