import { t, tk } from '../../i18n/i18n.ts';
import { chunkCalendarWeeks, formatCalendarWeekSummary, getWeekdayLabels, summarizeCalendarWeek } from './calendar-utils.ts';
import { TrainingCalendarCell } from './TrainingCalendarCell';
import type { CalendarDayCellModel, CalendarViewMode, CalendarWorkoutItem } from './types';
import type { CalendarEvent } from '../../api/range-events-contracts';

// Weeks start on Sunday (backend contract, same as the coach board).
const WEEKDAYS = [tk('Sun'), tk('Mon'), tk('Tue'), tk('Wed'), tk('Thu'), tk('Fri'), tk('Sat')];

type TrainingCalendarGridProps = {
  viewMode: Exclude<CalendarViewMode, 'list'>;
  cells: CalendarDayCellModel[];
  todayKey: string;
  /** Week totals need the range loaded; hide them while it loads or failed. */
  showWeekSummaries?: boolean;
  /** Races, notes and away days by day, shown as small markers on the cells. */
  eventsByDay?: Record<string, CalendarEvent[]>;
  onSelectDay: (dayKey: string) => void;
  onOpenWorkout?: (workout: CalendarWorkoutItem) => void;
};

export function TrainingCalendarGrid({ viewMode, cells, todayKey, showWeekSummaries = true, eventsByDay, onSelectDay, onOpenWorkout }: TrainingCalendarGridProps) {
  const weeks = chunkCalendarWeeks(cells);
  const narrowWeekdays = getWeekdayLabels();
  return (
    <div className="flex min-w-0 flex-col gap-2" data-calendar-grid={viewMode}>
      <div className="grid grid-cols-7 gap-1 lg:gap-2" aria-hidden="true">
        {WEEKDAYS.map((day, index) => (
          <span key={index} className="g-label min-w-0 text-center lg:ps-1 lg:text-start">
            <span className="lg:hidden">{narrowWeekdays[index]}</span>
            <span className="hidden lg:inline">{t(day)}</span>
          </span>
        ))}
      </div>
      {weeks.map((week) => {
        const summary = formatCalendarWeekSummary(summarizeCalendarWeek(week, todayKey));
        const visible = [summary.distance, summary.plan].filter(Boolean).join(' · ') || t('Nothing planned');
        return (
          <div key={week[0]?.dayKey} className="flex min-w-0 flex-col gap-1" data-calendar-week>
            <div className="grid grid-cols-7 gap-1 lg:gap-2">
              {week.map((cell) => (
                <div key={cell.dayKey} className="min-w-0">
                  <TrainingCalendarCell cell={cell} viewMode={viewMode} events={eventsByDay?.[cell.dayKey]} onSelectDay={onSelectDay} onOpenWorkout={onOpenWorkout} />
                </div>
              ))}
            </div>
            {showWeekSummaries ? (
              <p className="g-small g-num m-0 flex min-w-0 items-center justify-end gap-1.5 px-1 text-g-sub" data-week-summary>
                <span className="sr-only">{summary.label}</span>
                <span aria-hidden="true" className="g-muted">{t('Week')}</span>
                <span aria-hidden="true" className="truncate">{visible}</span>
              </p>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
