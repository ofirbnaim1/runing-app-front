import assert from 'node:assert/strict';
import test from 'node:test';
import type { AthleteWorkoutListItemDto, WorkoutSummaryListItemDto } from '../api/contracts.ts';
import {
  buildHistoryWeeks,
  filterFeedCards,
  formatFeedDay,
  formatHistoryWeekHeader,
  formatWeekRange,
  getCoverageGap,
  getEarlierFeedWindow,
  getFeedStatusBarClass,
  getFeedStatusLabel,
  getInitialFeedWindow,
  getLoadedWeekCount,
  getLoadedWeeksTitle,
  isUpcomingCard,
  isWindowEmpty,
  mergeAthleteWorkoutItems,
  mergeRunSummaries,
  resolveInitialFeedFrom,
  splitFeed,
  toFeedRequestRange,
  type FeedCard,
} from './workoutsFeed.ts';

const TODAY = '2026-10-15'; // Thursday; the week is Sun 11 – Sat 17 Oct

function card(overrides: Partial<FeedCard> & { id: string }): FeedCard {
  return {
    title: overrides.id,
    targetSummary: '',
    date: TODAY,
    localDate: null,
    startTimeUtc: null,
    status: 'completed',
    activityId: overrides.id,
    assignedWorkoutId: null,
    distanceMeters: 8000,
    durationSeconds: 2400,
    executionStatus: 'unplanned',
    ...overrides,
  };
}

test('the first window is the last 8 Sunday weeks plus the next 7 days', () => {
  assert.deepEqual(getInitialFeedWindow(TODAY), { from: '2026-08-23', to: '2026-10-21' });
  assert.equal(new Date(2026, 7, 23).getDay(), 0);
  assert.deepEqual(getEarlierFeedWindow('2026-08-23'), { from: '2026-06-28', to: '2026-08-22' });
  assert.deepEqual(toFeedRequestRange({ from: '2026-08-23', to: '2026-10-21' }), { dateFrom: '2026-08-22', dateTo: '2026-10-22' });
});

test('a date range earlier than the loaded weeks loads from the Sunday of its start', () => {
  assert.equal(getCoverageGap('2026-08-23', '2026-09-01'), null);
  assert.deepEqual(getCoverageGap('2026-08-23', '2026-07-18'), { from: '2026-07-12', to: '2026-08-22' });
  assert.equal(getCoverageGap('2026-08-23', ''), null);
});

test('Back restores the loaded weeks from history state, never later than the default', () => {
  assert.equal(resolveInitialFeedFrom(TODAY, undefined), '2026-08-23');
  assert.equal(resolveInitialFeedFrom(TODAY, '2026-06-28'), '2026-06-28');
  assert.equal(resolveInitialFeedFrom(TODAY, '2026-06-30'), '2026-08-23'); // not a Sunday
  assert.equal(resolveInitialFeedFrom(TODAY, '2026-09-27'), '2026-08-23');
  assert.equal(resolveInitialFeedFrom(TODAY, { from: 'x' }), '2026-08-23');
  assert.equal(resolveInitialFeedFrom(TODAY, undefined, '2026-07-18'), '2026-07-12');
});

function athleteItem(overrides: Partial<AthleteWorkoutListItemDto> & { id: string }): AthleteWorkoutListItemDto {
  return {
    type: 'planned',
    status: 'completed',
    title: overrides.id,
    scheduledDate: '2026-08-22',
    completedAt: null,
    activityId: null,
    assignedWorkoutId: null,
    plannedWorkoutKey: null,
    distanceMeters: null,
    durationSeconds: null,
    targetSummary: '',
    source: 'coach',
    comparisonAvailable: false,
    ...overrides,
  };
}

