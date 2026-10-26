import { Calendar, X } from 'lucide-react';
import { useId, useState } from 'react';

import { getIconSemanticClass } from '../design/iconSemantics';
import { t } from '../i18n/i18n.ts';
import { formatLongDate } from '../utils/monthCalendar.ts';
import { MonthCalendar } from './MonthCalendar';

interface DateRangeFieldsProps {
  startDate: string;
  endDate: string;
  onStartDateChange: (date: string) => void;
  onEndDateChange: (date: string) => void;
  startLabel?: string;
  endLabel?: string;
  className?: string;
}

interface DateInputFieldProps {
  label: string;
  value: string;
  onChange: (date: string) => void;
  clearable?: boolean;
  /** Only the calendar, without the label and the field (inside a grouped row that shows both). */
  bare?: boolean;
  min?: string;
  max?: string;
  className?: string;
  inputClassName?: string;
  wrapperClassName?: string;
}

/**
 * A date field: a milky row with the long date ("יום א׳, 21 בפבר׳ 2027") that opens the app's
 * month calendar in place. `bare` renders only the calendar.
 */
export function DateInputField({
  label,
  value,
  onChange,
  clearable = true,
  bare = false,
  min,
  max,
  className = '',
  inputClassName = '',
  wrapperClassName = '',
}: DateInputFieldProps) {
  const panelId = useId();
  const [open, setOpen] = useState(false);

  if (bare) return <MonthCalendar value={value} onChange={onChange} min={min} max={max} />;

  return (
    <div className={`w-full min-w-0 max-w-full space-y-1.5 ${className}`.trim()}>
      <span className="g-label block">{t(label)}</span>

      <div className={`relative w-full min-w-0 max-w-full ${wrapperClassName}`.trim()}>
        <button
          type="button"
          data-date-input="true"
          aria-expanded={open}
          aria-controls={panelId}
          aria-label={value ? `${t(label)}: ${formatLongDate(value)}` : t(label)}
          onClick={() => setOpen((current) => !current)}
          className={`g-input g-date-field h-11 w-full min-w-0 max-w-full box-border ps-10 ${clearable ? 'pe-16' : 'pe-4'} text-base md:text-sm ${inputClassName}`.trim()}
        >
          <Calendar aria-hidden="true" className={`g-date-field-icon h-4 w-4 shrink-0 ${getIconSemanticClass('date')}`} />
          <span className={value ? 'g-num truncate' : 'truncate text-g-muted'}>{value ? formatLongDate(value) : t('Choose a date')}</span>
        </button>
        {clearable && value ? (
          <button
            type="button"
            onClick={() => onChange('')}
            className="absolute end-1 top-1/2 z-10 inline-flex h-9 -translate-y-1/2 items-center gap-1 rounded-g-sm px-2 text-xs text-g-muted transition-colors hover:bg-white/[0.08] hover:text-g-text"
            aria-label={t('Clear {label} date', { label: t(label) })}
          >
            <X aria-hidden="true" className="h-3 w-3" />
            {t('Clear')}
          </button>
        ) : null}
      </div>
      {open ? (
        <div id={panelId} className="g-date-panel">
          <MonthCalendar
            value={value}
            min={min}
            max={max}
            onChange={(date) => {
              onChange(date);
              setOpen(false);
            }}
          />
        </div>
      ) : null}
    </div>
  );
}

export function DateRangeFields({
  startDate,
  endDate,
  onStartDateChange,
  onEndDateChange,
  startLabel,
  endLabel,
  className = '',
}: DateRangeFieldsProps) {
  return (
    <div className={`grid w-full min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 ${className}`.trim()}>
      <DateInputField label={startLabel ?? t('From')} value={startDate} onChange={onStartDateChange} />
      <DateInputField label={endLabel ?? t('To')} value={endDate} onChange={onEndDateChange} />
    </div>
  );
}
