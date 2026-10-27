import { useRef, type CSSProperties, type ReactNode } from 'react';
import { ChevronLeft } from 'lucide-react';
import type { CalendarEvent } from '../../api/range-events-contracts';
import { t } from '../../i18n/i18n.ts';
import { formatWeekRange, type AthleteWeek, type WeekDay, type WeekEntry } from '../../utils/athleteWeek.ts';
import { awayEventsOn } from '../calendar-events/calendar-events';
import { AwayDayRow } from './AwayDayRow';
import { getWeekdayLabels } from './calendar-utils';
import { formatDayCount, kmText } from './calendar-week-model.ts';
import { formatDayHeading } from './CalendarDayPanel';
import { getEntryTitle } from './TrainingCalendarCell';
import { EntryFacts, StatusNode, nodeLabel } from './WorkoutsWeek';
import {
  getDayKind,
  getMonthDayCell,
  getMonthDayDots,
  getNodeKind,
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

/** The full type name, in the month legend and a cell's accessible label. */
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

type MonthHeadProps = {
  weeks: readonly AthleteWeek[];
  monthKey: string;
  todayKey: string;
  /** "אוקטובר 2026". */
  label: string;
  onPrev: () => void;
  onNext: () => void;
  onToday: () => void;
  /** Today is selected: the "Today" chip keeps its slot but hides, so the arrows never jump. */
  isCurrent: boolean;
};

/**
 * The calendar card's head: previous / month / next and "Today" in one row, then one summary line
 * ("126.3 מתוך 173.5 ק"מ · 11/12 אימונים עד היום") over a thin bar of the km by workout type.
 */
export function MonthHead({ weeks, monthKey, todayKey, label, onPrev, onNext, onToday, isCurrent }: MonthHeadProps) {
  const overview = summarizeMonthPlan(weeks, monthKey, todayKey);
  const totalKm = overview.byKind.reduce((sum, item) => sum + item.km, 0);
  const hasSessions = monthKey.slice(0, 7) <= todayKey.slice(0, 7) && overview.sessions > 0;
  const barLabel = [
    t('Distance by workout type'),
    ...overview.byKind.map((item) => `${t(KIND_NAME[item.kind])} ${kmText(item.km)}`),
  ].join(', ');
  return (
    <div className="g-mhead" data-testid="month-summary">
      <div className="g-mhead-nav">
        <div className="g-mhead-month" role="group" aria-label={label}>
          <button type="button" className="g-icon-btn" onClick={onPrev} aria-label={t('Previous month')}>
            <ChevronLeft aria-hidden="true" className="rtl:rotate-180" />
          </button>
          <b aria-live="polite">{label}</b>
          <button type="button" className="g-icon-btn" onClick={onNext} aria-label={t('Next month')}>
            <ChevronLeft aria-hidden="true" className="ltr:rotate-180" />
          </button>
        </div>
        <button
          type="button"
          className="g-btn g-btn-sm"
          onClick={onToday}
          aria-label={t('Back to today')}
          data-hidden={isCurrent ? 'true' : undefined}
          tabIndex={isCurrent ? -1 : undefined}
          aria-hidden={isCurrent ? true : undefined}
        >
          {t('Today')}
        </button>
      </div>
      {overview.plannedKm > 0 || totalKm > 0 ? (
        <p className="g-mhead-sum">
          <b className="g-num">{kmText(overview.doneKm || totalKm)}</b>
          <span>{overview.plannedKm > 0 ? t('of {planned} km', { planned: kmText(overview.plannedKm) }) : t('km')}</span>
          {hasSessions ? (
            <>
              <span aria-hidden="true">·</span>
              <b className="g-num">{overview.doneSessions}/{overview.sessions}</b>
              <span>{t('workouts up to today')}</span>
            </>
          ) : null}
        </p>
      ) : null}
      {totalKm > 0 ? (
        <div className="g-mov-bar" role="img" aria-label={barLabel}>
          {overview.byKind.map((item) => (
            <i key={item.kind} style={{ ...kindStyle(item.kind), width: `${(item.km / totalKm) * 100}%` }} />
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** The calendar card's foot: what each colour is, with its km. Shown on the phone and the computer alike. */
export function MonthLegend({ weeks, monthKey, todayKey }: { weeks: readonly AthleteWeek[]; monthKey: string; todayKey: string }) {
  const { byKind } = summarizeMonthPlan(weeks, monthKey, todayKey);
  if (byKind.length === 0) return null;
  return (
    <ul className="g-mov-legend g-mcal-legend" aria-label={t('Distance by workout type')}>
      {byKind.map((item) => (
        <li key={item.kind} style={kindStyle(item.kind)}>
          {t(KIND_NAME[item.kind])} <b className="g-num">{kmText(item.km)}</b>
        </li>
      ))}
    </ul>
  );
}

type MonthCalendarProps = {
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
  /** Above the weekday letters: the month, "Today" and the summary. */
  head?: ReactNode;
  /** Under the last week: the colour legend. */
  foot?: ReactNode;
  /** A sideways swipe on the days: -1 = previous month, 1 = next month. */
  onSwipe?: (step: -1 | 1) => void;
};

/**
 * The month (W2): one milky calendar where a cell holds only the day number and a dot per workout
 * (solid = run, ring = planned, grey ring = missed), so nothing in a cell is ever cut at 100% zoom.
 * Under it (beside it on a computer) the selected day's workouts; today is selected by default.
 */
export function MonthCalendar({ weeks, monthKey, selectedDate, eventsByDay, loading, onSelectDay, onOpenPlan, onOpenRun, onOpenAway, head, foot, onSwipe }: MonthCalendarProps) {
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const month = monthKey.slice(0, 7);
  const letters = getWeekdayLabels();
  const selectedDay = weeks.flatMap((week) => week.days).find((day) => day.dayKey === selectedDate);
  return (
    <div className="g-mcal-wrap" data-testid="month-calendar">
      <div className="g-mcal">
        {head}
        <div
          role="grid"
          aria-label={t('Month')}
          className="g-mcal-grid"
          onTouchStart={(event) => { swipe.current = { x: event.touches[0].clientX, y: event.touches[0].clientY }; }}
          onTouchEnd={(event) => {
            const start = swipe.current;
            swipe.current = null;
            if (!start || !onSwipe) return;
            const dx = event.changedTouches[0].clientX - start.x;
            const dy = event.changedTouches[0].clientY - start.y;
            if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
            // Time runs right to left in Hebrew: pulling the days to the right brings the next month in from the left.
            const rtl = document.documentElement.dir === 'rtl';
            onSwipe((dx > 0) === rtl ? 1 : -1);
          }}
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
        {foot}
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

type MonthDayListProps = {
  dayKey: string;
  day: WeekDay | undefined;
  onOpenPlan: (entry: WeekEntry) => void;
  onOpenRun: (entry: WeekEntry, activityId?: string) => void;
  away?: readonly CalendarEvent[];
  onOpenAway?: (event: CalendarEvent) => void;
};

/**
 * The selected day under the month: "יום שני, 26 באוקטובר · 2 אימונים" on the right and the day's km on
 * the left, an unavailable span first, its workouts, then "באותו יום רצת" with the runs of the same day.
 */
export function MonthDayList({ dayKey, day, onOpenPlan, onOpenRun, away = [], onOpenAway }: MonthDayListProps) {
  const { planned, extra } = day ? splitDayEntries(day) : { planned: [], extra: [] };
  const isToday = Boolean(day?.isToday);
  const cell = day ? getMonthDayCell(day) : null;
  const count = formatDayCount(day?.entries.length ?? 0);
  const open = (entry: WeekEntry) => (entry.actual ? onOpenRun(entry) : onOpenPlan(entry));
  return (
    <section className="g-mday" aria-labelledby={`month-day-${dayKey}`} data-testid="month-day">
      <div className="g-mday-top">
        <h3 className="g-mday-head" id={`month-day-${dayKey}`}>
          <span>{formatDayHeading(dayKey)}{count ? <span className="g-mday-count"> · {count}</span> : null}</span>
          {isToday ? <span className="g-wcard-tag">{t('Today')}</span> : null}
        </h3>
        {cell && cell.km > 0 ? (
          <span className="g-mday-km" data-planned={cell.plannedOnly ? 'true' : undefined}>
            <bdi dir="ltr" className="g-num">{cell.plannedOnly ? `~${kmText(cell.km)}` : kmText(cell.km)}</bdi> {t('km')}
          </span>
        ) : null}
      </div>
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
