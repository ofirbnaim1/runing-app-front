import assert from 'node:assert/strict';
import test from 'node:test';
import type { CalendarEvent } from '../../api/range-events-contracts.ts';
import {
  buildEventInput,
  createEventForm,
  daysBetween,
  describeCountdown,
  describeEvent,
  describeNextRace,
  describeRaceDetails,
  describeUnavailableWarning,
  eventChipText,
  eventToForm,
  eventsOnDate,
  findUnavailableConflicts,
  groupEventsByDay,
  eventsForAthlete,
  isEventForAthlete,
  nextRace,
  upcomingEvents,
  awayDayCount,
  awayEndDate,
  awayEndPreset,
  awayEventsOn,
  daysInSpan,
  validateEventForm,
  missingEventFields,
} from './calendar-events.ts';

function event(overrides: Partial<CalendarEvent>): CalendarEvent {
  return {
    eventId: 'e1',
    clubId: 'club-1',
    type: 'note',
    title: 'Note',
    date: '2026-10-20',
    notes: '',
    status: 'confirmed',
    createdByRole: 'coach',
    canEdit: true,
    ...overrides,
  };
}

test('a span covers each of its days; races sort before away days before notes', () => {
  const trip = event({ eventId: 't', type: 'unavailable', title: 'Eilat', date: '2026-10-20', endDate: '2026-10-22' });
  const race = event({ eventId: 'r', type: 'race', title: 'Half', date: '2026-10-21', racePriority: 'A' });
  const note = event({ eventId: 'n', type: 'note', title: 'Calf', date: '2026-10-21' });
  assert.deepEqual(eventsOnDate([note, trip, race], '2026-10-21').map((item) => item.eventId), ['r', 't', 'n']);
  assert.deepEqual(eventsOnDate([trip], '2026-10-23'), []);
  const byDay = groupEventsByDay([trip, race], '2026-10-19', '2026-10-23');
  assert.deepEqual(Object.keys(byDay), ['2026-10-20', '2026-10-21', '2026-10-22']);
  assert.deepEqual(groupEventsByDay([trip], '2026-10-23', '2026-10-19'), {});
});

test('the next race is the nearest one that has not passed, with a countdown', () => {
  const races = [
    event({ eventId: 'old', type: 'race', date: '2026-10-01' }),
    event({ eventId: 'far', type: 'race', date: '2026-12-01', title: 'Marathon' }),
    event({ eventId: 'soon', type: 'race', date: '2026-10-28', title: 'Half' }),
    event({ eventId: 'note', type: 'note', date: '2026-10-17' }),
  ];
  const next = nextRace(races, '2026-10-16');
  assert.equal(next?.event.eventId, 'soon');
  assert.equal(next?.days, 12);
  assert.equal(describeNextRace(next), 'Next race: Half · in 12 days');
  assert.equal(nextRace(races, '2027-01-01'), null);
  assert.equal(nextRace(races, '2026-10-28')?.days, 0);
  assert.equal(describeNextRace(null), '');
});

test('countdown words', () => {
  assert.equal(describeCountdown(0), 'today');
  assert.equal(describeCountdown(1), 'tomorrow');
  assert.equal(describeCountdown(9), 'in 9 days');
  assert.equal(describeCountdown(-1), 'yesterday');
  assert.equal(daysBetween('2026-10-16', '2026-10-28'), 12);
  assert.equal(daysBetween('2026-12-31', '2027-01-02'), 2);
});

test('chips and race details read well', () => {
  const race = event({ type: 'race', title: 'Tel Aviv', racePriority: 'A', distanceKm: 42.2, goalTime: '3:15:00', date: '2026-12-04' });
  assert.equal(describeRaceDetails(race), '42.2 km · goal 3:15:00');
  assert.equal(describeRaceDetails(event({ type: 'race' })), '');
  assert.equal(eventChipText(event({ type: 'unavailable', title: '' })), 'Unavailable');
  assert.equal(eventChipText(race), 'Tel Aviv');
  assert.match(describeEvent(race, '2026-12-01'), /A race, Tel Aviv, 2026-12-04, in 3 days/);
  assert.match(describeEvent({ ...race, status: 'suggested' }, '2026-12-01'), /waiting for the coach to confirm/);
});

