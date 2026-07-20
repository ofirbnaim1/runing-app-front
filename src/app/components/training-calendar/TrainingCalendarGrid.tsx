import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '../ui/button';
import { getRangeModeLabel, getWeekdayLabels } from './calendar-utils';
import { TrainingCalendarCell } from './TrainingCalendarCell';
import type { CalendarDayCellModel, CalendarRangeMode } from './types';

type TrainingCalendarGridProps = {
  title: string;
  rangeLabel: string;
  rangeMode: CalendarRangeMode;
  cells: CalendarDayCellModel[];
  onPreviousRange: () => void;
  onNextRange: () => void;
  onToday: () => void;
  onRangeModeChange: (rangeMode: CalendarRangeMode) => void;
  onSelectDay: (dayKey: string) => void;
};

export function TrainingCalendarGrid({
  title,
  rangeLabel,
  rangeMode,
  cells,
  onPreviousRange,
  onNextRange,
  onToday,
  onRangeModeChange,
  onSelectDay,
}: TrainingCalendarGridProps) {
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-white">{title}</h1>
          <p className="mt-1 text-sm text-zinc-400">{rangeLabel}</p>
        </div>

        <div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto sm:justify-end">
          <div className="relative min-w-0 flex-1 sm:flex-none">
            <select
              value={rangeMode}
              onChange={(event) => onRangeModeChange(event.target.value as CalendarRangeMode)}
              className="h-10 w-full appearance-none rounded-full border border-zinc-700 bg-zinc-900/80 pl-4 pr-10 text-sm text-zinc-100 outline-none transition-colors focus:border-blue-400 sm:min-w-[140px]"
              aria-label="Select calendar range"
            >
              <option value="week">1 week</option>
              <option value="twoWeeks">2 weeks</option>
              <option value="fourWeeks">4 weeks</option>
              <option value="month">Month</option>
            </select>
            <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
          </div>

          <Button type="button" variant="outline" size="sm" className="h-10 rounded-full border-zinc-700 px-4" onClick={onToday}>
            Today
          </Button>

          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" size="icon" className="h-10 w-10 rounded-full border-zinc-700" onClick={onPreviousRange} aria-label={`Previous ${getRangeModeLabel(rangeMode)}`}>
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button type="button" variant="outline" size="icon" className="h-10 w-10 rounded-full border-zinc-700" onClick={onNextRange} aria-label={`Next ${getRangeModeLabel(rangeMode)}`}>
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-medium uppercase tracking-[0.08em] text-zinc-500">
        {getWeekdayLabels().map((label) => (
          <div key={label} className="min-w-0 py-1">
            {label}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-7 items-stretch gap-1.5">
        {cells.map((cell) => (
          <div key={cell.dayKey} className="min-w-0">
            <TrainingCalendarCell cell={cell} rangeMode={rangeMode} onSelectDay={onSelectDay} />
          </div>
        ))}
      </div>
    </section>
  );
}
