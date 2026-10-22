import { CalendarOff } from 'lucide-react';
import type { CalendarEvent } from '../../api/range-events-contracts';
import { getLocale, t, tn } from '../../i18n/i18n.ts';
import { awayDayCount } from '../calendar-events/calendar-events';

function parseKey(dayKey: string) {
  const [year, month, day] = dayKey.split('-').map(Number);
  return new Date(year, month - 1, day);
}

const dayMonth = (dayKey: string) => { const date = parseKey(dayKey); return `${date.getDate()}.${date.getMonth() + 1}`; };
const weekday = (dayKey: string) => new Intl.DateTimeFormat(getLocale(), { weekday: 'narrow' }).format(parseKey(dayKey));

/** "22.10–25.10 · 4 ימים", or "ד׳–ש׳ · 4 ימים" when the span sits inside the shown week. */
export function describeAwaySpan(event: Pick<CalendarEvent, 'date' | 'endDate'>, weekdays = false): string {
  const last = event.endDate && event.endDate > event.date ? event.endDate : event.date;
  const format = weekdays ? weekday : dayMonth;
  const range = last === event.date ? format(event.date) : `${format(event.date)}–${format(last)}`;
  return `${range} · ${tn(awayDayCount(event.date, last), 'One day', '{count} days')}`;
}

/** One row for days the athlete is away, in the blue of the away days; the athlete's own span opens its sheet. */
export function AwayDayRow({ event, weekdays = false, onOpen }: {
  event: CalendarEvent;
  weekdays?: boolean;
  onOpen?: (event: CalendarEvent) => void;
}) {
  const name = [t('Unavailable'), event.title.trim()].filter(Boolean).join(' · ');
  const body = (
    <>
      <span className="g-dr-type" aria-hidden="true" />
      <CalendarOff aria-hidden="true" className="g-away-icon" />
      <span className="g-dr-name">
        <b>{name}</b>
        <span className="g-tl-facts">{describeAwaySpan(event, weekdays)}</span>
      </span>
      {onOpen && event.canEdit ? <span className="g-dr-open" aria-hidden="true">‹</span> : <span aria-hidden="true" />}
    </>
  );
  return onOpen && event.canEdit ? (
    <button type="button" className="g-dr" data-away="true" data-testid="away-day-row" onClick={() => onOpen(event)}>{body}</button>
  ) : (
    <div className="g-dr" data-away="true" data-testid="away-day-row">{body}</div>
  );
}
