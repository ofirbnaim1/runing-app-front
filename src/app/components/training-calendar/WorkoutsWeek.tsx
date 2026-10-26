import { Heart } from 'lucide-react';
import type { ReactNode } from 'react';
import type { AssignedWorkout } from '../../api/planning-contracts';
import type { CalendarEvent } from '../../api/range-events-contracts';
import { getLocale, t } from '../../i18n/i18n.ts';
import type { AthleteWeek, WeekDay, WeekEntry } from '../../utils/athleteWeek.ts';
import { formatDuration, formatPaceText } from '../../utils/formatters';
import { EMPTY_METRIC } from '../../utils/formatters';
import { kmText } from './calendar-week-model.ts';
import { getEntryTitle } from './TrainingCalendarCell';
import { AwayDayRow } from './AwayDayRow';
import { buildWeekRings, foldAwayDays, getNodeKind, groupWeekDays, ringFraction, splitDayEntries, type NodeKind, type WeekDayGroup } from './workouts-screen-model.ts';

function parseKey(dayKey: string) {
  const [year, month, day] = dayKey.split('-').map(Number);
  return new Date(year, month - 1, day);
}

/** "א׳" for the date column; "Today" for today. */
export function formatWeekdayShort(dayKey: string): string {
  return new Intl.DateTimeFormat(getLocale(), { weekday: 'narrow' }).format(parseKey(dayKey));
}

/** An empty, neutral status circle: the state is its outline and a small glyph, never a colour. */
export function StatusNode({ kind, size = 'md', label }: { kind: NodeKind; size?: 'md' | 'sm'; label?: string }) {
  return (
    <i
      className="g-node"
      data-kind={kind}
      data-size={size === 'sm' ? 'sm' : undefined}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      data-testid="status-node"
    />
  );
}

const NODE_LABEL: Record<NodeKind, string> = {
  done: 'Done',
  partial: 'Partial',
  missed: 'Missed',
  planned: 'Planned',
  today: 'Planned',
  unplanned: 'Unplanned',
  cancelled: 'Cancelled',
};

export function nodeLabel(kind: NodeKind): string {
  return t(NODE_LABEL[kind]);
}

/** Numbers stay left-to-right inside the Hebrew line. */
function Num({ children }: { children: ReactNode }) {
  return <bdi dir="ltr" className="g-num">{children}</bdi>;
}

/** One line of facts: the whole run (km · pace · heart rate), else what is planned ("~" marks an estimate). */
export function EntryFacts({ entry }: { entry: WeekEntry }) {
  const run = entry.actual;
  const parts: ReactNode[] = [];
  if (run && run.km > 0) {
    const km = kmText(run.km + entry.moreRuns.reduce((sum, more) => sum + more.km, 0));
    parts.push(entry.state === 'partial' && entry.plannedKm
      ? <span key="km">{t('{done} of {planned} km', { done: km, planned: kmText(entry.plannedKm) })}</span>
      : <span key="km"><Num>{km}</Num> {t('km')}</span>);
    const pace = run.pace ? formatPaceText(run.pace) : '';
    if (pace && pace !== EMPTY_METRIC) parts.push(<Num key="pace">{pace}</Num>);
    if (run.avgHr) {
      parts.push(
        <span key="hr" className="g-tl-hr" data-entry-hr>
          <Heart aria-hidden="true" className="h-3.5 w-3.5" /><Num>{String(run.avgHr)}</Num><span className="sr-only">{t('bpm')}</span>
        </span>,
      );
    }
  } else {
    if (entry.plannedKm && entry.plannedKm > 0) parts.push(<span key="km"><Num>{`~${kmText(entry.plannedKm)}`}</Num> {t('km')}</span>);
    if (entry.plannedSeconds && entry.plannedSeconds > 0) parts.push(<Num key="time">{`~${formatDuration(entry.plannedSeconds)}`}</Num>);
  }
  if (parts.length === 0) return null;
  return (
    <span className="g-tl-facts" data-entry-facts>
      {parts.map((part, index) => (index === 0 ? part : [' · ', part]))}
    </span>
  );
}

const RING_COLORS = ['#9fe6c4', '#b4bfff', '#f0cfff'];
const RING_LENGTH = 2 * Math.PI * 26;

