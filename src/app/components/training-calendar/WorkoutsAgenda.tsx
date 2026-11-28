import { Heart } from 'lucide-react';
import type { ReactNode } from 'react';
import type { CalendarEvent } from '../../api/range-events-contracts';
import { t } from '../../i18n/i18n.ts';
import { formatWeekRange, type WeekDay, type WeekEntry } from '../../utils/athleteWeek.ts';
import { EMPTY_METRIC, formatDuration, formatPace, formatPaceText } from '../../utils/formatters';
import { awayEventsOn } from '../calendar-events/calendar-events';
import { ReviewedMark } from '../glass';
import { AwayDayRow } from './AwayDayRow';
import { formatDayHeading } from './CalendarDayPanel';
import { getMonthLabel } from './calendar-utils';
import { dayKeyToDate } from './calendar-url-state';
import { kmText } from './calendar-week-model.ts';
import { getEntryTitle } from './TrainingCalendarCell';
import { kindStyle } from './WorkoutsMonth';
import { getDayKind, splitDayEntries } from './workouts-screen-model.ts';
import { plannedPaceSeconds, type AgendaRow } from './agenda-model.ts';
import { breakAtJoints, FitOneLine } from '../brand/FitOneLine';
import { MovedTrace, PlannedForLine } from '../week/MovedWorkout';

/** The id of a day's row, for scrolling to it. */
export const agendaRowId = (dayKey: string) => `agenda-${dayKey}`;

type WorkoutsAgendaProps = {
  rows: readonly AgendaRow[];
  selectedDate: string;
  eventsByDay?: Record<string, CalendarEvent[]>;
  onOpenPlan: (entry: WeekEntry) => void;
  onOpenRun: (entry: WeekEntry, activityId?: string) => void;
  onOpenAway?: (event: CalendarEvent) => void;
};

/**
 * The days under the pinned month (beside it on a computer), running on from month to month: a card per
 * day with a workout, one quiet line per rest day. Each workout is its name over one line of facts.
 */
export function WorkoutsAgenda({ rows, selectedDate, eventsByDay, onOpenPlan, onOpenRun, onOpenAway }: WorkoutsAgendaProps) {
  const open = (entry: WeekEntry) => (entry.actual ? onOpenRun(entry) : onOpenPlan(entry));
  return (
    <div className="g-ag" data-testid="calendar-agenda">
      {rows.map((row) => {
        if (row.kind === 'month') return <h2 key={row.key} className="g-ag-month">{getMonthLabel(dayKeyToDate(`${row.month}-01`))}</h2>;
        if (row.kind === 'week') return <p key={row.key} className="g-ag-week">{t('Week of {range}', { range: formatWeekRange(row.weekStart) })}</p>;
        const dayKey = row.kind === 'loading' ? row.dayKey : row.day.dayKey;
        const active = dayKey === selectedDate ? 'true' : undefined;
        if (row.kind === 'loading') {
          return (
            <div key={row.key} id={agendaRowId(dayKey)} data-agenda-day={dayKey} className="g-ag-rest" data-loading="true">
              <span>{formatDayHeading(dayKey)}</span><span>{t('Loading…')}</span>
            </div>
          );
        }
        if (row.kind === 'rest') {
          return (
            <div key={row.key} id={agendaRowId(dayKey)} data-agenda-day={dayKey} className="g-ag-rest" data-active={active}>
              <span>{formatDayHeading(dayKey)}</span><span>{t('Rest')}</span>
            </div>
          );
        }
        return (
          <AgendaDay
            key={row.key}
            day={row.day}
            active={Boolean(active)}
            away={awayEventsOn(eventsByDay?.[dayKey])}
            onOpen={open}
            onOpenRun={onOpenRun}
            onOpenAway={onOpenAway}
          />
        );
      })}
    </div>
  );
}

