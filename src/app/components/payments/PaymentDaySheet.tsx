// The club's payment day: one day of the month for everyone (owner 2026-12-20: "10 לחודש כרגע").
// Phone: bottom sheet; desktop: dialog (BottomSheet does both). Chips 1 / 5 / 10 / 15, "Other" takes any day 1-28.
import { useEffect, useState } from 'react';
import { savePaymentSettings } from '../../api/payments';
import { toApiError } from '../../api/client';
import { t } from '../../i18n/i18n.ts';
import { DUE_DAY_CHOICES, isValidDueDay } from '../../utils/payments.ts';
import { BottomSheet, ChoiceChips, GroupedInputRow, GroupedSection } from '../glass';

const OTHER = 'other';

export type PaymentDaySheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  dueDay: number;
  onSaved: (dueDay: number) => void;
};

export function PaymentDaySheet({ open, onOpenChange, dueDay, onSaved }: PaymentDaySheetProps) {
  const [choice, setChoice] = useState('');
  const [other, setOther] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    const preset = DUE_DAY_CHOICES.includes(dueDay);
    setChoice(preset ? String(dueDay) : OTHER);
    setOther(preset ? '' : String(dueDay));
    setError('');
  }, [open, dueDay]);

  const value = choice === OTHER ? other.trim() : choice;
  const valid = isValidDueDay(value);

  const save = async () => {
    if (!valid) {
      setError(t('Enter a day from 1 to 28.'));
      return;
    }
    try {
      setSaving(true);
      setError('');
      const saved = await savePaymentSettings(Number(value));
      onSaved(saved?.dueDay ?? Number(value));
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
      <button type="button" className="g-btn g-btn-accent" onClick={() => void save()} disabled={saving} data-testid="payment-day-save">
        {saving ? t('Saving…') : t('Save')}
      </button>
    </>
  );

  return (
    <BottomSheet
      open={open}
      onOpenChange={(next) => !saving && onOpenChange(next)}
      title={t('Payment day')}
      description={t('Whoever has not paid by this day shows on Home under "Needs you"')}
      footer={footer}
      size="sm"
      data-testid="payment-day-sheet"
    >
      <div className="g-glist-stack">
        <GroupedSection title={t('Day of the month')}>
          <div className="g-glist-panel pt-3.5">
            <ChoiceChips
              ariaLabel={t('Day of the month')}
              value={choice}
              onChange={(next: string) => { setChoice(next); setError(''); }}
              options={[...DUE_DAY_CHOICES.map((day) => ({ value: String(day), label: String(day) })), { value: OTHER, label: t('Other…') }]}
            />
          </div>
          {choice === OTHER ? (
            <GroupedInputRow
              label={t('Another day')}
              value={other}
              onChange={(next) => { setOther(next); setError(''); }}
              inputMode="numeric"
              maxLength={2}
              placeholder={t('1 to 28')}
              error={error || undefined}
              data-testid="payment-day-other"
            />
          ) : null}
        </GroupedSection>
        {error && choice !== OTHER ? <p role="alert" className="g-small m-0 text-missed">{error}</p> : null}
      </div>
    </BottomSheet>
  );
}
