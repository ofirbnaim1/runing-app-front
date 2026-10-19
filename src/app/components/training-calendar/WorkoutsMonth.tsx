import type { CSSProperties } from 'react';
import type { CalendarEvent } from '../../api/range-events-contracts';
import { t } from '../../i18n/i18n.ts';
import { formatWeekRange, type AthleteWeek, type WeekDay, type WeekEntry } from '../../utils/athleteWeek.ts';
import { cn } from '../ui/utils';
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
};

/**
 * The month as one milky card per week: the dates, km against the plan, and seven days with the workout
 * type (a pastel chip), the km and the empty status circle. The selected day opens inside its week.
 */
export function MonthWeekCards({ weeks, monthKey, selectedDate, eventsByDay, loading, onSelectDay, onOpenPlan, onOpenRun }: MonthWeekCardsProps) {
  const month = monthKey.slice(0, 7);
  const letters = getWeekdayLabels();
  return (
    <div className="g-wcards" data-testid="month-weeks">
      {weeks.map((week) => {
        const rings = buildWeekRings(week);
        const isCurrent = week.days.some((day) => day.isToday);
        const selectedDay = week.days.find((day) => day.dayKey === selectedDate);
        const km = rings.plannedKm > 0
          ? t('{done} of {planned} km', { done: kmText(rings.doneKm), planned: kmText(rings.plannedKm) })
          : rings.unplannedKm > 0 ? `${kmText(rings.unplannedKm)} ${t('km')}` : '';
        return (
          <section
            key={week.weekStart}
            className={cn('g-wcard', isCurrent && 'g-wcard-now')}
            aria-label={formatWeekRange(week.weekStart)}
            data-testid="month-week"
          >
            <header className="g-wcard-head">
              <h3>
                {formatWeekRange(week.weekStart)}
                {isCurrent ? <span className="g-wcard-tag">{t('This week')}</span> : null}
              </h3>
              {rings.plannedKm > 0 ? (
                <span className="g-wcard-bar" aria-hidden="true">
                  <i style={{ width: `${ringFraction(rings.doneKm, rings.plannedKm) * 100}%` }} />
                </span>
              ) : <span />}
              {km ? <span className="g-wcard-km g-num">{km}</span> : null}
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
                  onSelect={onSelectDay}
                />
              ))}
            </div>
            {selectedDay && !loading ? (
              <MonthDayList dayKey={selectedDate} day={selectedDay} onOpenPlan={onOpenPlan} onOpenRun={onOpenRun} />
            ) : null}
          </section>
        );
      })}
    </div>
  );
}

function WeekDayCell({ day, letter, outside, selected, race, onSelect }: {
  day: WeekDay;
  letter: string;
  outside: boolean;
  selected: boolean;
  race: boolean;
  onSelect: (dayKey: string) => void;
}) {
  const cell = getMonthDayCell(day);
  const kind: DayKind | null = cell?.kind ?? (race ? 'race' : null);
  const dayNumber = Number(day.dayKey.slice(8, 10));
  const label = [
    formatDayHeading(day.dayKey),
    day.isToday ? t('Today') : '',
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
        <>
          <span
            className="g-wd-chip"
            data-node={cell?.node ?? 'planned'}
            style={{ ...kindStyle(kind), '--p': `${Math.round((cell?.share ?? 0) * 100)}%` } as CSSProperties}
            aria-hidden="true"
          >
            {race ? '🏁 ' : ''}{t(KIND_SHORT[kind])}
          </span>
          <span className="g-wd-km g-num" data-planned={cell?.plannedOnly ? 'true' : undefined} aria-hidden="true">
            {cell && cell.km > 0 ? kmText(cell.km) : ''}
          </span>
          <span className="g-wd-nodes" aria-hidden="true">
            {cell ? <StatusNode kind={cell.node} size="sm" /> : null}
            {cell?.extraRun ? <StatusNode kind="unplanned" size="sm" /> : null}
          </span>
        </>
      ) : (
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
};

/** The selected day inside its week card: its workouts, then "באותו יום רצת" with the runs of the same day. */
export function MonthDayList({ dayKey, day, onOpenPlan, onOpenRun }: MonthDayListProps) {
  const { planned, extra } = day ? splitDayEntries(day) : { planned: [], extra: [] };
  const isToday = Boolean(day?.isToday);
  const open = (entry: WeekEntry) => (entry.actual ? onOpenRun(entry) : onOpenPlan(entry));
  return (
    <section className="g-mday" aria-labelledby={`month-day-${dayKey}`} data-testid="month-day">
      <h4 className="g-mday-head" id={`month-day-${dayKey}`}>
        {formatDayHeading(dayKey)}
        {isToday ? <span className="g-wcard-tag">{t('Today')}</span> : null}
      </h4>
      {planned.length === 0 && extra.length === 0 ? (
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
