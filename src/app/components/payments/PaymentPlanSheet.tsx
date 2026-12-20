// The athlete's monthly amount, set right from the payments list (owner 2026-12-20: not through the athlete's
// page and its "details and payment" tab). Phone: bottom sheet; desktop: dialog (BottomSheet does both).
// Same plan as PaymentPlanCard: amount, exempt, the first month billed (a new plan only; a change applies next month).
import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { fetchPaymentPlan, savePaymentPlan } from '../../api/payments';
import { toApiError } from '../../api/client';
import { t } from '../../i18n/i18n.ts';
import { buildPlanRequest, currentMonth, formatMonthLabel, planProblems, shiftMonth, type PlanFormValues } from '../../utils/payments.ts';
import { BottomSheet, GroupedInputRow, GroupedSection } from '../glass';
import { cn } from '../ui/utils';

export type PaymentPlanSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  athleteId: string;
  athleteName: string;
  /** The month on screen: a first plan starts billing from it. */
  month: string;
  onSaved: () => void;
};

type Load = { kind: 'loading' } | { kind: 'ready'; existing: boolean } | { kind: 'error'; message: string };

const statusOf = (error: unknown) => (error as { response?: { status?: number } } | null)?.response?.status;

export function PaymentPlanSheet({ open, onOpenChange, athleteId, athleteName, month, onSaved }: PaymentPlanSheetProps) {
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [values, setValues] = useState<PlanFormValues>({ monthlyFee: '', billingStartMonth: month, paymentExempt: false });
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open || !athleteId) return;
    let alive = true;
    setLoad({ kind: 'loading' });
    setTouched(false);
    setError('');
    fetchPaymentPlan(athleteId)
      .then((plan) => {
        if (!alive) return;
        const existing = typeof plan.monthlyFee === 'number' || Boolean(plan.paymentExempt);
        setValues({
          monthlyFee: typeof plan.monthlyFee === 'number' && plan.monthlyFee > 0 ? String(plan.monthlyFee) : '',
          billingStartMonth: plan.billingStartMonth || month || currentMonth(),
          paymentExempt: Boolean(plan.paymentExempt),
        });
        setLoad({ kind: 'ready', existing });
      })
      .catch((err) => {
        if (!alive) return;
        if (statusOf(err) === 404) {
          setValues({ monthlyFee: '', billingStartMonth: month || currentMonth(), paymentExempt: false });
          setLoad({ kind: 'ready', existing: false });
        } else {
          setLoad({ kind: 'error', message: toApiError(err).message });
        }
      });
    return () => { alive = false; };
  }, [open, athleteId, month]);

  const problems = planProblems(values);
  const existing = load.kind === 'ready' && load.existing;

  const save = async () => {
    setTouched(true);
    if (problems.length > 0) return;
    try {
      setSaving(true);
      setError('');
      await savePaymentPlan(athleteId, buildPlanRequest(values));
      onSaved();
      onOpenChange(false);
    } catch (err) {
      setError(toApiError(err).message || t('Check your connection and try again.'));
    } finally {
      setSaving(false);
    }
  };

  const footer = (
    <>
      <button type="button" className="g-btn" onClick={() => onOpenChange(false)} disabled={saving}>{t('Cancel')}</button>
      <button type="button" className="g-btn g-btn-accent" onClick={() => void save()} disabled={saving || load.kind !== 'ready'} data-testid="payment-plan-save">
        {saving ? t('Saving…') : t('Save')}
      </button>
    </>
  );

  const step = (delta: number) => setValues({ ...values, billingStartMonth: shiftMonth(values.billingStartMonth || currentMonth(), delta) });

  return (
    <BottomSheet
      open={open}
      onOpenChange={(next) => !saving && onOpenChange(next)}
      title={t('Monthly subscription')}
      description={athleteName}
      footer={footer}
      size="sm"
      data-testid="payment-plan-sheet"
    >
      {load.kind === 'loading' ? <p className="g-small g-muted m-0">{t('Loading…')}</p> : null}
      {load.kind === 'error' ? <p role="alert" className="g-small m-0 text-missed">{load.message}</p> : null}
      {load.kind === 'ready' ? (
        <div className="g-glist-stack">
          <GroupedSection note={existing ? t('A new fee applies from the next month. Past months do not change.') : undefined}>
            <GroupedInputRow
              label={t('Monthly fee (₪)')}
              value={values.monthlyFee}
              onChange={(next) => setValues({ ...values, monthlyFee: next })}
              inputMode="decimal"
              dir="ltr"
              placeholder="0"
              disabled={saving || values.paymentExempt}
              autoFocus={!existing}
              error={touched && problems.includes('fee') ? t('Enter the monthly fee.') : undefined}
              data-testid="payment-plan-fee"
            />
            <div className="g-glist-item">
              <button
                type="button"
                role="switch"
                aria-checked={values.paymentExempt}
                className="g-glist-row"
                disabled={saving}
                onClick={() => setValues({ ...values, paymentExempt: !values.paymentExempt })}
                data-testid="payment-plan-exempt"
              >
                <span className="g-glist-label">{t('Exempt from payment')}</span>
                <span aria-hidden="true" className={cn('g-toggle', values.paymentExempt && 'is-on')} />
              </button>
            </div>
            {!existing ? (
              <div className="g-glist-item">
                <div className="g-glist-row" role="group" aria-label={t('Billing starts in')}>
                  <span className="g-glist-label whitespace-nowrap">{t('Billing starts in')}</span>
                  <span className="g-glist-value ms-3 flex items-center gap-1">
                    <button type="button" className="g-icon-btn" aria-label={t('Previous month')} disabled={saving} onClick={() => step(-1)}>
                      <ChevronLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
                    </button>
                    <span className="g-small min-w-[5.75rem] text-center font-semibold text-g-text" aria-live="polite" data-testid="payment-plan-start">
                      {formatMonthLabel(values.billingStartMonth || currentMonth())}
                    </span>
                    <button type="button" className="g-icon-btn" aria-label={t('Next month')} disabled={saving} onClick={() => step(1)}>
                      <ChevronRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
                    </button>
                  </span>
                </div>
              </div>
            ) : null}
          </GroupedSection>
          {error ? <p role="alert" className="g-small m-0 text-missed">{error}</p> : null}
        </div>
      ) : null}
    </BottomSheet>
  );
}
