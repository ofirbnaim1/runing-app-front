import { type CSSProperties, type ReactNode } from 'react';
import type { CalendarEvent } from '../../api/range-events-contracts';
import { t } from '../../i18n/i18n.ts';
import { formatWeekRange, type AthleteWeek, type WeekDay } from '../../utils/athleteWeek.ts';
import { awayEventsOn } from '../calendar-events/calendar-events';
import { useSwipeStep } from './PeriodBar';
import { getWeekdayLabels } from './calendar-utils';
import { formatDayCount, kmText } from './calendar-week-model.ts';
import { formatDayHeading } from './CalendarDayPanel';
import { nodeLabel } from './WorkoutsWeek';
import { getMonthDayCell, getMonthDayDots, type DayKind } from './workouts-screen-model.ts';

/** Milky pastel per workout type (tokens in glass.css). */
const KIND_COLOR: Record<DayKind, string> = {
  easy: 'var(--g-t-easy)',
  long: 'var(--g-t-long)',
  intervals: 'var(--g-t-int)',
  threshold: 'var(--g-t-thr)',
  race: 'var(--g-t-race)',
  other: 'var(--g-t-other)',
  unplanned: 'var(--g-t-unplanned)',
};

/** The full type name, in a cell's accessible label. */
const KIND_NAME: Record<DayKind, string> = {
  easy: 'Easy run',
  long: 'Long run',
  intervals: 'Intervals',
  threshold: 'Threshold and tempo',
  race: 'Race',
  other: 'Other',
  unplanned: 'Unplanned',
};

export const kindStyle = (kind: DayKind) => ({ '--c': KIND_COLOR[kind] }) as CSSProperties;

type MonthCalendarProps = {
  weeks: readonly AthleteWeek[];
  monthKey: string;
  selectedDate: string;
  eventsByDay?: Record<string, CalendarEvent[]>;
  onSelectDay: (dayKey: string) => void;
  /** Above the weekday letters: the month as a picker button. */
  head?: ReactNode;
  /** A sideways swipe on the days: -1 = previous month, 1 = next month. */
  onSwipe?: (step: -1 | 1) => void;
};

/**
 * The pinned month: one milky calendar where a cell holds only the day number and a dot per workout
 * (solid = run, ring = planned, grey ring = missed), so nothing in a cell is ever cut at 100% zoom.
 * Always six weeks, so the days under it never jump when the month changes.
 */
export function MonthCalendar({ weeks, monthKey, selectedDate, eventsByDay, onSelectDay, head, onSwipe }: MonthCalendarProps) {
  const swipe = useSwipeStep(onSwipe);
  const month = monthKey.slice(0, 7);
  const letters = getWeekdayLabels();
  return (
    <div className="g-mcal" data-testid="month-calendar">
      {head}
      <div
        role="grid"
        aria-label={t('Month')}
        className="g-mcal-grid"
        {...swipe}
      >
        <div className="g-mcal-row g-mcal-letters" role="row" aria-hidden="true">
          {letters.map((letter) => <span key={letter}>{letter}</span>)}
        </div>
        {weeks.map((week) => (
          <div key={week.weekStart} className="g-mcal-row" role="row" aria-label={formatWeekRange(week.weekStart)} data-testid="month-week">
            {week.days.map((day) => (
              <MonthDayCell
                key={day.dayKey}
                day={day}
                outside={day.dayKey.slice(0, 7) !== month}
                selected={day.dayKey === selectedDate}
                race={Boolean(eventsByDay?.[day.dayKey]?.some((event) => event.type === 'race'))}
                away={awayEventsOn(eventsByDay?.[day.dayKey]).length > 0}
                onSelect={onSelectDay}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function MonthDayCell({ day, outside, selected, race, away, onSelect }: {
  day: WeekDay;
  outside: boolean;
  selected: boolean;
  race: boolean;
  away: boolean;
  onSelect: (dayKey: string) => void;
}) {
  const cell = getMonthDayCell(day);
  const dots = getMonthDayDots(day);
  const kind: DayKind | null = cell?.kind ?? (race ? 'race' : null);
  const dayNumber = Number(day.dayKey.slice(8, 10));
  const label = [
    formatDayHeading(day.dayKey),
    day.isToday ? t('Today') : '',
    away ? t('Unavailable') : '',
    kind ? t(KIND_NAME[kind]) : t('Rest'),
    formatDayCount(day.entries.length),
    cell && cell.km > 0 ? `${kmText(cell.km)} ${t('km')}` : '',
    cell ? nodeLabel(cell.node) : '',
  ].filter(Boolean).join(', ');
  return (
    <button
      type="button"
      role="gridcell"
      className="g-mc"
      data-today={day.isToday ? 'true' : undefined}
      data-rest={kind ? undefined : 'true'}
      data-future={!day.isPast && !day.isToday ? 'true' : undefined}
      data-outside={outside ? 'true' : undefined}
      data-away={away ? 'true' : undefined}
      aria-pressed={selected}
      aria-label={label}
      aria-current={day.isToday ? 'date' : undefined}
      data-testid="month-cell"
      data-day={day.dayKey}
      onClick={() => onSelect(day.dayKey)}
    >
      <b aria-hidden="true">{dayNumber}</b>
      <span className="g-mc-dots" aria-hidden="true">
        {dots.map((dot) => <i key={dot.id} data-node={dot.node} style={kindStyle(dot.kind)} />)}
        {dots.length === 0 && race ? <i data-node="planned" style={kindStyle('race')} /> : null}
      </span>
    </button>
  );
}
