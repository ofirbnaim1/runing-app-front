import { t, tn } from '../../i18n/i18n.ts';
import type {
  CalendarEvent,
  CalendarEventInput,
  CalendarEventType,
  RacePriority,
} from '../../api/range-events-contracts.ts';

// Races, notes and unavailable spans on the coach and athlete calendars. Pure helpers (no React):
// which events fall on a day, the race countdown, the "unavailable" warning for the schedule dialog,
// and the add/edit form. Dates are yyyy-MM-dd strings compared as text.

export const EVENT_TYPES: ReadonlyArray<CalendarEventType> = ['race', 'note', 'unavailable'];
export const RACE_PRIORITIES: ReadonlyArray<RacePriority> = ['A', 'B', 'C'];
export const MAX_EVENT_SPAN_DAYS = 90;
export const MAX_TITLE_LENGTH = 80;
export const MAX_NOTES_LENGTH = 500;

const DAY_MS = 86_400_000;

function utcDay(value: string): number {
  const time = Date.parse(`${(value || '').slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(time) ? Number.NaN : time;
}

/** Whole days from `from` to `to` (negative when `to` is earlier); NaN when unparseable. */
export function daysBetween(from: string, to: string): number {
  return Math.round((utcDay(to) - utcDay(from)) / DAY_MS);
}

function addDays(value: string, days: number): string {
  return new Date(utcDay(value) + days * DAY_MS).toISOString().slice(0, 10);
}

export function eventLastDay(event: Pick<CalendarEvent, 'date' | 'endDate'>): string {
  return event.endDate && event.endDate > event.date ? event.endDate : event.date;
}

export function eventCoversDate(event: Pick<CalendarEvent, 'date' | 'endDate'>, date: string): boolean {
  return date >= event.date && date <= eventLastDay(event);
}

/** Events that cover `date`, races first, then unavailable spans, then notes. */
export function eventsOnDate<T extends Pick<CalendarEvent, 'date' | 'endDate' | 'type' | 'title'>>(events: readonly T[], date: string): T[] {
  const order: Record<string, number> = { race: 0, unavailable: 1, note: 2 };
  return events
    .filter((event) => eventCoversDate(event, date))
    .sort((a, b) => (order[a.type] ?? 3) - (order[b.type] ?? 3) || a.title.localeCompare(b.title));
}

/** Events by day for days from..to; a span appears on each of its days (capped to the window). */
export function groupEventsByDay<T extends Pick<CalendarEvent, 'date' | 'endDate' | 'type' | 'title'>>(
  events: readonly T[],
  from: string,
  to: string,
): Record<string, T[]> {
  const result: Record<string, T[]> = {};
  const span = daysBetween(from, to);
  if (Number.isNaN(span) || span < 0) return result;
  for (let offset = 0; offset <= Math.min(span, 400); offset += 1) {
    const day = addDays(from, offset);
    const onDay = eventsOnDate(events, day);
    if (onDay.length > 0) result[day] = onDay;
  }
  return result;
}

type GroupLike = { groupId: string; memberAthleteIds?: readonly string[] };

/** Whether `event` is on `athleteId`'s calendar: their own, club-wide, or one of their groups. */
export function isEventForAthlete(event: Pick<CalendarEvent, 'athleteId' | 'groupId'>, athleteId: string, groups: readonly GroupLike[]): boolean {
  if (event.athleteId) return event.athleteId === athleteId;
  if (event.groupId) return groups.some((group) => group.groupId === event.groupId && (group.memberAthleteIds ?? []).includes(athleteId));
  return true;
}

/** The events on `athleteId`'s calendar: a group or club-wide race or note shows on every athlete it covers. */
export function eventsForAthlete<T extends Pick<CalendarEvent, 'athleteId' | 'groupId'>>(events: readonly T[], athleteId: string, groups: readonly GroupLike[]): T[] {
  return events.filter((event) => isEventForAthlete(event, athleteId, groups));
}

/** "in 12 days", "tomorrow", "today", "2 days ago". */
export function describeCountdown(days: number): string {
  if (!Number.isFinite(days)) return '';
  if (days === 0) return t('today');
  if (days === 1) return t('tomorrow');
  if (days === -1) return t('yesterday');
  if (days > 1) return tn(days, 'in {count} day', 'in {count} days');
  return tn(-days, '{count} day ago', '{count} days ago');
}

/** The nearest race on or after `today`. A race the athlete only suggested still counts. */
export function nextRace<T extends Pick<CalendarEvent, 'type' | 'date'>>(events: readonly T[], today: string): { event: T; days: number } | null {
  let best: { event: T; days: number } | null = null;
  for (const event of events) {
    if (event.type !== 'race') continue;
    const days = daysBetween(today, event.date);
    if (Number.isNaN(days) || days < 0) continue;
    if (!best || days < best.days) best = { event, days };
  }
  return best;
}

/** "Next race: Tel Aviv Marathon · in 12 days". */
export function describeNextRace(next: { event: Pick<CalendarEvent, 'title'>; days: number } | null): string {
  if (!next) return '';
  return t('Next race: {name} · {when}', { name: next.event.title, when: describeCountdown(next.days) });
}

/** Short label for the A/B/C priority. */
export function racePriorityLabel(priority: RacePriority | null | undefined): string {
  return priority ? t('{priority} race', { priority }) : t('Race');
}

export function eventTypeLabel(type: CalendarEventType): string {
  if (type === 'race') return t('Race');
  if (type === 'unavailable') return t('Unavailable');
  return t('Note');
}

/** Chip text: the title, or the type when there is none (an unavailable span often has no title). */
export function eventChipText(event: Pick<CalendarEvent, 'type' | 'title'>): string {
  return event.title.trim() || eventTypeLabel(event.type);
}

/** Spoken / title text of a chip: type, priority, title, dates and countdown. */
export function describeEvent(event: CalendarEvent, today: string): string {
  const parts: string[] = [event.type === 'race' ? racePriorityLabel(event.racePriority) : eventTypeLabel(event.type), event.title.trim()];
  if (event.endDate && event.endDate > event.date) parts.push(t('{from} to {to}', { from: event.date, to: event.endDate }));
  else parts.push(event.date);
  if (event.type === 'race') {
    const days = daysBetween(today, event.date);
    if (!Number.isNaN(days) && days >= 0) parts.push(describeCountdown(days));
    if (event.status === 'suggested') parts.push(t('waiting for the coach to confirm'));
  }
  return parts.filter(Boolean).join(', ');
}

/** "42.2 km · goal 3:15:00". */
export function describeRaceDetails(event: Pick<CalendarEvent, 'distanceKm' | 'goalTime'>): string {
  const parts: string[] = [];
  if (event.distanceKm) parts.push(t('{km} km', { km: String(Math.round(event.distanceKm * 10) / 10) }));
  if (event.goalTime) parts.push(t('goal {time}', { time: event.goalTime }));
  return parts.join(' · ');
}

// ---- The warning when scheduling on an unavailable day --------------------------------------------

type PersonLike = { athleteId: string; name: string };

/** Unavailable events that touch `date` for any of the athletes the workout goes to. */
export function findUnavailableConflicts(
  events: readonly CalendarEvent[],
  date: string,
  athletes: readonly PersonLike[],
  groups: readonly GroupLike[],
): Array<{ athleteName: string; event: CalendarEvent }> {
  const hits: Array<{ athleteName: string; event: CalendarEvent }> = [];
  for (const athlete of athletes) {
    for (const event of events) {
      if (event.type !== 'unavailable' || !eventCoversDate(event, date)) continue;
      if (!isEventForAthlete(event, athlete.athleteId, groups)) continue;
      hits.push({ athleteName: athlete.name, event });
    }
  }
  return hits;
}

/** "Dana is unavailable on this day (Trip to Eilat). You can still schedule it." '' when nobody is. */
export function describeUnavailableWarning(hits: ReadonlyArray<{ athleteName: string; event: Pick<CalendarEvent, 'title'> }>): string {
  if (hits.length === 0) return '';
  const names = [...new Set(hits.map((hit) => hit.athleteName))];
  const reasons = [...new Set(hits.map((hit) => hit.event.title.trim()).filter(Boolean))];
  const who = names.length === 1
    ? names[0]
    : names.length === 2 ? t('{first} and {second}', { first: names[0], second: names[1] }) : tn(names.length, '{count} athlete', '{count} athletes');
  const base = names.length === 1
    ? t('{name} is marked unavailable on this day', { name: who })
    : t('{names} are marked unavailable on this day', { names: who });
  return reasons.length > 0
    ? t('{base} ({reason}). You can still schedule it.', { base, reason: reasons.join(', ') })
    : t('{base}. You can still schedule it.', { base });
}

// ---- Add / edit form --------------------------------------------------------------------------------

export type EventForm = {
  type: CalendarEventType;
  title: string;
  date: string;
  endDate: string;
  notes: string;
  racePriority: RacePriority;
  distanceKm: string;
  goalTime: string;
  /** Coach: '' club-wide, 'athlete' or 'group'. */
  audience: '' | 'athlete' | 'group';
  athleteId: string;
  groupId: string;
};

export function createEventForm(date: string, seed: Partial<EventForm> = {}): EventForm {
  return {
    type: 'race',
    title: '',
    date,
    endDate: '',
    notes: '',
    racePriority: 'B',
    distanceKm: '',
    goalTime: '',
    audience: '',
    athleteId: '',
    groupId: '',
    ...seed,
  };
}

export function eventToForm(event: CalendarEvent): EventForm {
  return createEventForm(event.date, {
    type: event.type,
    title: event.title,
    endDate: event.endDate && event.endDate > event.date ? event.endDate : '',
    notes: event.notes,
    racePriority: event.racePriority ?? 'B',
    distanceKm: event.distanceKm ? String(event.distanceKm) : '',
    goalTime: event.goalTime ?? '',
    audience: event.athleteId ? 'athlete' : event.groupId ? 'group' : '',
    athleteId: event.athleteId ?? '',
    groupId: event.groupId ?? '',
  });
}

const GOAL_TIME = /^\d{1,2}:\d{2}(:\d{2})?$/;

/** '' when the form can be sent. `canTarget` is the coach form (athlete / group audience). */
/** A race needs its distance; the goal time too, unless the coach adds it for the whole club or a group. */
export function raceGoalTimeRequired(form: EventForm, canTarget: boolean): boolean {
  return form.type === 'race' && (!canTarget || form.audience === 'athlete');
}

/** The required fields still empty, in the order of the sheet (shown in its footer). */
export function missingEventFields(form: EventForm, canTarget: boolean): string[] {
  const missing: string[] = [];
  if (form.type !== 'unavailable' && !form.title.trim()) missing.push(t('Name'));
  if (form.type === 'race' && !form.distanceKm.trim()) missing.push(t('Distance'));
  if (raceGoalTimeRequired(form, canTarget) && !form.goalTime.trim()) missing.push(t('Goal time'));
  return missing;
}

export function validateEventForm(form: EventForm, canTarget: boolean): string {
  if (!form.date) return t('Pick a date.');
  if (form.type !== 'unavailable' && !form.title.trim()) return t('Give it a name.');
  if (form.title.trim().length > MAX_TITLE_LENGTH) return t('The name can have up to {count} characters.', { count: MAX_TITLE_LENGTH });
  if (form.notes.trim().length > MAX_NOTES_LENGTH) return t('The note can have up to {count} characters.', { count: MAX_NOTES_LENGTH });
  if (form.type !== 'race' && form.endDate) {
    if (form.endDate < form.date) return t('The last day cannot be before the first day.');
    if (daysBetween(form.date, form.endDate) > MAX_EVENT_SPAN_DAYS) return t('A span can cover at most {count} days.', { count: MAX_EVENT_SPAN_DAYS });
  }
  if (form.type === 'race') {
    const distance = form.distanceKm.trim();
    if (!distance) return t('Pick the race distance.');
    if (raceGoalTimeRequired(form, canTarget) && !form.goalTime.trim()) return t('Pick a goal time.');
    if (!(Number(distance) > 0 && Number(distance) <= 1000)) return t('Enter the distance in km, for example 21.1.');
    if (form.goalTime.trim() && !GOAL_TIME.test(form.goalTime.trim())) return t('Enter the goal time as h:mm:ss or mm:ss.');
  }
  if (canTarget) {
    if (form.audience === 'athlete' && !form.athleteId) return t('Choose an athlete.');
    if (form.audience === 'group' && !form.groupId) return t('Choose a group.');
  }
  return '';
}

/** The request body. Athletes never send an audience; the server fixes it to themselves. */
export function buildEventInput(form: EventForm, canTarget: boolean, status?: 'confirmed' | 'suggested'): CalendarEventInput {
  const isRace = form.type === 'race';
  const input: CalendarEventInput = {
    type: form.type,
    title: form.title.trim(),
    date: form.date,
    endDate: !isRace && form.endDate && form.endDate > form.date ? form.endDate : null,
    notes: form.notes.trim(),
  };
  if (isRace) {
    input.racePriority = form.racePriority;
    input.distanceKm = form.distanceKm.trim() ? Number(form.distanceKm) : null;
    input.goalTime = form.goalTime.trim() || null;
  }
  if (canTarget) {
    input.athleteId = form.audience === 'athlete' ? form.athleteId : null;
    input.groupId = form.audience === 'group' ? form.groupId : null;
    if (status) input.status = status;
  }
  return input;
}

/** Races in the future, soonest first, for the upcoming list. */
export function upcomingEvents<T extends Pick<CalendarEvent, 'date' | 'endDate' | 'type' | 'title'>>(events: readonly T[], today: string, limit = 5): T[] {
  return events
    .filter((event) => eventLastDay(event) >= today)
    .sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title))
    .slice(0, limit);
}

/** Last-day presets of the athlete's "I won't be available" sheet. */
export type AwayEnd = 'day' | 'weekend' | 'week' | 'other';
export const AWAY_END_PRESETS: ReadonlyArray<Exclude<AwayEnd, 'other'>> = ['day', 'weekend', 'week'];
/** Reason chips; the chosen reason is saved (translated) as the event title, so the coach reads it as is. */
export const AWAY_REASONS = ['Vacation', 'Sick', 'Injury', 'Work'] as const;

/** day = the same day, weekend = the Saturday of its week (weeks start on Sunday), week = seven days. */
export function awayEndDate(start: string, preset: Exclude<AwayEnd, 'other'>): string {
  if (preset === 'day') return start;
  if (preset === 'week') return addDays(start, 6);
  return addDays(start, 6 - new Date(utcDay(start)).getUTCDay());
}

/** The preset a span matches (the earliest one when several do), else 'other'. */
export function awayEndPreset(start: string, end: string): AwayEnd {
  const last = end && end > start ? end : start;
  return AWAY_END_PRESETS.find((preset) => awayEndDate(start, preset) === last) ?? 'other';
}

/** Days from the first to the last day, both included. */
export function awayDayCount(start: string, end: string): number {
  return end && end > start ? daysBetween(start, end) + 1 : 1;
}

/** The days of `days` inside the span, sorted and without repeats. */
export function daysInSpan(days: readonly string[], start: string, end: string): string[] {
  const last = end && end > start ? end : start;
  return [...new Set(days.filter((day) => day >= start && day <= last))].sort();
}

/** The unavailable events among the events of one day. */
export function awayEventsOn<T extends Pick<CalendarEvent, 'type'>>(events: readonly T[] | undefined): T[] {
  return (events ?? []).filter((event) => event.type === 'unavailable');
}
