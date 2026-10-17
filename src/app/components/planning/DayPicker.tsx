import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '../ui/utils';
import { t } from '../../i18n/i18n.ts';
import { getRovingIndex } from '../glass/glass-utils';
import { todayIsoDate } from './assignment-board';
import { buildPickerDays, formatDayLabel, formatWeekLabel, shiftWeeks, startOfWeek } from './schedule-weeks';

type DayPickerProps = {
  /** Visible legend, e.g. "Day". */
  label: string;
  /** Selected yyyy-MM-dd ('' for none). */
  value: string;
  onChange: (date: string) => void;
  today?: string;
  /** Week shown first when nothing is selected yet (defaults to this week). */
  initialWeekStart?: string;
  /** Days that cannot be picked, e.g. the day a workout is already on. */
  isDisabled?: (date: string) => boolean;
  /** Short line under the days, e.g. "Now on Tue, Oct 14". */
  hint?: string;
  className?: string;
};

/**
 * One week of day buttons (Sunday first) with previous / next week arrows. Radio-group
 * semantics: one tab stop, arrow keys move and select. Every button is at least 44px.
 */
export function DayPicker({ label, value, onChange, today = todayIsoDate(), initialWeekStart, isDisabled, hint, className }: DayPickerProps) {
  const [weekStart, setWeekStart] = useState(() => startOfWeek(value || initialWeekStart || today));
  const refs = useRef<Array<HTMLButtonElement | null>>([]);

  // Follow a selection made outside the picker (e.g. a reset when the dialog opens).
  useEffect(() => {
    if (value) setWeekStart(startOfWeek(value));
  }, [value]);

  const days = buildPickerDays(weekStart, { today, selected: value });
  // The one tab stop: the selected day, else today, else the first day that can be picked.
  const focusCandidates = [days.findIndex((day) => day.isSelected), days.findIndex((day) => day.isToday), ...days.map((_, index) => index)];
  const focusIndex = focusCandidates.find((index) => index >= 0 && !isDisabled?.(days[index].date)) ?? 0;

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const next = getRovingIndex(index, event.key, days.length, (candidate) => Boolean(isDisabled?.(days[candidate].date)));
    if (next === null) return;
    event.preventDefault();
    refs.current[next]?.focus();
    onChange(days[next].date);
  };

  return (
    <fieldset className={cn('m-0 flex min-w-0 flex-col gap-2 border-0 p-0', className)} data-testid="day-picker">
      <legend className="g-field-label mb-2">{label}</legend>
      <div className="flex min-w-0 items-center justify-between gap-2">
        <button type="button" className="g-icon-btn" aria-label={t('Previous week')} onClick={() => setWeekStart((current) => shiftWeeks(current, -1))}>
          <ChevronLeft aria-hidden="true" className="rtl:rotate-180" />
        </button>
        <span className="g-h3 g-num min-w-0 truncate text-center" aria-live="polite">{formatWeekLabel(weekStart)}</span>
        <button type="button" className="g-icon-btn" aria-label={t('Next week')} onClick={() => setWeekStart((current) => shiftWeeks(current, 1))}>
          <ChevronRight aria-hidden="true" className="rtl:rotate-180" />
        </button>
      </div>
      {/* On a phone the row borrows the dialog's side padding so each day stays about 44px wide. */}
      <div className="-mx-2 grid min-w-0 grid-cols-7 gap-0.5 sm:mx-0 sm:gap-1" role="radiogroup" aria-label={label}>
        {days.map((day, index) => {
          const disabled = Boolean(isDisabled?.(day.date));
          return (
            <button
              key={day.date}
              ref={(element) => {
                refs.current[index] = element;
              }}
              type="button"
              role="radio"
              aria-checked={day.isSelected}
              aria-label={day.label}
              tabIndex={index === focusIndex ? 0 : -1}
              disabled={disabled}
              data-date={day.date}
              onClick={() => onChange(day.date)}
              onKeyDown={(event) => handleKeyDown(event, index)}
              className={cn(
                'flex min-h-14 min-w-0 flex-col items-center justify-center gap-0.5 rounded-g-md border text-center transition-colors disabled:cursor-not-allowed disabled:opacity-40',
                day.isSelected
                  ? 'border-white/35 bg-[image:var(--g-grad)] text-g-on-accent'
                  : 'border-g-hair-soft text-g-text-2 hover:bg-white/5',
                !day.isSelected && day.isPast && 'opacity-70',
              )}
            >
              <span className="text-[12px] font-semibold uppercase">{day.weekday}</span>
              <span className={cn('g-num text-lg leading-none', day.isToday && !day.isSelected && 'text-g-accent')}>{day.day}</span>
            </button>
          );
        })}
      </div>
      <p className="g-small g-sub m-0" aria-live="polite">
        {value ? formatDayLabel(value) : t('Pick a day')}
        {hint ? <span className="g-muted"> · {hint}</span> : null}
      </p>
    </fieldset>
  );
}
