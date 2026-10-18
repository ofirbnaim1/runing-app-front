import { ChevronLeft } from 'lucide-react';
import { cn } from '../ui/utils';
import { t } from '../../i18n/i18n.ts';

export type DateNavigatorProps = {
  /** Already formatted, e.g. "20-26 באוק׳" or "אוקטובר 2026". */
  label: string;
  onPrev: () => void;
  onNext: () => void;
  /** Shows the "Today" button when given and `isCurrent` is false. */
  onToday?: () => void;
  /** The label already shows the current period: hides "Today". */
  isCurrent?: boolean;
  prevLabel?: string;
  nextLabel?: string;
  prevDisabled?: boolean;
  nextDisabled?: boolean;
  className?: string;
};

/**
 * The one date navigation: previous, label, next, and "Today". In RTL "previous" is on the right
 * and its chevron points right (toward the start), so time flows right to left like the week strip.
 */
export function DateNavigator({ label, onPrev, onNext, onToday, isCurrent = false, prevLabel, nextLabel, prevDisabled, nextDisabled, className }: DateNavigatorProps) {
  return (
    <div className={cn('g-date-nav', className)} role="group" aria-label={label} data-glass="date-navigator">
      <button type="button" className="g-icon-btn" onClick={onPrev} disabled={prevDisabled} aria-label={prevLabel ?? t('Previous')}>
        <ChevronLeft aria-hidden="true" className="rtl:rotate-180" />
      </button>
      <span className="g-date-nav-label" aria-live="polite">{label}</span>
      <button type="button" className="g-icon-btn" onClick={onNext} disabled={nextDisabled} aria-label={nextLabel ?? t('Next')}>
        <ChevronLeft aria-hidden="true" className="ltr:rotate-180" />
      </button>
      {onToday && !isCurrent ? (
        <button type="button" className="g-btn g-btn-sm" onClick={onToday}>{t('Today')}</button>
      ) : null}
    </div>
  );
}