test('an event is on an athlete calendar when it is theirs, club-wide, or for their group', () => {
  const groups = [{ groupId: 'g1', memberAthleteIds: ['a1'] }];
  assert.equal(isEventForAthlete(event({ athleteId: 'a1' }), 'a1', groups), true);
  assert.equal(isEventForAthlete(event({ athleteId: 'a2' }), 'a1', groups), false);
  assert.equal(isEventForAthlete(event({ groupId: 'g1' }), 'a1', groups), true);
  assert.equal(isEventForAthlete(event({ groupId: 'g1' }), 'a2', groups), false);
  assert.equal(isEventForAthlete(event({}), 'a2', groups), true);
  const all = [event({ eventId: 'own', athleteId: 'a1' }), event({ eventId: 'other', athleteId: 'a2' }), event({ eventId: 'group', groupId: 'g1' }), event({ eventId: 'club' })];
  assert.deepEqual(eventsForAthlete(all, 'a1', groups).map((item) => item.eventId), ['own', 'group', 'club']);
  assert.deepEqual(eventsForAthlete(all, 'a2', groups).map((item) => item.eventId), ['other', 'club']);
});

test('scheduling on an away day warns, naming who and why, without blocking', () => {
  const away = event({ type: 'unavailable', title: 'Trip to Eilat', date: '2026-10-20', endDate: '2026-10-22', athleteId: 'a1' });
  const note = event({ eventId: 'n', type: 'note', date: '2026-10-21', athleteId: 'a1' });
  const people = [{ athleteId: 'a1', name: 'Dana' }, { athleteId: 'a2', name: 'Noa' }];

  const hits = findUnavailableConflicts([away, note], '2026-10-21', people, []);
  assert.deepEqual(hits.map((hit) => hit.athleteName), ['Dana']);
  assert.equal(describeUnavailableWarning(hits), 'Dana is marked unavailable on this day (Trip to Eilat). You can still schedule it.');
  assert.deepEqual(findUnavailableConflicts([away], '2026-10-23', people, []), []);
  assert.equal(describeUnavailableWarning([]), '');

  const clubWide = event({ type: 'unavailable', title: '', date: '2026-10-21' });
  const both = findUnavailableConflicts([clubWide], '2026-10-21', people, []);
  assert.equal(describeUnavailableWarning(both), 'Dana and Noa are marked unavailable on this day. You can still schedule it.');
});

test('the form: required fields, spans, race details', () => {
  const base = createEventForm('2026-10-20', { type: 'note', title: 'Calf' });
  assert.equal(validateEventForm(base, false), '');
  assert.match(validateEventForm({ ...base, title: ' ' }, false), /Give it a name/);
  assert.equal(validateEventForm({ ...base, type: 'unavailable', title: '' }, false), '');
  assert.match(validateEventForm({ ...base, date: '' }, false), /Pick a date/);
  assert.match(validateEventForm({ ...base, endDate: '2026-10-10' }, false), /cannot be before/);
  assert.match(validateEventForm({ ...base, endDate: '2027-10-10' }, false), /at most 90 days/);
  // A race has no end day, so a leftover one is not validated or sent.
  const race = createEventForm('2026-10-20', { type: 'race', title: 'Half', endDate: '2026-10-10', distanceKm: '21.1', goalTime: '1:45:00' });
  assert.equal(validateEventForm(race, false), '');
  assert.match(validateEventForm({ ...race, distanceKm: 'abc' }, false), /distance in km/);
  assert.match(validateEventForm({ ...race, goalTime: '1h45' }, false), /goal time/);
  // Distance and goal time are required for a race; a coach's club or group race needs only the distance.
  assert.match(validateEventForm({ ...race, distanceKm: ' ' }, false), /race distance/);
  assert.match(validateEventForm({ ...race, goalTime: '' }, false), /Pick a goal time/);
  assert.deepEqual(missingEventFields({ ...race, title: '', distanceKm: '', goalTime: '' }, false), ['Name', 'Distance', 'Goal time']);
  assert.deepEqual(missingEventFields({ ...race, goalTime: '' }, true), []);
  assert.deepEqual(missingEventFields({ ...race, goalTime: '', audience: 'athlete', athleteId: 'a1' }, true), ['Goal time']);
  // The coach picks who it is for; athletes do not.
  assert.match(validateEventForm({ ...base, audience: 'athlete' }, true), /Choose an athlete/);
  assert.match(validateEventForm({ ...base, audience: 'group' }, true), /Choose a group/);
  assert.equal(validateEventForm({ ...base, audience: 'athlete' }, false), '');
});

