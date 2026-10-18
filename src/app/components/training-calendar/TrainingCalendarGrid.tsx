import { t, tk } from '../../i18n/i18n.ts';
import type { CalendarEvent } from '../../api/range-events-contracts';
import type { AthleteWeek } from '../../utils/athleteWeek.ts';
import { cn } from '../ui/utils';
import { formatWeekKm, weekProgressFraction } from './calendar-week-model.ts';
import { getWeekdayLabels } from './calendar-utils.ts';
import { TrainingCalendarCell } from './TrainingCalendarCell';

// Weeks start on Sunday (backend contract, same as the coach board).
const WEEKDAYS = [tk('Sun'), tk('Mon'), tk('Tue'), tk('Wed'), tk('Thu'), tk('Fri'), tk('Sat')];

type TrainingCalendarGridProps = {
  /** The month's weeks, Sunday first (spill-over days of the neighbour months included). */
  weeks: AthleteWeek[];
  /** First day of the shown month (yyyy-MM-dd): days of other months are dimmed. */
  monthKey: string;
  selectedDate: string;
  /** Week totals need the range loaded; hide them while it loads or failed. */
  showWeekSummaries?: boolean;
  /** Races, notes and away days by day, shown as small markers on the cells. */
  eventsByDay?: Record<string, CalendarEvent[]>;
  onSelectDay: (dayKey: string) => void;
};

/**
 * The month: a dot per workout (outline = planned, filled = done). From `lg` the weeks get a summary
 * column at the end of each row ("21 of 48 km") and the cells list workout name and distance.
 */
export function TrainingCalendarGrid({ weeks, monthKey, selectedDate, showWeekSummaries = true, eventsByDay, onSelectDay }: TrainingCalendarGridProps) {
  const narrowWeekdays = getWeekdayLabels();
  const month = monthKey.slice(0, 7);
  const rowClass = 'grid grid-cols-7 gap-1 lg:grid-cols-[repeat(7,minmax(0,1fr))_minmax(104px,128px)] lg:gap-2';
  return (
    <div className="flex min-w-0 flex-col gap-1 lg:gap-2" data-calendar-grid="month">
      <div className={rowClass} aria-hidden="true">
        {WEEKDAYS.map((day, index) => (
          <span key={day} className="g-label min-w-0 text-center lg:ps-1 lg:text-start">
            <span className="lg:hidden">{narrowWeekdays[index]}</span>
            <span className="hidden lg:inline">{t(day)}</span>
          </span>
        ))}
        {showWeekSummaries ? <span className="g-label hidden min-w-0 lg:block lg:text-start">{t('Week')}</span> : null}
      </div>
      {weeks.map((week) => {
        const km = formatWeekKm(week.totals);
        return (
          <div key={week.weekStart} className={rowClass} data-calendar-week>
            {week.days.map((day) => (
              <div key={day.dayKey} className="min-w-0">
                <TrainingCalendarCell
                  day={day}
                  inMonth={day.dayKey.startsWith(month)}
                  isSelected={day.dayKey === selectedDate}
                  events={eventsByDay?.[day.dayKey]}
                  onSelectDay={onSelectDay}
                />
              </div>
            ))}
            {showWeekSummaries ? (
              <div className={cn('hidden min-w-0 flex-col justify-center gap-1.5 rounded-g-md px-2 lg:flex')} data-week-summary>
                <span className="g-num t-caption font-semibold text-g-text">{km || t('Nothing planned')}</span>
                {week.totals.plannedKm > 0 ? (
                  <span aria-hidden="true" className="block h-1 overflow-hidden rounded-full bg-white/10">
                    <span className="block h-full rounded-full" style={{ width: `${Math.round(weekProgressFraction(week.totals) * 100)}%`, background: 'var(--g-good)' }} />
                  </span>
                ) : null}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
