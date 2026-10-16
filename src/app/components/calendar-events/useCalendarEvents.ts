import { useCallback, useEffect, useRef, useState } from 'react';
import { listAthleteCalendarEvents, listCoachCalendarEvents } from '../../api/range-events';
import type { CalendarEvent } from '../../api/range-events-contracts';

// Loads the calendar events of a date window. Events are a quiet extra: when the request fails the
// calendar still works, so a failure leaves the list empty instead of raising an error banner.

type Source =
  | { role: 'coach'; clubId: string; athleteId?: string }
  | { role: 'athlete' };

export function useCalendarEvents(source: Source | null, from: string, to: string) {
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [reloadKey, setReloadKey] = useState(0);
  const requestRef = useRef(0);
  const clubId = source?.role === 'coach' ? source.clubId : '';
  const athleteId = source?.role === 'coach' ? source.athleteId ?? '' : '';
  const role = source?.role ?? '';

  useEffect(() => {
    if (!source || !from || !to) {
      setEvents([]);
      return;
    }
    const request = ++requestRef.current;
    const load = source.role === 'coach'
      ? listCoachCalendarEvents(clubId, { from, to, athleteId: athleteId || undefined })
      : listAthleteCalendarEvents({ from, to });
    load
      .then((items) => {
        if (request === requestRef.current) setEvents(items);
      })
      .catch(() => {
        if (request === requestRef.current) setEvents([]);
      });
    // The source is described by role, clubId and athleteId.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role, clubId, athleteId, from, to, reloadKey]);

  const reload = useCallback(() => setReloadKey((value) => value + 1), []);

  /** Applies a saved event locally (add or replace) so the chip shows before the reload lands. */
  const applySaved = useCallback((saved: CalendarEvent) => {
    setEvents((current) => [...current.filter((item) => item.eventId !== saved.eventId), saved]);
    setReloadKey((value) => value + 1);
  }, []);

  const applyDeleted = useCallback((eventId: string) => {
    setEvents((current) => current.filter((item) => item.eventId !== eventId));
    setReloadKey((value) => value + 1);
  }, []);

  return { events, reload, applySaved, applyDeleted };
}
