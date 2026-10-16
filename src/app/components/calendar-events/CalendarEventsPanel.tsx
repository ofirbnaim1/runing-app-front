import { useState } from 'react';
import { Flag, Plus } from 'lucide-react';
import { t } from '../../i18n/i18n.ts';
import type { CalendarEvent } from '../../api/range-events-contracts';
import { CalendarEventChip } from './CalendarEventChip';
import { CalendarEventDialog } from './CalendarEventDialog';
import { describeNextRace, describeRaceDetails, eventsOnDate, nextRace } from './calendar-events';

// Athlete calendar: races, notes and days away. Shows the selected day's events, the next race with its
// countdown, and lets the athlete add their own (a race waits for the coach to confirm it). Events the
// coach added are shown but only the athlete's own can be edited.

type CalendarEventsPanelProps = {
  selectedDate: string;
  todayKey: string;
  /** Events of the visible range. */
  rangeEvents: ReadonlyArray<CalendarEvent>;
  /** Events of the next months, for the "next race" line. */
  upcomingEvents: ReadonlyArray<CalendarEvent>;
  onSaved: (event: CalendarEvent) => void;
  onDeleted: (eventId: string) => void;
};

export function CalendarEventsPanel({ selectedDate, todayKey, rangeEvents, upcomingEvents, onSaved, onDeleted }: CalendarEventsPanelProps) {
  const [dialog, setDialog] = useState<{ event: CalendarEvent | null } | null>(null);
  const dayEvents = eventsOnDate(rangeEvents, selectedDate);
  const next = nextRace(upcomingEvents, todayKey);

  return (
    <section className="g-glass g-card flex min-w-0 flex-col gap-3 p-[18px] lg:p-[22px]" aria-labelledby="calendar-events-heading" data-testid="calendar-events-panel">
      <div className="flex min-w-0 items-center justify-between gap-2">
        <h2 className="g-label m-0" id="calendar-events-heading">{t('Races and notes')}</h2>
        <button type="button" className="g-btn g-btn-sm" onClick={() => setDialog({ event: null })}>
          <Plus aria-hidden="true" />
          {t('Add')}
        </button>
      </div>

      {next ? (
        <div className="flex min-w-0 items-center gap-3 rounded-g-md border border-partial/40 bg-partial/10 px-3 py-2.5" data-testid="next-race">
          <Flag className="h-5 w-5 shrink-0 text-partial" aria-hidden="true" />
          <div className="flex min-w-0 flex-col">
            <span className="break-words text-sm font-semibold text-g-text">{describeNextRace(next)}</span>
            {describeRaceDetails(next.event) ? <span className="g-small g-muted break-words">{describeRaceDetails(next.event)}</span> : null}
          </div>
        </div>
      ) : null}

      {dayEvents.length > 0 ? (
        <ul className="m-0 flex min-w-0 list-none flex-col gap-1.5 p-0">
          {dayEvents.map((event) => (
            <li key={event.eventId} className="min-w-0">
              <CalendarEventChip event={event} today={todayKey} onClick={event.canEdit ? (clicked) => setDialog({ event: clicked }) : undefined} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="g-small g-muted m-0">{t('Nothing on this day. Add a race, a note, or days you are away.')}</p>
      )}

      <CalendarEventDialog
        open={dialog !== null}
        onOpenChange={(open) => { if (!open) setDialog(null); }}
        mode="athlete"
        event={dialog?.event ?? null}
        initialDate={selectedDate}
        onSaved={(saved) => onSaved(saved)}
        onDeleted={onDeleted}
      />
    </section>
  );
}
