import type { ReactNode } from 'react';
import type { AssignedWorkout } from '../../api/planning-contracts';
import { getLocale, t } from '../../i18n/i18n.ts';
import type { AthleteWeek, WeekDay, WeekEntry } from '../../utils/athleteWeek.ts';
import { formatDuration, formatPaceText } from '../../utils/formatters';
import { EMPTY_METRIC } from '../../utils/formatters';
import { cn } from '../ui/utils';
import { kmText } from './calendar-week-model.ts';
import { getEntryTitle } from './TrainingCalendarCell';
import { buildWeekRings, getNodeKind, ringFraction, splitDayEntries, type NodeKind } from './workouts-screen-model.ts';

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

/** One line of facts: what was run, else what is planned ("~" marks an estimate). */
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

/** Three soft rings: planned km, planned workouts and key workouts. Unplanned km is shown apart, never in a ring. */
export function WeekRings({ week }: { week: AthleteWeek }) {
  const rings = buildWeekRings(week);
  if (rings.sessions === 0) {
    return (
      <p className="g-ring-foot m-0" data-testid="week-rings-empty">
        {t('Nothing planned yet')}
        {rings.unplannedKm > 0 ? <span>· {t('+{km} km unplanned', { km: kmText(rings.unplannedKm) })}</span> : null}
      </p>
    );
  }
  const foot: string[] = [];
  if (rings.firstWorkoutToday) foot.push(t('Your first workout is today'));
  if (rings.unplannedKm > 0) foot.push(t('+{km} km unplanned', { km: kmText(rings.unplannedKm) }));
  if (!rings.firstWorkoutToday && rings.remainingKm > 0) foot.push(t('{km} km to go', { km: kmText(rings.remainingKm) }));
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
          <small>{t('Workouts')}</small>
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

function cleanNote(value: string | null | undefined) {
  const text = (value || '').replace(/\s+/g, ' ').trim();
  return text.toLowerCase() === 'empty' ? '' : text;
}

type WeekTimelineProps = {
  week: AthleteWeek;
  details: Record<string, AssignedWorkout>;
  onOpenPlan: (entry: WeekEntry) => void;
  onOpenRun: (entry: WeekEntry, activityId?: string) => void;
};

/**
 * The week as a journal on a time axis: a date column, an empty status circle on the axis, and the
 * workout. The line is solid up to today and dashed after it. Only today is a card (date + workout);
 * the other days are plain rows. No tags: the type is in the name and the state is in the circle.
 */
export function WeekTimeline({ week, details, onOpenPlan, onOpenRun }: WeekTimelineProps) {
  const open = (entry: WeekEntry) => (entry.actual ? onOpenRun(entry) : onOpenPlan(entry));
  return (
    <ol className="g-tl" aria-label={t('Day by day')} data-testid="week-timeline">
      {week.days.map((day) => (
        <TimelineDay key={day.dayKey} day={day} details={details} onOpen={open} onOpenRun={onOpenRun} />
      ))}
    </ol>
  );
}

function TimelineDay({ day, details, onOpen, onOpenRun }: {
  day: WeekDay;
  details: Record<string, AssignedWorkout>;
  onOpen: (entry: WeekEntry) => void;
  onOpenRun: (entry: WeekEntry, activityId?: string) => void;
}) {
  const { planned, extra } = splitDayEntries(day);
  const [main, ...restPlanned] = planned.length > 0 ? planned : extra;
  const subs = planned.length > 0 ? [...restPlanned, ...extra] : extra.slice(1);
  const future = !day.isPast && !day.isToday;
  const today = day.isToday;
  const kind = main ? getNodeKind(main) : null;
  const detail = main?.assignedWorkoutId ? details[main.assignedWorkoutId] : undefined;
  const note = today ? cleanNote(detail?.description) || cleanNote(detail?.notes) : '';
  const date = parseKey(day.dayKey);
  const mainTitle = main ? getEntryTitle(main) : '';
  return (
    <li
      id={`week-day-${day.dayKey}`}
      className={cn('g-tli', today && 'g-today-card')}
      data-future={future || today ? 'true' : undefined}
      data-testid="week-day"
      data-day={day.dayKey}
      aria-current={today ? 'date' : undefined}
    >
      <div className="g-tl-date">
        <b>{date.getDate()}</b>
        <span>{today ? t('Today') : formatWeekdayShort(day.dayKey)}</span>
      </div>
      <div className="g-tl-axis">
        {kind ? <StatusNode kind={kind} label={nodeLabel(kind)} /> : <span className="g-tl-moon" aria-hidden="true">☾</span>}
      </div>
      {main ? (
        <div className="g-tl-body">
          <div className="g-tl-head">
            <button type="button" className="g-tl-row" onClick={() => onOpen(main)} data-testid="week-entry-row" data-state={main.state}>
              <span className="g-tl-name">{mainTitle}</span>
              {!today ? <EntryFacts entry={main} /> : null}
            </button>
            {today ? (
              <button type="button" className="g-tl-link" onClick={() => onOpen(main)} aria-label={`${t('Workout details')}: ${mainTitle}`}>
                {t('Workout details')} ›
              </button>
            ) : null}
          </div>
          {today ? <EntryFacts entry={main} /> : null}
          {note ? <p className="g-tl-why line-clamp-2" data-testid="week-coach-note">{note}</p> : null}
          {subs.map((entry) => (
            <button
              key={entry.id}
              type="button"
              className="g-tl-sub"
              onClick={() => (entry.state === 'extra' ? onOpenRun(entry) : onOpen(entry))}
              data-testid="week-sub-row"
            >
              <StatusNode kind={getNodeKind(entry)} size="sm" label={nodeLabel(getNodeKind(entry))} />
              <span className="g-tl-sub-name">{getEntryTitle(entry)}</span>
              {entry.actual && entry.actual.km > 0 ? <span className="g-tl-sub-km"><Num>{kmText(entry.actual.km)}</Num> {t('km')}</span> : null}
            </button>
          ))}
        </div>
      ) : (
        <div className="g-tl-body g-tl-rest" data-testid="week-rest-day">{t('Rest')}</div>
      )}
    </li>
  );
}