function Ring({ fraction, color }: { fraction: number; color: string }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true">
      <circle cx="32" cy="32" r="26" fill="none" stroke="rgba(255,255,255,.09)" strokeWidth="7" />
      {fraction > 0 ? (
        <circle
          cx="32" cy="32" r="26" fill="none" stroke={color} strokeOpacity=".9" strokeWidth="7" strokeLinecap="round"
          strokeDasharray={`${(fraction * RING_LENGTH).toFixed(1)} ${RING_LENGTH.toFixed(1)}`}
          transform="rotate(-90 32 32)"
        />
      ) : null}
    </svg>
  );
}

/** Three soft rings: all km of the week, all runs (planned and unplanned) and key workouts. */
export function WeekRings({ week }: { week: AthleteWeek }) {
  const rings = buildWeekRings(week);
  if (rings.plannedSessions === 0) {
    return (
      <p className="g-ring-foot m-0" data-testid="week-rings-empty">
        {t('No workouts set for this week yet. When your coach sends them, they show up here.')}
        {rings.unplannedKm > 0 ? <span>· {t('+{km} km unplanned', { km: kmText(rings.unplannedKm) })}</span> : null}
      </p>
    );
  }
  const foot: string[] = [];
  if (rings.firstWorkoutToday) foot.push(t('Your first workout is today'));
  return (
    <div data-testid="week-rings">
      <div className="g-rings" role="list" aria-label={t('Week progress')}>
        <div role="listitem">
          <Ring fraction={ringFraction(rings.doneKm, rings.plannedKm)} color={RING_COLORS[0]} />
          <b><Num>{kmText(rings.doneKm)}</Num></b>
          <small>{t('of {planned} km', { planned: kmText(rings.plannedKm) })}</small>
        </div>
        <div role="listitem">
          <Ring fraction={ringFraction(rings.doneSessions, rings.sessions)} color={RING_COLORS[1]} />
          <b><Num>{`${rings.doneSessions} / ${rings.sessions}`}</Num></b>
          <small>{t('Runs')}</small>
        </div>
        <div role="listitem">
          <Ring fraction={ringFraction(rings.doneKey, rings.keySessions)} color={RING_COLORS[2]} />
          <b><Num>{rings.keySessions > 0 ? `${rings.doneKey} / ${rings.keySessions}` : EMPTY_METRIC}</Num></b>
          <small>{t('Key workouts')}</small>
        </div>
      </div>
      {foot.length > 0 ? (
        <p className="g-ring-foot" data-testid="week-rings-foot">
          {foot.map((part, index) => (
            <span key={part}>{index > 0 ? '· ' : ''}{part}</span>
          ))}
        </p>
      ) : null}
    </div>
  );
}

type WeekTimelineProps = {
  week: AthleteWeek;
  details: Record<string, AssignedWorkout>;
  onOpenPlan: (entry: WeekEntry) => void;
  onOpenRun: (entry: WeekEntry, activityId?: string) => void;
  /** Unavailable spans that touch the week. */
  away?: readonly CalendarEvent[];
  onOpenAway?: (event: CalendarEvent) => void;
};

/** "Today · Tue 20 Oct" for the today divider. */
function formatTodayHeading(dayKey: string): string {
  const label = new Intl.DateTimeFormat(getLocale(), { weekday: 'short', day: 'numeric', month: 'numeric' }).format(parseKey(dayKey));
  return `${t('Today')} · ${label}`;
}

function groupHeading(group: WeekDayGroup, hasToday: boolean): ReactNode {
  if (group.key === 'today') return formatTodayHeading(group.days[0].dayKey);
  if (group.key === 'past') return group.km > 0 ? t('Ran {km} km so far', { km: kmText(group.km) }) : t('So far');
  const label = hasToday ? t('Coming up this week') : t('Coming up');
  return group.km > 0 ? <>{label} · <Num>{`~${kmText(group.km)}`}</Num> {t('km')}</> : label;
}

/**
 * The week in three parts with quiet dividers, like the weeks of the list view: what was run so far,
 * today (the divider in the accent colour) and what is still planned. Every day is one row of the same
 * height: the date, the workout and its facts, the empty status circle at the end. Rest days are folded
 * into one line under their part. No tags: the type is in the name and the state is in the circle.
 * Unavailable days fold the same way: one row per span, first in the part it starts in.
 */