function AgendaDay({ day, active, away, onOpen, onOpenRun, onOpenAway }: {
  day: WeekDay;
  active: boolean;
  away: readonly CalendarEvent[];
  onOpen: (entry: WeekEntry) => void;
  onOpenRun: (entry: WeekEntry, activityId?: string) => void;
  onOpenAway?: (event: CalendarEvent) => void;
}) {
  // The planned workouts first, then the runs nobody planned.
  const { planned, extra } = splitDayEntries(day);
  return (
    <section
      id={agendaRowId(day.dayKey)}
      data-agenda-day={day.dayKey}
      className="g-ag-day"
      data-active={active ? 'true' : undefined}
      aria-labelledby={`agenda-head-${day.dayKey}`}
      data-testid="agenda-day"
    >
      <h3 className="g-ag-head" id={`agenda-head-${day.dayKey}`}>
        <span>{formatDayHeading(day.dayKey)}</span>
        {day.isToday ? <span className="g-wcard-tag">{t('Today')}</span> : null}
      </h3>
      {away.map((event) => <AwayDayRow key={event.eventId} event={event} onOpen={onOpenAway} />)}
      {day.entries.length === 0 && day.movedOut.length === 0 && away.length === 0 ? <p className="g-ag-free">{t('Rest')}</p> : null}
      {planned.map((entry) => <AgendaEntry key={entry.id} entry={entry} onOpen={onOpen} />)}
      {extra.map((entry) => <AgendaEntry key={entry.id} entry={entry} onOpen={(item) => onOpenRun(item)} />)}
      {day.movedOut.map((entry) => <MovedTrace key={`${entry.id}-moved`} entry={entry} onOpen={onOpen} />)}
    </section>
  );
}

export function AgendaEntry({ entry, onOpen }: { entry: WeekEntry; onOpen: (entry: WeekEntry) => void }) {
  return (
    <button
      type="button"
      className="g-ag-row"
      style={kindStyle(getDayKind(entry))}
      data-done={entry.actual ? 'true' : undefined}
      data-state={entry.state}
      data-reviewed={entry.reviewed ? 'true' : undefined}
      data-testid="agenda-row"
      onClick={() => onOpen(entry)}
    >
      <span className="g-ag-type" aria-hidden="true" />
      <span className="g-ag-name">
        <b><FitOneLine minPx={11} dir="auto">{breakAtJoints(getEntryTitle(entry))}</FitOneLine></b>
        <AgendaFacts entry={entry} />
        <PlannedForLine entry={entry} />
      </span>
      {entry.reviewed ? <ReviewedMark className="self-center" /> : null}
    </button>
  );
}

/** Numbers stay left-to-right inside the Hebrew line. */
function Num({ children }: { children: ReactNode }) {
  return <bdi dir="ltr" className="g-num">{children}</bdi>;
}

/**
 * One line, dot separated. Run: km · time · pace · heart rate, the whole day's runs of that workout.
 * Not run yet: the estimate, "~" on each, km · time · pace.
 */
export function AgendaFacts({ entry }: { entry: WeekEntry }) {
  const parts: ReactNode[] = [];
  const run = entry.actual;
  if (run && run.km > 0) {
    const runs = [run, ...entry.moreRuns];
    const km = runs.reduce((sum, item) => sum + item.km, 0);
    const seconds = runs.reduce((sum, item) => sum + item.seconds, 0);
    parts.push(<span key="km"><Num>{kmText(km)}</Num> {t('km')}</span>);
    if (seconds > 0) parts.push(<Num key="time">{formatDuration(seconds)}</Num>);
    const pace = run.pace ? formatPaceText(run.pace) : '';
    if (pace && pace !== EMPTY_METRIC) parts.push(<Num key="pace">{pace}</Num>);
    if (run.avgHr) {
      parts.push(
        <span key="hr" className="g-ag-hr">
          <Heart aria-hidden="true" /><Num>{String(run.avgHr)}</Num><span className="sr-only">{t('bpm')}</span>
        </span>,
      );
    }
  } else {
    if (entry.plannedKm && entry.plannedKm > 0) parts.push(<span key="km"><Num>{`~${kmText(entry.plannedKm)}`}</Num> {t('km')}</span>);
    if (entry.plannedSeconds && entry.plannedSeconds > 0) parts.push(<Num key="time">{`~${formatDuration(entry.plannedSeconds)}`}</Num>);
    const pace = plannedPaceSeconds(entry.plannedKm, entry.plannedSeconds);
    if (pace) parts.push(<Num key="pace">{`~${formatPace(pace)}`}</Num>);
  }
  if (parts.length === 0) return null;
  return (
    <span className="g-ag-facts" data-entry-facts>
      {parts.map((part, index) => (index === 0 ? part : [<i key={`dot-${index}`} aria-hidden="true">·</i>, part]))}
    </span>
  );
}
