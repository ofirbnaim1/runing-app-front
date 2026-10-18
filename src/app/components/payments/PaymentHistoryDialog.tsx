// S10-01: one athlete's payments across all months, with a soft void (a reason is required, nothing is deleted).
import { useCallback, useEffect, useState } from 'react';
import { fetchAthletePayments, voidPayment, type PaymentRecordDto } from '../../api/payments';
import { toApiError } from '../../api/client';
import { t } from '../../i18n/i18n.ts';
import { formatAppDate } from '../../utils/formatters';
import { formatMoney, formatMonthLabel, methodLabel } from '../../utils/payments.ts';
import { ToneBadge } from '../glass/StatusBadge';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../ui/dialog';

export type PaymentHistoryDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  athlete: { athleteId: string; athleteName: string } | null;
  /** Called after a payment was voided so the month list reloads. */
  onChanged: () => void;
};

export function PaymentHistoryDialog({ open, onOpenChange, athlete, onChanged }: PaymentHistoryDialogProps) {
  const [records, setRecords] = useState<PaymentRecordDto[] | null>(null);
  const [error, setError] = useState('');
  const [voidingId, setVoidingId] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [reasonTouched, setReasonTouched] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!athlete) return;
    try {
      setError('');
      const items = await fetchAthletePayments(athlete.athleteId);
      setRecords([...items].sort((a, b) => (b.paidAt || '').localeCompare(a.paidAt || '') || (b.createdAt || '').localeCompare(a.createdAt || '')));
    } catch (err) {
      setError(toApiError(err).message);
      setRecords([]);
    }
  }, [athlete]);

  useEffect(() => {
    if (open) {
      setRecords(null);
      setVoidingId(null);
      setReason('');
      setReasonTouched(false);
      void load();
    }
  }, [open, load]);

  const confirmVoid = async (paymentId: string) => {
    setReasonTouched(true);
    if (!reason.trim()) return;
    try {
      setBusy(true);
      setError('');
      await voidPayment(paymentId, reason.trim());
      setVoidingId(null);
      setReason('');
      setReasonTouched(false);
      await load();
      onChanged();
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-1rem)] border-g-hair bg-[#17151D] text-g-text sm:max-w-xl" data-testid="payment-history-dialog">
        <DialogHeader>
          <DialogTitle>{t('Payment history · {name}', { name: athlete?.athleteName ?? '' })}</DialogTitle>
          <DialogDescription className="text-g-text-2">{t('A voided payment stays in the history with its reason.')}</DialogDescription>
        </DialogHeader>
        {error ? <p role="alert" className="g-small m-0 text-missed">{error}</p> : null}
        {records === null ? <p className="g-small g-muted m-0">{t('Loading…')}</p> : null}
        {records && records.length === 0 && !error ? <p className="g-small g-muted m-0">{t('No payments recorded yet.')}</p> : null}
        {records && records.length > 0 ? (
          <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
            {records.map((record) => {
              const voided = Boolean(record.voidedAt);
              return (
                <li key={record.paymentId} className="g-tile flex min-w-0 flex-col gap-2 p-3" data-voided={voided || undefined}>
                  <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1">
                    <span className={`g-num text-base font-semibold ${voided ? 'text-g-muted line-through' : 'text-g-text'}`} dir="ltr">{formatMoney(record.amount)}</span>
                    <span className="g-small g-muted">{formatMonthLabel(record.period)}</span>
                  </div>
                  <div className="g-small g-sub flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="g-num" dir="ltr">{formatAppDate(record.paidAt)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{methodLabel(record.method)}</span>
                    {record.markedByName ? <><span aria-hidden="true">·</span><span>{t('Marked by {name}', { name: record.markedByName })}</span></> : null}
                    {voided ? <ToneBadge tone="bad" plain>{t('Voided')}</ToneBadge> : null}
                  </div>
                  {record.note ? <p className="g-small m-0 break-words text-g-text-2">{record.note}</p> : null}
                  {voided && record.voidReason ? <p className="g-small m-0 break-words text-g-muted">{t('Reason: {reason}', { reason: record.voidReason })}</p> : null}
                  {!voided && voidingId !== record.paymentId ? (
                    <button type="button" className="g-btn g-btn-sm self-start" onClick={() => { setVoidingId(record.paymentId); setReason(''); setReasonTouched(false); }}>
                      {t('Void payment')}
                    </button>
                  ) : null}
                  {voidingId === record.paymentId ? (
                    <div className="flex min-w-0 flex-col gap-2">
                      <div className="g-field">
                        <label htmlFor={`void-reason-${record.paymentId}`}>{t('Reason for voiding')}</label>
                        <input
                          id={`void-reason-${record.paymentId}`}
                          type="text"
                          maxLength={200}
                          value={reason}
                          aria-invalid={reasonTouched && !reason.trim() ? true : undefined}
                          onChange={(event) => setReason(event.target.value)}
                          disabled={busy}
                        />
                        {reasonTouched && !reason.trim() ? <span role="alert" className="g-small text-missed">{t('A reason is required.')}</span> : null}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button type="button" className="g-btn g-btn-danger g-btn-sm" onClick={() => void confirmVoid(record.paymentId)} disabled={busy}>
                          {busy ? t('Saving…') : t('Void payment')}
                        </button>
                        <button type="button" className="g-btn g-btn-sm" onClick={() => setVoidingId(null)} disabled={busy}>{t('Cancel')}</button>
                      </div>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
