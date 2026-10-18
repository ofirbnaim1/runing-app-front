import type { CalendarEvent } from '../../api/range-events-contracts';
import { t } from '../../i18n/i18n.ts';
import type { AthleteWeek, WeekDay, WeekEntry } from '../../utils/athleteWeek.ts';
import { cn } from '../ui/utils';
import { getWeekdayLabels } from './calendar-utils';
import { kmText } from './calendar-week-model.ts';
import { formatDayHeading } from './CalendarDayPanel';
import { getEntryTitle } from './TrainingCalendarCell';
import { EntryFacts, StatusNode, nodeLabel } from './WorkoutsWeek';
import { getMonthCellNode, getNodeKind, splitDayEntries, summarizeMonth } from './workouts-screen-model.ts';

type QuietMonthGridProps = {
  weeks: readonly AthleteWeek[];
  monthKey: string;
  todayKey: string;
  selectedDate: string;
  eventsByDay?: Record<string, CalendarEvent[]>;
  showSummary: boolean;
  onSelectDay: (dayKey: string) => void;
};

/**
 * The month as a quiet grid: the date and one small empty circle per day (a dot when there is more than
 * one run, 🏁 on a race day). Today is the only card; the selected day has a soft frame. No tags.
 */
export function QuietMonthGrid({ weeks, monthKey, todayKey, selectedDate, eventsByDay, showSummary, onSelectDay }: QuietMonthGridProps) {
  const month = monthKey.slice(0, 7);
  const summary = summarizeMonth(weeks, month, todayKey);
  const isPastOrCurrent = month <= todayKey.slice(0, 7);
  return (
    <div className="flex min-w-0 flex-col gap-3" data-testid="quiet-month">
      {showSummary && isPastOrCurrent && summary.sessions > 0 ? (
        <p className="g-msum" data-testid="month-summary">
          {t('So far {km} km of the plan', { km: kmText(summary.doneKm) })}
          {' · '}
          {t('{done} of {total} workouts', { done: summary.doneSessions, total: summary.sessions })}
        </p>
      ) : null}
      <div className="g-mgrid" role="group" aria-label={t('Month')}>
        {getWeekdayLabels().map((label, index) => (
          <span key={index} className="g-mw" aria-hidden="true">{label}</span>
        ))}
        {weeks.flatMap((week) => week.days).map((day) => (
          <MonthCell
            key={day.dayKey}
            day={day}
            outside={day.dayKey.slice(0, 7) !== month}
            selected={day.dayKey === selectedDate}
            race={Boolean(eventsByDay?.[day.dayKey]?.some((event) => event.type === 'race'))}
            onSelect={onSelectDay}
          />
        ))}
      </div>
    </div>
  );
}

function MonthCell({ day, outside, selected, race, onSelect }: {
  day: WeekDay;
  outside: boolean;
  selected: boolean;
  race: boolean;
  onSelect: (dayKey: string) => void;
}) {
  const node = getMonthCellNode(day);
  const dayNumber = Number(day.dayKey.slice(8, 10));
  const label = [
    formatDayHeading(day.dayKey),
    day.isToday ? t('Today') : '',
    node ? nodeLabel(node.kind) : t('Rest'),
    race ? t('Race') : '',
  ].filter(Boolean).join(', ');
  return (
    <button
      type="button"
      className={cn('g-mc', day.isToday && 'g-today-card')}
      data-rest={node ? undefined : 'true'}
      data-future={!day.isPast && !day.isToday ? 'true' : undefined}
      data-outside={outside ? 'true' : undefined}
      aria-pressed={selected}
      aria-label={label}
      aria-current={day.isToday ? 'date' : undefined}
      data-testid="month-cell"
      data-day={day.dayKey}
      onClick={() => onSelect(day.dayKey)}
    >
      <b>{dayNumber}</b>
      <span className="g-mc-marks" aria-hidden="true">
        {race ? <span>🏁</span> : node ? <StatusNode kind={node.kind} size="sm" /> : null}
        {node?.more ? <span className="g-mc-plus" /> : null}
      </span>
    </button>
  );
}

type MonthDayListProps = {
  dayKey: string;
  day: WeekDay | undefined;
  onOpenPlan: (entry: WeekEntry) => void;
  onOpenRun: (entry: WeekEntry, activityId?: string) => void;
};

/** The selected day under the grid: its workouts, then "באותו יום רצת" with the runs of the same day. */
export function MonthDayList({ dayKey, day, onOpenPlan, onOpenRun }: MonthDayListProps) {
  const { planned, extra } = day ? splitDayEntries(day) : { planned: [], extra: [] };
  const isToday = Boolean(day?.isToday);
  const open = (entry: WeekEntry) => (entry.actual ? onOpenRun(entry) : onOpenPlan(entry));
  return (
    <section className="g-mday" aria-labelledby={`month-day-${dayKey}`} data-testid="month-day">
      <h2 className="g-mday-head" id={`month-day-${dayKey}`}>
        {isToday ? `${t('Today')} · ` : ''}{formatDayHeading(dayKey)}
      </h2>
      {planned.length === 0 && extra.length === 0 ? (
        <p className="g-mday-rest">☾ {t('Rest')}</p>
      ) : null}
      {planned.map((entry) => (
        <div key={entry.id} className={cn(isToday && 'g-today-card')}>
          <DayRow entry={entry} onOpen={open} />
        </div>
      ))}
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
      data-unplanned={kind === 'unplanned' ? 'true' : undefined}
      data-state={entry.state}
      data-testid="month-day-row"
      onClick={() => onOpen(entry)}
    >
      <StatusNode kind={kind} label={nodeLabel(kind)} />
      <span className="g-dr-name">
        <b>{getEntryTitle(entry)}</b>
        <EntryFacts entry={entry} />
      </span>
      <span className="g-muted" aria-hidden="true">‹</span>
    </button>
  );
}