test('windows merge by id, and a run returned alone and with its plan is kept once as the plan', () => {
  const newer = [
    athleteItem({ id: 'run-9', type: 'activity', activityId: 'run-9', title: 'Morning run' }),
    athleteItem({ id: 'a-2', assignedWorkoutId: 'a-2', title: 'Old copy' }),
  ];
  const older = [
    athleteItem({ id: 'a-1', assignedWorkoutId: 'a-1', activityId: 'run-9', title: 'Tempo' }),
    athleteItem({ id: 'a-2', assignedWorkoutId: 'a-2', title: 'New copy' }),
  ];
  const merged = mergeAthleteWorkoutItems(newer, older);
  assert.deepEqual(merged.map((item) => item.id).sort(), ['a-1', 'a-2']);
  assert.equal(merged.find((item) => item.id === 'a-2')?.title, 'New copy');

  const runs = mergeRunSummaries(
    [{ activityId: 'r1', workoutName: 'old' } as WorkoutSummaryListItemDto, { activityId: '' } as WorkoutSummaryListItemDto],
    [{ activityId: 'r1', workoutName: 'new' } as WorkoutSummaryListItemDto, { activityId: 'r2' } as WorkoutSummaryListItemDto],
  );
  assert.deepEqual(runs.map((run) => [run.activityId, run.workoutName]), [['r1', 'new'], ['r2', undefined]]);
});

test('upcoming is the next 7 days still to do; history is today and earlier, newest first', () => {
  const cards = [
    card({ id: 'plan-today', date: TODAY, status: 'scheduled', activityId: null, assignedWorkoutId: 'p0', executionStatus: 'planned' }),
    card({ id: 'plan-sat', date: '2026-10-17', status: 'scheduled', activityId: null, assignedWorkoutId: 'p1', executionStatus: 'planned' }),
    card({ id: 'plan-late', date: '2026-10-22', status: 'scheduled', activityId: null, assignedWorkoutId: 'p2', executionStatus: 'planned' }),
    card({ id: 'run-today', date: TODAY, startTimeUtc: '2026-10-15T05:00:00Z' }),
    card({ id: 'run-today-pm', date: TODAY, startTimeUtc: '2026-10-15T16:00:00Z' }),
    card({ id: 'missed-mon', date: '2026-10-12', status: 'scheduled', activityId: null, assignedWorkoutId: 'p3', executionStatus: 'missed' }),
    card({ id: 'run-local', date: '2026-10-09', localDate: '2026-10-10' }),
  ];
  const { upcoming, history } = splitFeed(cards, TODAY);
  assert.deepEqual(upcoming.map((item) => item.id), ['plan-today', 'plan-sat']);
  assert.deepEqual(history.map((item) => item.id), ['run-today-pm', 'run-today', 'missed-mon', 'run-local']);
  assert.equal(isUpcomingCard(card({ id: 'x', date: '2026-10-16', status: 'scheduled', activityId: null, executionStatus: 'missed' }), TODAY), false);
});

test('filters keep to the loaded weeks and match tab, search and range', () => {
  const cards = [
    card({ id: 'a', title: 'Tempo 3 x 2 km', date: '2026-10-14', executionStatus: 'completed', assignedWorkoutId: 'p' }),
    card({ id: 'b', title: 'Easy', targetSummary: 'tempo finish', date: '2026-10-01', executionStatus: 'partial' }),
    card({ id: 'c', title: 'Long run', date: '2026-10-05', executionStatus: 'missed' }),
    card({ id: 'old', title: 'Tempo', date: '2026-08-20', executionStatus: 'completed' }),
    card({ id: 'far', title: 'Tempo', date: '2026-10-30', status: 'scheduled', executionStatus: 'planned' }),
  ];
  const base = { tab: 'all' as const, query: '', range: { start: '', end: '' }, todayKey: TODAY, loadedFrom: '2026-08-23' };
  assert.deepEqual(filterFeedCards(cards, base).map((item) => item.id), ['a', 'b', 'c']);
  assert.deepEqual(filterFeedCards(cards, { ...base, tab: 'done' }).map((item) => item.id), ['a']);
  assert.deepEqual(filterFeedCards(cards, { ...base, tab: 'partial' }).map((item) => item.id), ['b']);
  assert.deepEqual(filterFeedCards(cards, { ...base, tab: 'missed' }).map((item) => item.id), ['c']);
  assert.deepEqual(filterFeedCards(cards, { ...base, query: 'TEMPO' }).map((item) => item.id), ['a', 'b']);
  assert.deepEqual(filterFeedCards(cards, { ...base, range: { start: '2026-10-04', end: '2026-10-10' } }).map((item) => item.id), ['c']);
});

