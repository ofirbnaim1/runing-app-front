import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '../ui/button';
import { getWeekdayLabels } from './calendar-utils';
import { TrainingCalendarCell } from './TrainingCalendarCell';
import type { CalendarDayCellModel } from './types';

type TrainingCalendarGridProps = {
  monthLabel: string;
  cells: CalendarDayCellModel[];
  onPreviousMonth: () => void;
  onNextMonth: () => void;
  onToday: () => void;
  onSelectDay: (dayKey: string) => void;
};

export function TrainingCalendarGrid({
  monthLabel,
  cells,
  onPreviousMonth,
  onNextMonth,
  onToday,
  onSelectDay,
}: TrainingCalendarGridProps) {
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-white">Calendar</h1>
          <p className="text-sm text-zinc-400">{monthLabel}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" size="sm" className="border-zinc-700" onClick={onPreviousMonth}>
            <ChevronLeft className="h-4 w-4" />
            Prev
          </Button>
          <Button type="button" variant="outline" size="sm" className="border-zinc-700" onClick={onToday}>
            Today
          </Button>
          <Button type="button" variant="outline" size="sm" className="border-zinc-700" onClick={onNextMonth}>
            Next
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center text-xs text-zinc-500">
        {getWeekdayLabels().map((label) => (
          <div key={label} className="min-w-0 py-1">
            {label}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-1">
        {cells.map((cell) => (
          <div key={cell.dayKey} className="min-w-0">
            <TrainingCalendarCell cell={cell} onSelectDay={onSelectDay} />
          </div>
        ))}
      </div>
    </section>
  );
}