export function WeekTimeline({ week, details, onOpenPlan, onOpenRun, away = [], onOpenAway }: WeekTimelineProps) {
  const open = (entry: WeekEntry) => (entry.actual ? onOpenRun(entry) : onOpenPlan(entry));
  // Nothing planned: no rest marks for days nobody planned, only the runs and away days that exist.
  const groups = foldAwayDays(groupWeekDays(week), away)
    .map((group) => (week.hasPlan ? group : { ...group, restDays: [], days: group.days.filter((day) => day.entries.length > 0) }))
    .filter((group) => week.hasPlan || group.days.length > 0 || group.away.length > 0);
  if (groups.length === 0) return null;
  const firstDay = week.days[0]?.dayKey ?? '';
  const lastDay = week.days[week.days.length - 1]?.dayKey ?? '';
  const hasToday = groups.some((group) => group.key === 'today');
  return (
    <div className="g-wg" aria-label={t('Day by day')} data-testid="week-timeline">
      {groups.map((group) => (
        <section key={group.key} className="g-wg-part" data-part={group.key} aria-label={group.key === 'today' ? t('Today') : undefined}>
          <h3 className="g-lr-week g-wg-head" data-part={group.key}><span>{groupHeading(group, hasToday)}</span></h3>
          {group.away.map((event) => (
            <AwayDayRow
              key={event.eventId}
              event={event}
              weekdays={event.date >= firstDay && (event.endDate || event.date) <= lastDay}
              onOpen={onOpenAway}
            />
          ))}
          <ol className="g-wg-rows">
            {group.days.map((day) => (
              <WeekDayRow key={day.dayKey} day={day} onOpen={open} onOpenRun={onOpenRun} />
            ))}
          </ol>
          {group.restDays.length > 0 ? (
            <p className="g-wg-rest" data-testid="week-rest-day">
              ☾ {t('Rest')}: {group.restDays.map((day) => formatWeekdayShort(day.dayKey)).join(', ')}
            </p>
          ) : null}
        </section>
      ))}
    </div>
  );
}

function WeekDayRow({ day, onOpen, onOpenRun }: {
  day: WeekDay;
  onOpen: (entry: WeekEntry) => void;
  onOpenRun: (entry: WeekEntry, activityId?: string) => void;
}) {
  const { planned, extra } = splitDayEntries(day);
  const [main, ...restPlanned] = planned.length > 0 ? planned : extra;
  const subs = planned.length > 0 ? [...restPlanned, ...extra] : extra.slice(1);
  const today = day.isToday;
  const kind = main ? getNodeKind(main) : null;
  const date = parseKey(day.dayKey);
  const mainTitle = main ? getEntryTitle(main) : '';
  return (
    <li
      id={`week-day-${day.dayKey}`}
      className="g-wr"
      data-future={!day.isPast && !today ? 'true' : undefined}
      data-today={today ? 'true' : undefined}
      data-testid="week-day"
      data-day={day.dayKey}
      aria-current={today ? 'date' : undefined}
    >
      <div className="g-wr-date" aria-hidden={today ? true : undefined}>
        <b>{date.getDate()}</b>
        <span>{formatWeekdayShort(day.dayKey)}</span>
      </div>
      {main ? (
        <div className="g-wr-body">
          <button
            type="button"
            className="g-wr-main"
            onClick={() => onOpen(main)}
            aria-label={`${t('Workout details')}: ${mainTitle}`}
            data-testid="week-entry-row"
            data-state={main.state}
          >
            <span className="g-wr-text">
              <span className="g-wr-name">{mainTitle}</span>
              <EntryFacts entry={main} />
            </span>
            {kind ? <StatusNode kind={kind} label={nodeLabel(kind)} /> : null}
          </button>
          {subs.map((entry) => (
            <button
              key={entry.id}
              type="button"
              className="g-tl-sub"
              onClick={() => (entry.state === 'extra' ? onOpenRun(entry) : onOpen(entry))}
              data-testid="week-sub-row"
            >
              <span className="g-tl-sub-name">{getEntryTitle(entry)}</span>
              {entry.actual && entry.actual.km > 0 ? <span className="g-tl-sub-km"><Num>{kmText(entry.actual.km)}</Num> {t('km')}</span> : null}
              <StatusNode kind={getNodeKind(entry)} size="sm" label={nodeLabel(getNodeKind(entry))} />
            </button>
          ))}
        </div>
      ) : (
        <div className="g-wr-body g-tl-rest" data-testid="week-rest-day">☾ {t('Rest')}</div>
      )}
    </li>
  );
}
