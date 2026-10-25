import { useEffect, useRef, useState } from 'react';
import { Flag, Plus } from 'lucide-react';
import { t } from '../../i18n/i18n.ts';
import { GlassCard } from '../glass';
import { formatAppDate } from '../../utils/formatters';
import type { Athlete, AthleteGroup } from '../../api/planning-contracts';
import type { CalendarEvent } from '../../api/range-events-contracts';
import { CalendarEventChip } from './CalendarEventChip';
import { CalendarEventDialog } from './CalendarEventDialog';
import { describeNextRace, describeRaceDetails, nextRace, upcomingEvents } from './calendar-events';

// The coach's view of one athlete's calendar: the next race with its countdown, the coming races, notes and
// unavailable spans, and a way to add or edit them. `events` come from the screen so its header can show
// the same "next race" line.

type AthleteEventsCardProps = {
  athlete: Athlete;
  groups: ReadonlyArray<AthleteGroup>;
  events: ReadonlyArray<CalendarEvent>;
  today: string;
  onSaved: (event: CalendarEvent) => void;
  onDeleted: (eventId: string) => void;
  /** Opens the soonest race the athlete suggested, once (the inbox's "race to approve"). */
  openPendingRace?: boolean;
  /** Called after that race is confirmed, so the screen can return to where the coach came from. */
  onPendingRaceConfirmed?: () => void;
};

export function AthleteEventsCard({ athlete, groups, events, today, onSaved, onDeleted, openPendingRace, onPendingRaceConfirmed }: AthleteEventsCardProps) {
  const [dialog, setDialog] = useState<{ event: CalendarEvent | null; pending?: boolean } | null>(null);
  const openedPending = useRef(false);
  const pendingRace = openPendingRace
    ? [...events]
      .filter((event) => event.type === 'race' && event.status === 'suggested' && event.date >= today)
      .sort((a, b) => a.date.localeCompare(b.date))[0] ?? null
    : null;

  useEffect(() => {
    if (!pendingRace || openedPending.current) return;
    openedPending.current = true;
    setDialog({ event: pendingRace, pending: true });
  }, [pendingRace]);
  const next = nextRace(events, today);
  const upcoming = upcomingEvents(events, today, 8);
  const athleteGroups = groups.filter((group) => group.memberAthleteIds.includes(athlete.athleteId));

  return (
    <GlassCard padding="md" className="flex min-w-0 flex-col gap-3" data-testid="athlete-events-card">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <h2 className="g-label m-0">{t('Races and calendar')}</h2>
        <button type="button" className="g-btn g-btn-sm" onClick={() => setDialog({ event: null })}>
          <Plus aria-hidden="true" />
          {t('Add event')}
        </button>
      </div>

      {next ? (
        <div className="flex min-w-0 items-center gap-3 rounded-g-md border border-partial/40 bg-partial/10 px-3 py-2.5" data-testid="next-race">
          <Flag className="h-5 w-5 shrink-0 text-partial" aria-hidden="true" />
          <div className="flex min-w-0 flex-col">
            <span className="break-words text-sm font-semibold text-g-text">{describeNextRace(next)}</span>
            <span className="g-small g-muted break-words">
              {[formatAppDate(next.event.date), describeRaceDetails(next.event)].filter(Boolean).join(' · ')}
            </span>
          </div>
        </div>
      ) : (
        <p className="g-small g-muted m-0">{t('No race on the calendar yet.')}</p>
      )}

      {upcoming.length > 0 ? (
        <ul className="m-0 flex min-w-0 list-none flex-col gap-1.5 p-0">
          {upcoming.map((event) => (
            <li key={event.eventId} className="flex min-w-0 items-center gap-2">
              <span className="g-small g-num w-20 shrink-0 text-g-sub">{formatAppDate(event.date)}</span>
              <CalendarEventChip event={event} today={today} onClick={(clicked) => setDialog({ event: clicked })} />
            </li>
          ))}
        </ul>
      ) : null}

      <CalendarEventDialog
        open={dialog !== null}
        onOpenChange={(open) => { if (!open) setDialog(null); }}
        mode="coach"
        event={dialog?.event ?? null}
        initialDate={today}
        initialAthleteId={athlete.athleteId}
        athletes={[athlete]}
        groups={athleteGroups}
        onSaved={(saved) => {
          onSaved(saved);
          if (dialog?.pending && saved.status === 'confirmed') onPendingRaceConfirmed?.();
        }}
        onDeleted={onDeleted}
      />
    </GlassCard>
  );
}
