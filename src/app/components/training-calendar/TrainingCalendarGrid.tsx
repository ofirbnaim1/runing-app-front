import { TrainingCalendarCell } from './TrainingCalendarCell';
import type { CalendarDayCellModel, CalendarViewMode } from './types';

// Weeks start on Sunday (backend contract).
const WEEKDAYS = [
  { short: 'S', long: 'Sun' },
  { short: 'M', long: 'Mon' },
  { short: 'T', long: 'Tue' },
  { short: 'W', long: 'Wed' },
  { short: 'T', long: 'Thu' },
  { short: 'F', long: 'Fri' },
  { short: 'S', long: 'Sat' },
];

type TrainingCalendarGridProps = {
  viewMode: Exclude<CalendarViewMode, 'list'>;
  cells: CalendarDayCellModel[];
  onSelectDay: (dayKey: string) => void;
};

export function TrainingCalendarGrid({ viewMode, cells, onSelectDay }: TrainingCalendarGridProps) {
  return (
    <div className="flex min-w-0 flex-col gap-2" data-calendar-grid={viewMode}>
      <div className="grid grid-cols-7 gap-1 lg:gap-2" aria-hidden="true">
        {WEEKDAYS.map((day, index) => (
          <span key={index} className="g-label min-w-0 text-center lg:pl-1 lg:text-left">
            <span className="lg:hidden">{day.short}</span>
            <span className="hidden lg:inline">{day.long}</span>
          </span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1 lg:gap-2">
        {cells.map((cell) => (
          <div key={cell.dayKey} className="min-w-0">
            <TrainingCalendarCell cell={cell} viewMode={viewMode} onSelectDay={onSelectDay} />
          </div>
        ))}
      </div>
    </div>
  );
}
