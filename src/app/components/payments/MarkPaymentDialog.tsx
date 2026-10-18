// S10-01: "mark as paid" dialog: amount, date, method, note. Coach, owner and admin only.
import { useEffect, useState } from 'react';
import { createPayment, type PaymentRowDto } from '../../api/payments';
import { toApiError } from '../../api/client';
import { t } from '../../i18n/i18n.ts';
import {
  PAYMENT_METHODS,
  buildPaymentRequest,
  formatMoney,
  formatMonthLabel,
  methodLabel,
  paymentFormProblems,
  remainingDue,
  todayIso,
  type PaymentFormValues,
} from '../../utils/payments.ts';
import { AppSelect } from '../ui/app-select';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';

export type MarkPaymentDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  row: Pick<PaymentRowDto, 'athleteId' | 'athleteName' | 'due' | 'paid'> | null;
  period: string;
  onSaved: () => void;
};

function initialValues(row: MarkPaymentDialogProps['row']): PaymentFormValues {
  const open = row ? remainingDue(row) || row.due : 0;
  return { amount: open > 0 ? String(open) : '', paidAt: todayIso(), method: 'bit', note: '' };
}

export function MarkPaymentDialog({ open, onOpenChange, row, period, onSaved }: MarkPaymentDialogProps) {
  const [values, setValues] = useState<PaymentFormValues>(() => initialValues(row));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    if (open) {
      setValues(initialValues(row));
      setError('');
      setTouched(false);
    }
    // Reset only when the dialog opens for a (new) row.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, row?.athleteId]);

  if (!row) return null;
  const problems = paymentFormProblems(values);

  const save = async () => {
    setTouched(true);
    if (problems.length > 0) return;
    try {
      setSaving(true);
      setError('');
      await createPayment(buildPaymentRequest(row.athleteId, period, values));
      onOpenChange(false);
      onSaved();
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !saving && onOpenChange(next)}>
      <DialogContent className="border-g-hair bg-[#17151D] text-g-text sm:max-w-md" data-testid="mark-payment-dialog">
        <DialogHeader>
          <DialogTitle>{t('Mark a payment · {name}', { name: row.athleteName })}</DialogTitle>
          <DialogDescription className="text-g-text-2">
            {t('Month: {month}', { month: formatMonthLabel(period) })} · {t('Due:')} <span className="g-num" dir="ltr">{formatMoney(row.due)}</span>
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex min-w-0 flex-col gap-3.5"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
          noValidate
        >
          <div className="g-field">
            <label htmlFor="pay-amount">{t('Amount (₪)')}</label>
            <input
              id="pay-amount"
              type="text"
              inputMode="decimal"
              dir="ltr"
              className="text-start"
              value={values.amount}
              aria-invalid={touched && problems.includes('amount') ? true : undefined}
              onChange={(event) => setValues({ ...values, amount: event.target.value })}
              disabled={saving}
            />
            {touched && problems.includes('amount') ? <span role="alert" className="g-small text-missed">{t('Enter an amount above zero.')}</span> : null}
          </div>
          <div className="g-field">
            <label htmlFor="pay-date">{t('Payment date')}</label>
            <input
              id="pay-date"
              type="date"
              dir="ltr"
              className="text-start"
              value={values.paidAt}
              aria-invalid={touched && problems.includes('date') ? true : undefined}
              onChange={(event) => setValues({ ...values, paidAt: event.target.value })}
              disabled={saving}
            />
            {touched && problems.includes('date') ? <span role="alert" className="g-small text-missed">{t('Pick the payment date.')}</span> : null}
          </div>
          <div className="g-field">
            <span className="g-field-label">{t('Payment method')}</span>
            <AppSelect
              aria-label={t('Payment method')}
              value={values.method}
              onChange={(method) => setValues({ ...values, method })}
              options={PAYMENT_METHODS.map((method) => ({ value: method, label: methodLabel(method) }))}
              disabled={saving}
            />
          </div>
          <div className="g-field">
            <label htmlFor="pay-note">{t('Note (optional)')}</label>
            <textarea id="pay-note" rows={2} maxLength={200} value={values.note} onChange={(event) => setValues({ ...values, note: event.target.value })} disabled={saving} />
          </div>
          {error ? <p role="alert" className="g-small m-0 text-missed">{error}</p> : null}
          <DialogFooter className="gap-2">
            <button type="button" className="g-btn" onClick={() => onOpenChange(false)} disabled={saving}>{t('Cancel')}</button>
            <button type="submit" className="g-btn g-btn-accent" disabled={saving}>{saving ? t('Saving…') : t('Save')}</button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
