import { Calendar, X } from 'lucide-react';
import type { ChangeEvent, FormEvent } from 'react';

import { getIconSemanticClass } from '../design/iconSemantics';
import { Input } from './ui/input';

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
  const handleValueChange = (event: ChangeEvent<HTMLInputElement> | FormEvent<HTMLInputElement>) => {
    onChange(event.currentTarget.value);
  };

  return (
    <div className={`w-full min-w-0 max-w-full space-y-1.5 ${className}`.trim()}>
      <label className="block text-xs font-medium uppercase tracking-[0.12em] text-zinc-400">
        {label}
      </label>

      <div className={`relative w-full min-w-0 max-w-full overflow-hidden ${wrapperClassName}`.trim()}>
        <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3">
          <Calendar className={`h-4 w-4 shrink-0 ${getIconSemanticClass('date')}`} />
        </div>
        <Input
          type="date"
          data-date-input="true"
          value={value}
          onChange={handleValueChange}
          onInput={handleValueChange}
          className={`date-input-field h-11 w-full min-w-0 max-w-full box-border border-zinc-800 bg-zinc-900 pl-10 ${clearable ? 'pr-16' : 'pr-4'} text-base text-white [color-scheme:dark] md:text-sm ${inputClassName}`.trim()}
        />
        {clearable && value ? (
          <button
            type="button"
            onClick={() => onChange('')}
            className="absolute right-2 top-1/2 z-10 inline-flex h-7 -translate-y-1/2 items-center gap-1 rounded-md px-2 text-xs text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-white"
            aria-label={`Clear ${label.toLowerCase()} date`}
          >
            <X className="h-3 w-3" />
            Clear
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
  startLabel = 'From',
  endLabel = 'To',
  className = '',
}: DateRangeFieldsProps) {
  return (
    <div className={`grid w-full min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 ${className}`.trim()}>
      <DateInputField label={startLabel} value={startDate} onChange={onStartDateChange} />
      <DateInputField label={endLabel} value={endDate} onChange={onEndDateChange} />
    </div>
  );
}
