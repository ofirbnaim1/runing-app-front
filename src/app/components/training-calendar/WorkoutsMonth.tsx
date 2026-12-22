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
import { entryAwaitsRun, getDayKind, getMonthDayCell, getMonthDayDots, getNodeKind, splitDayEntries, type DayKind } from './workouts-screen-model.ts';
import { getEntryKmText, getEntryTitle } from './TrainingCalendarCell';
import { breakAtJoints } from '../brand/FitOneLine';
import { formatShortDay } from '../../utils/coachGlass';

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
  /** Computer: a day holds its workouts by name (title + state), not dots. */
  rich?: boolean;
};

/**
 * The pinned month: one milky calendar where a cell holds only the day number and a dot per workout
 * (solid = run, ring = planned, grey ring = missed), so nothing in a cell is ever cut at 100% zoom.
 * Always six weeks, so the days under it never jump when the month changes.
 */
export function MonthCalendar({ weeks, monthKey, selectedDate, eventsByDay, onSelectDay, head, onSwipe, rich = false }: MonthCalendarProps) {
  const swipe = useSwipeStep(onSwipe);
  const month = monthKey.slice(0, 7);
  const letters = getWeekdayLabels();
  return (
    <div className="g-mcal" data-rich={rich ? 'true' : undefined} data-testid="month-calendar">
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
                rich={rich}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * What stands under a workout's name in a rich cell: done / not done / cancelled / planned (still ahead,
 * no estimate: it read as done), else the distance of a run nobody planned.
 */
function chipState(entry: WeekDay['entries'][number]): string {
  const node = getNodeKind(entry);
  if (node === 'done' || node === 'partial') return t('Done');
  if (node === 'missed') return t('Not done');
  if (node === 'cancelled') return t('Cancelled');
  if (entryAwaitsRun(entry)) return t('Planned');
  return getEntryKmText(entry);
}

function MonthDayCell({ day, outside, selected, race, away, onSelect, rich }: {
  day: WeekDay;
  outside: boolean;
  selected: boolean;
  race: boolean;
  away: boolean;
  onSelect: (dayKey: string) => void;
  rich: boolean;
}) {
  const cell = getMonthDayCell(day);
  const split = splitDayEntries(day);
  const entries = [...split.planned, ...split.extra];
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
      {rich ? (
        <span className="g-mc-chips" aria-hidden="true">
          {entries.map((entry) => {
            const state = chipState(entry);
            return (
              <span key={entry.id} className="g-mc-chip" style={kindStyle(getDayKind(entry))} data-node={getNodeKind(entry)} data-testid="month-cell-chip">
                <span className="g-mc-chip-name" dir="auto">{breakAtJoints(getEntryTitle(entry))}</span>
                {state ? <span className="g-mc-chip-state"><i />{state}</span> : null}
              </span>
            );
          })}
          {day.movedOut.map((entry) => (
            <span key={`${entry.id}-moved`} className="g-mc-chip" style={{ border: '1px dashed rgba(255, 255, 255, 0.22)', background: 'transparent', opacity: 0.75 }} data-testid="month-cell-moved">
              <span className="g-mc-chip-name" dir="auto" style={{ color: 'var(--g-muted)', fontWeight: 400 }}>{breakAtJoints(getEntryTitle(entry))}</span>
              <span className="g-mc-chip-state">{t('Moved to {date}', { date: formatShortDay(entry.dayKey) })}</span>
            </span>
          ))}
          {entries.length === 0 && race ? (
            <span className="g-mc-chip" style={kindStyle('race')} data-node="planned"><span className="g-mc-chip-name">{t('Race')}</span></span>
          ) : null}
        </span>
      ) : null}
      <span className="g-mc-dots" aria-hidden="true">
        {dots.map((dot) => <i key={dot.id} data-node={dot.node} style={kindStyle(dot.kind)} />)}
        {dots.length === 0 && race ? <i data-node="planned" style={kindStyle('race')} /> : null}
      </span>
    </button>
  );
}
