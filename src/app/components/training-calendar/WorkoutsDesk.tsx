import { ChevronLeft } from 'lucide-react';
import type { CalendarEvent } from '../../api/range-events-contracts';
import { t } from '../../i18n/i18n.ts';
import { formatWeekRange, weekStartKey, type AthleteWeek, type WeekEntry } from '../../utils/athleteWeek.ts';
import { awayEventsOn } from '../calendar-events/calendar-events';
import { GlassCard } from '../glass';
import { AwayDayRow } from './AwayDayRow';
import { formatDayHeading } from './CalendarDayPanel';
import { getMonthLabel } from './calendar-utils';
import { dayKeyToDate } from './calendar-url-state';
import { kmText } from './calendar-week-model.ts';
import { PeriodBar } from './PeriodBar';
import { MovedTrace } from '../week/MovedWorkout';
import { AgendaEntry } from './WorkoutsAgenda';
import { MonthCalendar } from './WorkoutsMonth';
import { buildWeekRings, dayAwaitsRun, splitDayEntries } from './workouts-screen-model.ts';

export type DeskView = 'month' | 'week';

type Props = {
  /** Every loaded week; the month shows six of them, the week view one. */
  weeks: readonly AthleteWeek[];
  monthWeeks: readonly AthleteWeek[];
  /** "2026-11" */
  month: string;
  selected: string;
  todayKey: string;
  view: DeskView;
  eventsByDay: Record<string, CalendarEvent[]>;
  onView: (view: DeskView | 'list') => void;
  onSelectDay: (dayKey: string) => void;
  /** -1 = the period before, 1 = the one after (a month, or a week in the week view). */
  onStep: (step: -1 | 1) => void;
  onOpenPlan: (entry: WeekEntry) => void;
  onOpenRun: (entry: WeekEntry, activityId?: string) => void;
  onOpenAway: (event: CalendarEvent) => void;
};

/** The three views of the workouts screen on the computer: the month, one week of it, the history list. */
export function DeskViewChips({ view, onView }: { view: DeskView | 'list'; onView: (view: DeskView | 'list') => void }) {
  const options: Array<{ key: DeskView | 'list'; label: string }> = [
    { key: 'month', label: t('Month') },
    { key: 'week', label: t('Week') },
    { key: 'list', label: t('List') },
  ];
  return (
    <div className="flex shrink-0 items-center gap-2" role="group" aria-label={t('Workouts')} data-testid="workouts-desk-views">
      {options.map((option) => (
        <button
          key={option.key}
          type="button"
          className="g-chip g-chip-sm"
          aria-pressed={view === option.key}
          data-active={view === option.key ? 'true' : undefined}
          data-testid={`workouts-desk-view-${option.key}`}
          onClick={() => onView(option.key)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/**
 * "אימונים" on the computer (2026-11-23 redesign): the month is the page, each day holding its workouts by
 * name, and beside it the chosen day and its week. The phone keeps the pinned month over the scrolling days.
 */
export function WorkoutsDesk({
  weeks, monthWeeks, month, selected, todayKey, view, eventsByDay, onView, onSelectDay, onStep, onOpenPlan, onOpenRun, onOpenAway,
}: Props) {
  const weekStart = weekStartKey(selected);
  const week = weeks.find((item) => item.weekStart === weekStart) ?? null;
  const day = week?.days.find((item) => item.dayKey === selected) ?? null;
  const shown = view === 'week' ? (week ? [week] : []) : monthWeeks;
  const label = view === 'week' ? t('Week of {range}', { range: formatWeekRange(weekStart) }) : getMonthLabel(dayKeyToDate(`${month}-01`));
  const rings = week ? buildWeekRings(week) : null;
  const away = awayEventsOn(eventsByDay[selected]);
  const { planned, extra } = day ? splitDayEntries(day) : { planned: [], extra: [] };
  const open = (entry: WeekEntry) => (entry.actual ? onOpenRun(entry) : onOpenPlan(entry));

  return (
    <div className="g-wd" data-testid="workouts-desk">
      <div className="g-wd-main">
        <MonthCalendar
          rich
          weeks={shown}
          monthKey={`${month}-01`}
          selectedDate={selected}
          eventsByDay={eventsByDay}
          onSelectDay={onSelectDay}
          head={(
            <div className="g-wd-head">
              <div className="flex min-w-0 items-center gap-2">
                <button type="button" className="g-icon-btn" onClick={() => onStep(-1)} aria-label={t(view === 'week' ? 'Previous week' : 'Previous month')} data-testid="workouts-desk-prev">
                  <ChevronLeft aria-hidden="true" className="h-4 w-4 rtl:rotate-180" />
                </button>
                <PeriodBar mode="month" label={label} selectedDate={selected} todayKey={todayKey} onPick={onSelectDay} />
                <button type="button" className="g-icon-btn" onClick={() => onStep(1)} aria-label={t(view === 'week' ? 'Next week' : 'Next month')} data-testid="workouts-desk-next">
                  <ChevronLeft aria-hidden="true" className="h-4 w-4 ltr:rotate-180" />
                </button>
              </div>
              <DeskViewChips view={view} onView={onView} />
            </div>
          )}
        />
      </div>

      <aside className="g-wd-side">
        <GlassCard className="flex min-w-0 flex-col gap-2" data-testid="workouts-desk-day">
          <h2 className="g-ag-head">
            <span>{formatDayHeading(selected)}</span>
            {selected === todayKey ? <span className="g-wcard-tag">{t('Today')}</span> : null}
            {dayAwaitsRun(day) ? <span className="g-wcard-tag" data-testid="agenda-planned-tag">{t('Planned')}</span> : null}
          </h2>
          {away.map((event) => <AwayDayRow key={event.eventId} event={event} onOpen={onOpenAway} />)}
          {!day ? <p className="g-ag-free">{t('Loading…')}</p> : null}
          {day && day.entries.length === 0 && day.movedOut.length === 0 && away.length === 0 ? <p className="g-ag-free">{t('Rest')}</p> : null}
          {planned.map((entry) => <AgendaEntry key={entry.id} entry={entry} onOpen={open} />)}
          {extra.map((entry) => <AgendaEntry key={entry.id} entry={entry} onOpen={(item) => onOpenRun(item)} />)}
          {(day?.movedOut ?? []).map((entry) => <MovedTrace key={`${entry.id}-moved`} entry={entry} onOpen={open} />)}
        </GlassCard>

        <GlassCard className="flex min-w-0 flex-col gap-1" data-testid="workouts-desk-week">
          <h2 className="g-ag-head">{t('Week of {range}', { range: formatWeekRange(weekStart) })}</h2>
          <dl className="g-wd-sum">
            <div><dt>{t('Planned')}</dt><dd><bdi dir="ltr" className="g-num">{rings ? kmText(rings.plannedKm) : '—'}</bdi> {t('km')}</dd></div>
            <div><dt>{t('Done')}</dt><dd><bdi dir="ltr" className="g-num">{rings ? kmText(rings.doneKm) : '—'}</bdi> {t('km')}</dd></div>
            <div><dt>{t('Workouts')}</dt><dd>{rings ? t('{done} of {total}', { done: rings.doneSessions, total: rings.sessions }) : '—'}</dd></div>
          </dl>
        </GlassCard>
      </aside>
    </div>
  );
}
