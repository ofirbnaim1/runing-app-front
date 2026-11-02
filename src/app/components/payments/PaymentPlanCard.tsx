// S10-01: payment plan inside the coach's athlete view: monthly fee, billing start month, exempt.
// Coach, owner and admin only. A coach without access (403) simply does not get the card.
import { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { fetchPaymentPlan, savePaymentPlan } from '../../api/payments';
import { toApiError } from '../../api/client';
import { t } from '../../i18n/i18n.ts';
import { buildPlanRequest, currentMonth, formatMonthLabel, planProblems, shiftMonth, type PlanFormValues } from '../../utils/payments.ts';
import { GlassCard } from '../glass/GlassCard';
import { cn } from '../ui/utils';

type State = { kind: 'loading' } | { kind: 'hidden' } | { kind: 'ready' } | { kind: 'error'; message: string };

function statusOfError(error: unknown): number | undefined {
  return (error as { response?: { status?: number } } | null)?.response?.status;
}

export function PaymentPlanCard({ athleteId, bare = false }: { athleteId: string; bare?: boolean }) {
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [values, setValues] = useState<PlanFormValues>({ monthlyFee: '', billingStartMonth: currentMonth(), paymentExempt: false });
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  const [touched, setTouched] = useState(false);

  const load = useCallback(async () => {
    setState({ kind: 'loading' });
    setSaved(false);
    try {
      const plan = await fetchPaymentPlan(athleteId);
      setValues({
        monthlyFee: typeof plan.monthlyFee === 'number' && plan.monthlyFee > 0 ? String(plan.monthlyFee) : '',
        billingStartMonth: plan.billingStartMonth || currentMonth(),
        paymentExempt: Boolean(plan.paymentExempt),
      });
      setState({ kind: 'ready' });
    } catch (err) {
      const status = statusOfError(err);
      if (status === 403) setState({ kind: 'hidden' });
      else if (status === 404) setState({ kind: 'ready' });
      else setState({ kind: 'error', message: toApiError(err).message });
    }
  }, [athleteId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (state.kind === 'hidden') return null;

  const problems = planProblems(values);

  const save = async () => {
    setTouched(true);
    setSaved(false);
    if (problems.length > 0) return;
    try {
      setSaving(true);
      setError('');
      await savePaymentPlan(athleteId, buildPlanRequest(values));
      setSaved(true);
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setSaving(false);
    }
  };

  const Shell = bare ? 'div' : GlassCard;
  return (
    <Shell {...(bare ? {} : { as: 'section', 'aria-labelledby': 'payment-plan-heading' })} className="flex min-w-0 flex-col gap-3" data-testid="payment-plan-card">
      <h3 id="payment-plan-heading" className={bare ? 'g-label m-0' : 'g-h3 m-0'}>{t('Monthly subscription')}</h3>
      {state.kind === 'loading' ? <p className="g-small g-muted m-0">{t('Loading…')}</p> : null}
      {state.kind === 'error' ? <p role="alert" className="g-small m-0 text-missed">{state.message}</p> : null}
      {state.kind === 'ready' ? (
        <form
          className="flex min-w-0 flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
          noValidate
        >
          <button
            type="button"
            role="switch"
            aria-checked={values.paymentExempt}
            onClick={() => setValues({ ...values, paymentExempt: !values.paymentExempt })}
            disabled={saving}
            className="flex min-h-11 w-full items-center justify-between gap-3 rounded-xl border-0 bg-transparent p-0 text-start text-sm font-medium text-g-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--g-accent)]"
          >
            <span>{t('Exempt from payment')}</span>
            <span aria-hidden="true" className={cn('g-toggle', values.paymentExempt && 'is-on')} />
          </button>
          <div className="g-field">
            <label htmlFor="plan-fee">{t('Monthly fee (₪)')}</label>
            <input
              id="plan-fee"
              type="text"
              inputMode="decimal"
              dir="ltr"
              className="text-start"
              value={values.monthlyFee}
              disabled={saving || values.paymentExempt}
              aria-invalid={touched && problems.includes('fee') ? true : undefined}
              onChange={(event) => setValues({ ...values, monthlyFee: event.target.value })}
            />
            {touched && problems.includes('fee') ? <span role="alert" className="g-small text-missed">{t('Enter the monthly fee.')}</span> : null}
          </div>
          <div className="g-field">
            <span className="g-field-label" id="plan-start-label">{t('Billing starts in')}</span>
            <div className="flex min-w-0 items-center gap-2" role="group" aria-labelledby="plan-start-label" data-testid="plan-start-stepper">
              <button type="button" className="g-icon-btn" aria-label={t('Previous month')} disabled={saving} onClick={() => setValues({ ...values, billingStartMonth: shiftMonth(values.billingStartMonth || currentMonth(), -1) })}>
                <ChevronLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
              </button>
              <span className="g-small min-w-[8.5rem] text-center font-semibold text-g-text" aria-live="polite">{formatMonthLabel(values.billingStartMonth || currentMonth())}</span>
              <button type="button" className="g-icon-btn" aria-label={t('Next month')} disabled={saving} onClick={() => setValues({ ...values, billingStartMonth: shiftMonth(values.billingStartMonth || currentMonth(), 1) })}>
                <ChevronRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
              </button>
            </div>
            {touched && problems.includes('month') ? <span role="alert" className="g-small text-missed">{t('Pick the first month to bill.')}</span> : null}
          </div>
          <p className="g-small g-muted m-0">{t('A new fee applies from the next month. Past months do not change.')}</p>
          {error ? <p role="alert" className="g-small m-0 text-missed">{error}</p> : null}
          <div className="flex flex-wrap items-center gap-2.5">
            <button type="submit" className="g-btn g-btn-accent" disabled={saving}>{saving ? t('Saving…') : t('Save')}</button>
            <span role="status" className="g-small text-g-text-2">{saved ? t('Saved') : ''}</span>
          </div>
        </form>
      ) : null}
    </Shell>
  );
}