test('history groups by Sunday week with whole-week totals in the header', () => {
  const all = [
    card({ id: 'r1', date: '2026-10-12', distanceMeters: 10000, executionStatus: 'completed', assignedWorkoutId: 'p1' }),
    card({ id: 'r2', date: '2026-10-14', distanceMeters: 12400, executionStatus: 'partial', assignedWorkoutId: 'p2' }),
    card({ id: 'm1', date: '2026-10-13', status: 'scheduled', activityId: null, distanceMeters: 8000, executionStatus: 'missed', assignedWorkoutId: 'p3' }),
    card({ id: 'r3', date: '2026-10-11', distanceMeters: 10000, executionStatus: 'unplanned' }),
    card({ id: 'u1', date: '2026-10-17', status: 'scheduled', activityId: null, executionStatus: 'planned', assignedWorkoutId: 'p4' }),
    card({ id: 'r4', date: '2026-10-10', distanceMeters: 5000 }),
  ];
  const { history } = splitFeed(all, TODAY);
  const visible = history.filter((item) => item.executionStatus === 'missed' || item.id === 'r4');
  const weeks = buildHistoryWeeks(visible, all, TODAY);

  assert.deepEqual(weeks.map((week) => week.weekStart), ['2026-10-11', '2026-10-04']);
  assert.deepEqual(weeks[0].rows.map((row) => row.id), ['m1']);
  assert.deepEqual(weeks[0].summary, { distanceKm: 32.4, runs: 3, planDone: 2, planDue: 3 });
  assert.equal(weeks[0].header, 'This week · 11–17 Oct · 32.4 km · 3 runs · 2/3 on plan');
  assert.equal(weeks[1].header, '4–10 Oct · 5.0 km · 1 run');
});

test('week headers read like a calendar, with the year only when it is not this year', () => {
  assert.equal(formatWeekRange('2026-10-11', TODAY), '11–17 Oct');
  assert.equal(formatWeekRange('2026-09-27', TODAY), '27 Sep–3 Oct');
  assert.equal(formatWeekRange('2025-10-12', TODAY), '12–18 Oct 2025');
  assert.equal(formatWeekRange('2025-12-28', TODAY), '28 Dec 2025–3 Jan 2026');
  assert.equal(formatHistoryWeekHeader('2026-09-27', { distanceKm: 0, runs: 0, planDone: 0, planDue: 2 }, TODAY), '27 Sep–3 Oct · No runs · 0/2 on plan');
  assert.equal(formatFeedDay('2026-08-23', TODAY), '23 Aug');
  assert.equal(formatFeedDay('2025-08-23', TODAY), '23 Aug 2025');
});

test('a free run reads as neutral and every status has a bar colour', () => {
  assert.equal(getFeedStatusLabel('unplanned'), 'Unplanned');
  assert.equal(getFeedStatusLabel('missed'), 'Missed');
  assert.equal(getFeedStatusLabel('partial', 'Partial · 4 of 6 steps'), 'Partial · 4 of 6 steps');
  assert.equal(getFeedStatusBarClass('completed'), 'bg-actual');
  assert.equal(getFeedStatusBarClass('unplanned'), 'bg-g-muted');
  assert.equal(getFeedStatusBarClass(null), 'bg-g-muted');
});

test('an earlier window with nothing in it is reported as empty', () => {
  const cards = [card({ id: 'a', date: '2026-08-30' })];
  assert.equal(isWindowEmpty(cards, { from: '2026-06-28', to: '2026-08-22' }), true);
  assert.equal(isWindowEmpty(cards, { from: '2026-08-23', to: '2026-10-21' }), false);
});

test('the summary title counts the loaded weeks', () => {
  assert.equal(getLoadedWeekCount('2026-08-23', TODAY), 8);
  assert.equal(getLoadedWeekCount('2026-06-28', TODAY), 16);
  assert.equal(getLoadedWeeksTitle('2026-08-23', TODAY), 'Last 8 weeks');
  assert.equal(getLoadedWeeksTitle('2026-10-11', TODAY), 'This week');
  assert.equal(getLoadedWeekCount('', TODAY), 0);
});
