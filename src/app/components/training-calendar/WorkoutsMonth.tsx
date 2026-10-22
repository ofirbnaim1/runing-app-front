import type { CSSProperties } from 'react';
import type { CalendarEvent } from '../../api/range-events-contracts';
import { t } from '../../i18n/i18n.ts';
import { formatWeekRange, type AthleteWeek, type WeekDay, type WeekEntry } from '../../utils/athleteWeek.ts';
import { cn } from '../ui/utils';
import { awayEventsOn } from '../calendar-events/calendar-events';
import { AwayDayRow } from './AwayDayRow';
import { getWeekdayLabels } from './calendar-utils';
import { kmText } from './calendar-week-model.ts';
import { formatDayHeading } from './CalendarDayPanel';
import { getEntryTitle } from './TrainingCalendarCell';
import { EntryFacts, StatusNode, nodeLabel } from './WorkoutsWeek';
import {
  buildWeekRings,
  getDayKind,
  getMonthDayCell,
  getNodeKind,
  ringFraction,
  splitDayEntries,
  summarizeMonthPlan,
  type DayKind,
} from './workouts-screen-model.ts';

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

/** Short name on a day chip; the full name in the month legend. */
const KIND_SHORT: Record<DayKind, string> = {
  easy: 'Easy',
  long: 'Long',
  intervals: 'Reps',
  threshold: 'Threshold',
  race: 'Race',
  other: 'Other',
  unplanned: 'Unplanned',
};
const KIND_NAME: Record<DayKind, string> = {
  easy: 'Easy run',
  long: 'Long run',
  intervals: 'Intervals',
  threshold: 'Threshold and tempo',
  race: 'Race',
  other: 'Other',
  unplanned: 'Unplanned',
};

const kindStyle = (kind: DayKind) => ({ '--c': KIND_COLOR[kind] }) as CSSProperties;

type MonthOverviewProps = {
  weeks: readonly AthleteWeek[];
  monthKey: string;
  todayKey: string;
};

