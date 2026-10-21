import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getCalendarAnchor,
  getCalendarFetchKey,
  getCalendarFetchWindow,
  getCalendarPeriod,
  parseCalendarView,
  readCalendarUrlState,
  stepCalendarDate,
  writeCalendarUrlState,
} from './calendar-url-state.ts';
import {
  buildCalendarRangeGrid,
  chunkCalendarWeeks,
  formatCalendarWeekSummary,
  getAgendaEmptyMessage,
  getDayDistanceLabel,
  getPillDistanceLabel,
  getSelectedDayEmptyMessage,
  summarizeCalendarWeek,
  toDayKey,
} from './calendar-utils.ts';
import type { CalendarWorkoutItem } from './types';

const TODAY = '2026-10-15'; // Thursday; the week is Sun 11 – Sat 17 Oct

const read = (search: string) => readCalendarUrlState(new URLSearchParams(search), TODAY);
const write = (search: string, state: Parameters<typeof writeCalendarUrlState>[1]) =>
  writeCalendarUrlState(new URLSearchParams(search), state, TODAY).toString();

test('a plain /calendar is the week of today; ?date= deep-links to a day', () => {
  assert.deepEqual(read(''), { view: 'week', date: TODAY });
  assert.deepEqual(read('?date=2026-11-03'), { view: 'week', date: '2026-11-03' });
  assert.deepEqual(read('?date=2026-11-03&view=month'), { view: 'month', date: '2026-11-03' });
  assert.deepEqual(read('?date=2026-02-30&view=year'), { view: 'week', date: TODAY });
  assert.equal(parseCalendarView(' LIST '), 'list');
  assert.equal(read('?type=long&range=90d').view, 'list', 'an old /workouts filter link opens the history list');
  assert.equal(read('?type=long&view=month').view, 'month');
});

test('writing leaves today and the week view out and keeps other params', () => {
  assert.equal(write('', { view: 'week', date: TODAY }), '');
  assert.equal(write('date=2026-11-03', { view: 'week', date: TODAY }), '');
  assert.equal(write('', { view: 'month', date: '2026-11-03' }), 'date=2026-11-03&view=month');
  assert.equal(write('utm=1', { view: 'month', date: TODAY }), 'utm=1&view=month');
  assert.equal(write('type=long&q=x', { view: 'list', date: TODAY }), 'type=long&q=x&view=list');
  assert.equal(write('view=list&type=long', { view: 'week', date: TODAY }), '', 'leaving the list drops its filters');
});

test('the selected day decides the anchor and the period', () => {
  assert.equal(toDayKey(getCalendarAnchor('week', '2026-10-15')), '2026-10-11');
  assert.equal(toDayKey(getCalendarAnchor('month', '2026-10-15')), '2026-10-01');
  assert.deepEqual(getCalendarPeriod('week', '2026-10-15'), { start: '2026-10-11', end: '2026-10-17' });
  assert.deepEqual(getCalendarPeriod('month', '2026-02-10'), { start: '2026-02-01', end: '2026-02-28' });
});

test('stepping lands on today inside the new period, else its first day', () => {
  assert.equal(stepCalendarDate('week', '2026-10-15', 1, TODAY), '2026-10-18');
  assert.equal(stepCalendarDate('week', '2026-10-20', -1, TODAY), TODAY);
  assert.equal(stepCalendarDate('month', '2026-10-15', -1, TODAY), '2026-09-01');
  assert.equal(stepCalendarDate('month', '2026-12-31', 1, TODAY), '2027-01-01');
});

test('the visible grid is loaded with one spare day on each side', () => {
  const { rangeStart, rangeEnd } = buildCalendarRangeGrid(getCalendarAnchor('month', TODAY), 'month', {}, TODAY, TODAY);
  const window = getCalendarFetchWindow(rangeStart, rangeEnd);
  assert.deepEqual(window, { dateFrom: '2026-09-26', dateTo: '2026-11-01' });
  assert.equal(getCalendarFetchKey(window), '2026-09-26|2026-11-01');
});

function item(overrides: Partial<CalendarWorkoutItem> & { id: string }): CalendarWorkoutItem {
  return {
    title: overrides.id,
    primaryStatus: 'completed',
    scheduledDate: null,
    completedAt: null,
    displayDate: TODAY,
    distanceMeters: null,
    durationSeconds: null,
    avgPace: null,
    avgHr: null,
    activityId: null,
    assignedWorkoutId: null,
    plannedWorkoutKey: null,
    actionType: 'viewDetails',
    comparisonAvailable: false,
    origin: 'garmin',
    executionStatus: null,
    avgHr: null, compliancePercent: null,
    targetSummary: '',
    ...overrides,
  };
}

