import { Calendar, X } from 'lucide-react';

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

function DateField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (date: string) => void;
}) {
  return (
    <div className="min-w-0 space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs font-medium uppercase tracking-[0.12em] text-zinc-400">
          {label}
        </label>
        {value ? (
          <button
            type="button"
            onClick={() => onChange('')}
            className="inline-flex items-center gap-1 text-xs text-zinc-400 transition-colors hover:text-white"
            aria-label={`Clear ${label.toLowerCase()} date`}
          >
            <X className="h-3 w-3" />
            Clear
          </button>
        ) : null}
      </div>

      <div className="relative min-w-0">
        <Calendar
          className={`pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 ${getIconSemanticClass('date')}`}
        />
        <Input
          type="date"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="min-w-0 w-full border-zinc-800 bg-zinc-900 pl-10 pr-3 text-white [color-scheme:dark]"
        />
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
    <div className={`grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 ${className}`.trim()}>
      <DateField label={startLabel} value={startDate} onChange={onStartDateChange} />
      <DateField label={endLabel} value={endDate} onChange={onEndDateChange} />
    </div>
  );
}