/** On top of the month: km run against the whole plan, workouts done so far, and the km by workout type. */
export function MonthOverview({ weeks, monthKey, todayKey }: MonthOverviewProps) {
  const overview = summarizeMonthPlan(weeks, monthKey, todayKey);
  if (overview.plannedKm <= 0 && overview.byKind.length === 0) return null;
  const totalKm = overview.byKind.reduce((sum, item) => sum + item.km, 0);
  return (
    <div className="g-mov" data-testid="month-summary">
      <div className="g-mov-top">
        <p className="g-mov-km">
          <b className="g-num">{kmText(overview.doneKm)}</b>
          {overview.plannedKm > 0 ? <span>{t('of {planned} km', { planned: kmText(overview.plannedKm) })}</span> : <span>{t('km')}</span>}
        </p>
        {monthKey.slice(0, 7) <= todayKey.slice(0, 7) && overview.sessions > 0 ? (
          <p className="g-mov-side">
            {t('{done} of {total} workouts', { done: overview.doneSessions, total: overview.sessions })}
            <span>{t('up to today')}</span>
          </p>
        ) : null}
      </div>
      {totalKm > 0 ? (
        <>
          <div className="g-mov-bar" role="img" aria-label={t('Distance by workout type')}>
            {overview.byKind.map((item) => (
              <i key={item.kind} style={{ ...kindStyle(item.kind), width: `${(item.km / totalKm) * 100}%` }} />
            ))}
          </div>
          <ul className="g-mov-legend" aria-label={t('Distance by workout type')}>
            {overview.byKind.map((item) => (
              <li key={item.kind} style={kindStyle(item.kind)}>
                {t(KIND_NAME[item.kind])} <b className="g-num">{kmText(item.km)}</b>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </div>
  );
}

type MonthWeekCardsProps = {
  weeks: readonly AthleteWeek[];
  monthKey: string;
  selectedDate: string;
  eventsByDay?: Record<string, CalendarEvent[]>;
  loading: boolean;
  onSelectDay: (dayKey: string) => void;
  onOpenPlan: (entry: WeekEntry) => void;
  onOpenRun: (entry: WeekEntry, activityId?: string) => void;
  /** Opens the athlete's own unavailable span. */
  onOpenAway?: (event: CalendarEvent) => void;
};

/**
 * The month as one milky card per week: the dates and km against the plan (two lines, so the km never
 * leave the card), and seven days with the workout type as a pastel chip. The chip alone carries the
 * state (solid = run, outline = planned, struck = missed); the km and the circles of a day are in the
 * selected day, which opens inside its week, and in the cell's accessible label.
 */
export function MonthWeekCards({ weeks, monthKey, selectedDate, eventsByDay, loading, onSelectDay, onOpenPlan, onOpenRun, onOpenAway }: MonthWeekCardsProps) {
  const month = monthKey.slice(0, 7);
  const letters = getWeekdayLabels();
  return (
    <div className="g-wcards" data-testid="month-weeks">
      {weeks.map((week) => {
        const rings = buildWeekRings(week);
        const isCurrent = week.days.some((day) => day.isToday);
        const selectedDay = week.days.find((day) => day.dayKey === selectedDate);
        const km = rings.plannedKm > 0
          ? `${kmText(rings.doneKm)} / ${kmText(rings.plannedKm)}`
          : rings.unplannedKm > 0 ? kmText(rings.unplannedKm) : '';
        return (
          <section
            key={week.weekStart}
            className={cn('g-wcard', isCurrent && 'g-wcard-now')}
            aria-label={formatWeekRange(week.weekStart)}
            data-testid="month-week"
          >
            <header className="g-wcard-head">
              <div className="g-wcard-row">
                <h3>
                  {formatWeekRange(week.weekStart)}
                  {isCurrent ? <span className="g-wcard-tag">{t('This week')}</span> : null}
                </h3>
                {km ? <span className="g-wcard-km"><bdi dir="ltr" className="g-num">{km}</bdi> {t('km')}</span> : null}
              </div>
              {rings.plannedKm > 0 ? (
                <span className="g-wcard-bar" aria-hidden="true">
                  <i style={{ width: `${ringFraction(rings.doneKm, rings.plannedKm) * 100}%` }} />
                </span>
              ) : null}
            </header>
            <div className="g-wdays" role="group" aria-label={formatWeekRange(week.weekStart)}>
              {week.days.map((day) => (
                <WeekDayCell
                  key={day.dayKey}
                  day={day}
                  letter={letters[day.weekdayIndex] ?? ''}
                  outside={day.dayKey.slice(0, 7) !== month}
                  selected={day.dayKey === selectedDate}
                  race={Boolean(eventsByDay?.[day.dayKey]?.some((event) => event.type === 'race'))}
                  away={awayEventsOn(eventsByDay?.[day.dayKey]).length > 0}
                  onSelect={onSelectDay}
                />
              ))}
            </div>
            {selectedDay && !loading ? (
              <MonthDayList
                dayKey={selectedDate}
                day={selectedDay}
                away={awayEventsOn(eventsByDay?.[selectedDate])}
                onOpenPlan={onOpenPlan}
                onOpenRun={onOpenRun}
                onOpenAway={onOpenAway}
              />
            ) : null}
          </section>
        );
      })}
    </div>
  );
}

function WeekDayCell({ day, letter, outside, selected, race, away, onSelect }: {
  day: WeekDay;
  letter: string;
  outside: boolean;
  selected: boolean;
  race: boolean;
  away: boolean;
  onSelect: (dayKey: string) => void;
}) {
  const cell = getMonthDayCell(day);
  const kind: DayKind | null = cell?.kind ?? (race ? 'race' : null);
  const dayNumber = Number(day.dayKey.slice(8, 10));
  const label = [
    formatDayHeading(day.dayKey),
    day.isToday ? t('Today') : '',
    away ? t('Unavailable') : '',
    kind ? t(KIND_NAME[kind]) : t('Rest'),
    cell && cell.km > 0 ? `${kmText(cell.km)} ${t('km')}` : '',
    cell ? nodeLabel(cell.node) : '',
  ].filter(Boolean).join(', ');
  return (
    <button
      type="button"
      className={cn('g-wd', day.isToday && 'g-today-card')}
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
      <small aria-hidden="true">{letter}</small>
      <b aria-hidden="true">{dayNumber}</b>
      {kind ? (
        <span
          className="g-wd-chip"
          data-node={cell?.node ?? 'planned'}
          style={{ ...kindStyle(kind), '--p': `${Math.round((cell?.share ?? 0) * 100)}%` } as CSSProperties}
          aria-hidden="true"
        >
          {race ? '🏁 ' : ''}{t(KIND_SHORT[kind])}
        </span>
      ) : away ? null : (
        <span className="g-wd-rest" aria-hidden="true">{t('Rest')}</span>
      )}
    </button>
  );
}

type MonthDayListProps = {
  dayKey: string;
  day: WeekDay | undefined;
  onOpenPlan: (entry: WeekEntry) => void;
  onOpenRun: (entry: WeekEntry, activityId?: string) => void;
  away?: readonly CalendarEvent[];
  onOpenAway?: (event: CalendarEvent) => void;
};

/**
 * The selected day inside its week card: an unavailable span first, its workouts, then "באותו יום רצת"
 * with the runs of the same day.
 */
export function MonthDayList({ dayKey, day, onOpenPlan, onOpenRun, away = [], onOpenAway }: MonthDayListProps) {
  const { planned, extra } = day ? splitDayEntries(day) : { planned: [], extra: [] };
  const isToday = Boolean(day?.isToday);
  const open = (entry: WeekEntry) => (entry.actual ? onOpenRun(entry) : onOpenPlan(entry));
  return (
    <section className="g-mday" aria-labelledby={`month-day-${dayKey}`} data-testid="month-day">
      <h4 className="g-mday-head" id={`month-day-${dayKey}`}>
        {formatDayHeading(dayKey)}
        {isToday ? <span className="g-wcard-tag">{t('Today')}</span> : null}
      </h4>
      {away.map((event) => <AwayDayRow key={event.eventId} event={event} onOpen={onOpenAway} />)}
      {planned.length === 0 && extra.length === 0 && away.length === 0 ? (
        <p className="g-mday-rest">☾ {t('Rest')}</p>
      ) : null}
      {planned.map((entry) => <DayRow key={entry.id} entry={entry} onOpen={open} />)}
      {extra.length > 0 ? (
        <>
          {planned.length > 0 ? <p className="g-mday-sub">{t('Same day you also ran')}</p> : null}
          {extra.map((entry) => <DayRow key={entry.id} entry={entry} onOpen={(item) => onOpenRun(item)} />)}
        </>
      ) : null}
    </section>
  );
}

function DayRow({ entry, onOpen }: { entry: WeekEntry; onOpen: (entry: WeekEntry) => void }) {
  const kind = getNodeKind(entry);
  return (
    <button
      type="button"
      className="g-dr"
      style={kindStyle(getDayKind(entry))}
      data-unplanned={kind === 'unplanned' ? 'true' : undefined}
      data-state={entry.state}
      data-testid="month-day-row"
      onClick={() => onOpen(entry)}
    >
      <span className="g-dr-type" aria-hidden="true" />
      <StatusNode kind={kind} label={nodeLabel(kind)} />
      <span className="g-dr-name">
        <b>{getEntryTitle(entry)}</b>
        <EntryFacts entry={entry} />
      </span>
      <span className="g-dr-open" aria-hidden="true">‹</span>
    </button>
  );
}