test('week rows sum the recorded km once and count done over planned', () => {
  const byDay = {
    '2026-10-12': [item({ id: 'p1', assignedWorkoutId: 'p1', activityId: 'r1', distanceMeters: 10000, executionStatus: 'completed', displayDate: '2026-10-12' })],
    '2026-10-13': [item({ id: 'p2', assignedWorkoutId: 'p2', primaryStatus: 'scheduled', distanceMeters: 8000, executionStatus: 'missed', displayDate: '2026-10-13' })],
    '2026-10-14': [
      item({ id: 'r2', activityId: 'r2', distanceMeters: 6400, executionStatus: 'unplanned', displayDate: '2026-10-14' }),
      item({ id: 'p3', assignedWorkoutId: 'p3', primaryStatus: 'scheduled', executionStatus: 'cancelled', displayDate: '2026-10-14' }),
    ],
    '2026-10-24': [item({ id: 'p4', assignedWorkoutId: 'p4', primaryStatus: 'scheduled', distanceMeters: 12000, executionStatus: 'planned', displayDate: '2026-10-24' })],
  };
  const { cells } = buildCalendarRangeGrid(getCalendarAnchor('week', TODAY), 'twoWeeks', byDay, TODAY, TODAY);
  const weeks = chunkCalendarWeeks(cells);
  assert.equal(weeks.length, 2);

  const thisWeek = summarizeCalendarWeek(weeks[0], TODAY);
  assert.deepEqual(thisWeek, { weekStart: '2026-10-11', distanceKm: 16.4, planned: 2, done: 1, isFuture: false });
  assert.deepEqual(formatCalendarWeekSummary(thisWeek), {
    distance: '16.4 km',
    plan: '1/2 done',
    label: 'Week total: 16.4 km run, 1 of 2 planned workouts done',
  });

  const nextWeek = summarizeCalendarWeek(weeks[1], TODAY);
  assert.equal(nextWeek.isFuture, true);
  assert.deepEqual(formatCalendarWeekSummary(nextWeek), { distance: '', plan: '1 planned', label: 'Week total: no runs yet, 1 planned' });
});

test('day tiles and pills show km: recorded, or the plan estimate with ~', () => {
  const run = item({ id: 'r', activityId: 'r', distanceMeters: 8240 });
  const plan = item({ id: 'p', assignedWorkoutId: 'p', primaryStatus: 'scheduled', distanceMeters: 11000 });
  assert.equal(getDayDistanceLabel([run, plan]), '8.2');
  assert.equal(getDayDistanceLabel([plan]), '~11.0');
  assert.equal(getDayDistanceLabel([]), null);
  assert.equal(getPillDistanceLabel(run), '8.2 km');
  assert.equal(getPillDistanceLabel(plan), '~11.0 km');
  assert.equal(getPillDistanceLabel(item({ id: 'x' })), null);
});

test('the empty message never shows while loading or on error', () => {
  const base = { loading: false, error: false, dayCount: 0, periodHasWorkouts: false };
  assert.equal(getSelectedDayEmptyMessage({ ...base, loading: true }), null);
  assert.equal(getSelectedDayEmptyMessage({ ...base, error: true }), null);
  assert.equal(getSelectedDayEmptyMessage(base), 'No workouts in this range yet.');
  assert.equal(getSelectedDayEmptyMessage({ ...base, periodHasWorkouts: true }), 'Nothing planned or recorded on this day.');
  assert.equal(getSelectedDayEmptyMessage({ ...base, dayCount: 1 }), null);
  assert.equal(getAgendaEmptyMessage({ loading: true, error: false, count: 0, emptyLabel: 'Empty' }), null);
  assert.equal(getAgendaEmptyMessage({ loading: false, error: false, count: 0, emptyLabel: 'Empty' }), 'Empty');
});

test('the old /week?week=<day> link selects that day (week view) and writing drops the old param', () => {
  assert.deepEqual(read('?week=2026-11-01'), { view: 'week', date: '2026-11-01' });
  assert.deepEqual(read('?week=2026-11-01&date=2026-11-03'), { view: 'week', date: '2026-11-03' });
  assert.equal(write('week=2026-11-01', { view: 'week', date: '2026-11-01' }), 'date=2026-11-01');
});
