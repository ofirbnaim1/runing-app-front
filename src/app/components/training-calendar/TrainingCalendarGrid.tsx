import { chunkCalendarWeeks, formatCalendarWeekSummary, summarizeCalendarWeek } from './calendar-utils.ts';
import { TrainingCalendarCell } from './TrainingCalendarCell';
import type { CalendarDayCellModel, CalendarViewMode, CalendarWorkoutItem } from './types';

// Weeks start on Sunday (backend contract, same as the coach board).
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
  todayKey: string;
  /** Week totals need the range loaded; hide them while it loads or failed. */
  showWeekSummaries?: boolean;
  onSelectDay: (dayKey: string) => void;
  onOpenWorkout?: (workout: CalendarWorkoutItem) => void;
};

export function TrainingCalendarGrid({ viewMode, cells, todayKey, showWeekSummaries = true, onSelectDay, onOpenWorkout }: TrainingCalendarGridProps) {
  const weeks = chunkCalendarWeeks(cells);
  return (
    <div className="flex min-w-0 flex-col gap-2" data-calendar-grid={viewMode}>
      <div className="grid grid-cols-7 gap-1 lg:gap-2" aria-hidden="true">
        {WEEKDAYS.map((day, index) => (
          <span key={index} className="g-label min-w-0 text-center lg:ps-1 lg:text-start">
            <span className="lg:hidden">{day.short}</span>
            <span className="hidden lg:inline">{day.long}</span>
          </span>
        ))}
      </div>
      {weeks.map((week) => {
        const summary = formatCalendarWeekSummary(summarizeCalendarWeek(week, todayKey));
        const visible = [summary.distance, summary.plan].filter(Boolean).join(' · ') || 'Nothing planned';
        return (
          <div key={week[0]?.dayKey} className="flex min-w-0 flex-col gap-1" data-calendar-week>
            <div className="grid grid-cols-7 gap-1 lg:gap-2">
              {week.map((cell) => (
                <div key={cell.dayKey} className="min-w-0">
                  <TrainingCalendarCell cell={cell} viewMode={viewMode} onSelectDay={onSelectDay} onOpenWorkout={onOpenWorkout} />
                </div>
              ))}
            </div>
            {showWeekSummaries ? (
              <p className="g-small g-num m-0 flex min-w-0 items-center justify-end gap-1.5 px-1 text-g-sub" data-week-summary>
                <span className="sr-only">{summary.label}</span>
                <span aria-hidden="true" className="g-muted">Week</span>
                <span aria-hidden="true" className="truncate">{visible}</span>
              </p>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
