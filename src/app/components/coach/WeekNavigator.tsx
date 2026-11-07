import { ChevronLeft, ChevronRight } from 'lucide-react';
import { t } from '../../i18n/i18n.ts';
import { canGoToNextWeek, formatWeekRange, shiftWeek } from '../../utils/coachGlass';

type WeekNavigatorProps = {
  weekStart: string;
  currentWeekStart: string;
  onChange: (weekStart: string) => void;
  /** Accessible name prefix, e.g. "Team week". */
  label?: string;
  className?: string;
  /** Narrower date label (phones, where it shares a row with a filter). */
  compact?: boolean;
  /** Card-head navigator: own full-width row on phones, beside the title from `sm`; nothing moves between weeks. */
  fill?: boolean;
  /** Next keeps going past the current week: a surface that shows the plan, not only what was run. */
  allowFuture?: boolean;
};

/** Previous / next week arrows (Sunday-first weeks) with a "This week" shortcut; next stops at the current week unless `allowFuture`. */
export function WeekNavigator({ weekStart, currentWeekStart, onChange, label, className, compact = false, fill = false, allowFuture = false }: WeekNavigatorProps) {
  const isCurrent = weekStart === currentWeekStart;
  const range = formatWeekRange(weekStart);

  return (
    <div className={`flex min-w-0 ${fill ? 'w-full flex-nowrap gap-2 sm:w-auto' : compact ? 'flex-nowrap gap-1' : 'flex-wrap gap-2'} items-center ${className ?? ''}`} role="group" aria-label={`${label ?? t('Week')}: ${range}`}>
      <button
        type="button"
        className="g-icon-btn disabled:cursor-not-allowed disabled:opacity-40"
        aria-label={t('Previous week')}
        onClick={() => onChange(shiftWeek(weekStart, -1))}
      >
        <ChevronLeft className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
      </button>
      <span className={`g-small g-num text-center ${fill ? 'flex-1 whitespace-nowrap sm:w-[8.5rem] sm:flex-none' : compact ? 'min-w-[6.5rem]' : 'min-w-[8.5rem]'}`} aria-live="polite">{range}</span>
      <button
        type="button"
        className="g-icon-btn disabled:cursor-not-allowed disabled:opacity-40"
        aria-label={t('Next week')}
        disabled={!allowFuture && !canGoToNextWeek(weekStart, currentWeekStart)}
        onClick={() => onChange(shiftWeek(weekStart, 1))}
      >
        <ChevronRight className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
      </button>
      {fill ? (
        // Kept in place on the current week (hidden) so the arrows never shift.
        <button type="button" className={`g-btn g-btn-sm h-11 ${isCurrent ? 'invisible' : ''}`} onClick={() => onChange(currentWeekStart)} aria-hidden={isCurrent || undefined} tabIndex={isCurrent ? -1 : undefined}>
          {t('This week')}
        </button>
      ) : !isCurrent ? (
        <button type="button" className="g-btn g-btn-sm" onClick={() => onChange(currentWeekStart)}>
          {t('This week')}
        </button>
      ) : null}
    </div>
  );
}