test('the request: race details only for races, audience only for the coach', () => {
  const race = createEventForm('2026-10-20', { type: 'race', title: ' Half ', racePriority: 'A', distanceKm: '21.1', goalTime: ' 1:45:00 ', audience: 'athlete', athleteId: 'a1', endDate: '2026-10-25' });
  assert.deepEqual(buildEventInput(race, true), {
    type: 'race', title: 'Half', date: '2026-10-20', endDate: null, notes: '',
    racePriority: 'A', distanceKm: 21.1, goalTime: '1:45:00', athleteId: 'a1', groupId: null,
  });
  assert.deepEqual(buildEventInput(race, false), {
    type: 'race', title: 'Half', date: '2026-10-20', endDate: null, notes: '',
    racePriority: 'A', distanceKm: 21.1, goalTime: '1:45:00',
  });
  const trip = createEventForm('2026-10-20', { type: 'unavailable', endDate: '2026-10-24', audience: 'group', groupId: 'g1' });
  assert.deepEqual(buildEventInput(trip, true, 'confirmed'), {
    type: 'unavailable', title: '', date: '2026-10-20', endDate: '2026-10-24', notes: '', athleteId: null, groupId: 'g1', status: 'confirmed',
  });
});

test('editing starts from the event; upcoming keeps what has not ended, soonest first', () => {
  const form = eventToForm(event({ type: 'race', title: 'Half', racePriority: 'C', distanceKm: 10, athleteId: 'a1', date: '2026-11-01' }));
  assert.deepEqual([form.type, form.racePriority, form.distanceKm, form.audience, form.athleteId], ['race', 'C', '10', 'athlete', 'a1']);
  const list = [
    event({ eventId: 'past', date: '2026-10-01' }),
    event({ eventId: 'running', date: '2026-10-10', endDate: '2026-10-20', type: 'unavailable' }),
    event({ eventId: 'b', date: '2026-11-05' }),
    event({ eventId: 'a', date: '2026-10-25' }),
  ];
  assert.deepEqual(upcomingEvents(list, '2026-10-16').map((item) => item.eventId), ['running', 'a', 'b']);
  assert.deepEqual(upcomingEvents(list, '2026-10-16', 2).map((item) => item.eventId), ['running', 'a']);
});

test('away end presets follow a Sunday-first week', () => {
  // 2026-10-22 is a Thursday.
  assert.equal(awayEndDate('2026-10-22', 'day'), '2026-10-22');
  assert.equal(awayEndDate('2026-10-22', 'weekend'), '2026-10-24');
  assert.equal(awayEndDate('2026-10-22', 'week'), '2026-10-28');
  assert.equal(awayEndDate('2026-10-24', 'weekend'), '2026-10-24');
  assert.equal(awayEndPreset('2026-10-22', ''), 'day');
  assert.equal(awayEndPreset('2026-10-22', '2026-10-24'), 'weekend');
  assert.equal(awayEndPreset('2026-10-22', '2026-10-28'), 'week');
  assert.equal(awayEndPreset('2026-10-22', '2026-10-30'), 'other');
  // On a Saturday the same day is both "one day" and "end of the week": the first preset wins.
  assert.equal(awayEndPreset('2026-10-24', '2026-10-24'), 'day');
});

test('away day count and the planned days inside a span', () => {
  assert.equal(awayDayCount('2026-10-22', ''), 1);
  assert.equal(awayDayCount('2026-10-22', '2026-10-25'), 4);
  assert.deepEqual(daysInSpan(['2026-10-26', '2026-10-22', '2026-10-21', '2026-10-22', '2026-10-25'], '2026-10-22', '2026-10-25'), ['2026-10-22', '2026-10-25']);
  assert.deepEqual(daysInSpan(['2026-10-22'], '2026-10-22', ''), ['2026-10-22']);
  assert.deepEqual(awayEventsOn([event({ type: 'race' }), event({ type: 'unavailable', eventId: 'u' })]).map((item) => item.eventId), ['u']);
  assert.deepEqual(awayEventsOn(undefined), []);
});
