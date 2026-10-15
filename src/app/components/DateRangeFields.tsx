import { Calendar, X } from 'lucide-react';
import { useId, type ChangeEvent, type FormEvent } from 'react';

import { getIconSemanticClass } from '../design/iconSemantics';
import { t } from '../i18n/i18n.ts';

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
  className?: string;
  inputClassName?: string;
  wrapperClassName?: string;
}

export function DateInputField({
  label,
  value,
  onChange,
  clearable = true,
  className = '',
  inputClassName = '',
  wrapperClassName = '',
}: DateInputFieldProps) {
  const inputId = useId();
  const handleValueChange = (event: ChangeEvent<HTMLInputElement> | FormEvent<HTMLInputElement>) => {
    onChange(event.currentTarget.value);
  };

  return (
    <div className={`w-full min-w-0 max-w-full space-y-1.5 ${className}`.trim()}>
      <label htmlFor={inputId} className="g-label block">
        {t(label)}
      </label>

      <div className={`relative w-full min-w-0 max-w-full overflow-hidden ${wrapperClassName}`.trim()}>
        <div className="pointer-events-none absolute inset-y-0 start-0 flex items-center ps-3">
          <Calendar aria-hidden="true" className={`h-4 w-4 shrink-0 ${getIconSemanticClass('date')}`} />
        </div>
        <input
          id={inputId}
          type="date"
          data-date-input="true"
          value={value}
          onChange={handleValueChange}
          onInput={handleValueChange}
          className={`g-input date-input-field h-11 w-full min-w-0 max-w-full box-border ps-10 ${clearable ? 'pe-16' : 'pe-4'} text-base [color-scheme:dark] md:text-sm ${inputClassName}`.trim()}
        />
        {clearable && value ? (
          <button
            type="button"
            onClick={() => onChange('')}
            className="absolute end-1 top-1/2 z-10 inline-flex h-9 -translate-y-1/2 items-center gap-1 rounded-g-sm px-2 text-xs text-g-muted transition-colors hover:bg-white/[0.08] hover:text-g-text"
            aria-label={t('Clear {label} date', { label: label.toLowerCase() })}
          >
            <X aria-hidden="true" className="h-3 w-3" />
            {t('Clear')}
          </button>
        ) : null}
      </div>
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
