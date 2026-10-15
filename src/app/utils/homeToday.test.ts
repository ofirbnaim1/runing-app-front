import assert from 'node:assert/strict';
import test from 'node:test';
import { daysBetween, formatNextDayLabel, pickNextUp, readDayKey, selectTodayState } from './homeToday.ts';

// Thursday 15 Oct 2026.
const TODAY = '2026-10-15';

function plan(id: string, scheduledDate: string, executionStatus: string | null, extra: Record<string, unknown> = {}) {
  return {
    id,
    type: 'planned',
    status: executionStatus === 'completed' || executionStatus === 'partial' ? 'completed' : 'scheduled',
    title: `Plan ${id}`,
    scheduledDate,
    activityId: executionStatus === 'completed' || executionStatus === 'partial' ? `run-${id}` : null,
    assignedWorkoutId: id,
    executionStatus,
    ...extra,
  };
}

function run(activityId: string, localDate: string, extra: Record<string, unknown> = {}) {
  return { activityId, workoutName: `Run ${activityId}`, localDate, activityDate: localDate, date: localDate, ...extra };
}

test('day keys read ISO and legacy dates, and day gaps are calendar days', () => {
  assert.equal(readDayKey('2026-10-15T23:30:00Z'), '2026-10-15');
  assert.equal(readDayKey('15/10/2026'), '2026-10-15');
  assert.equal(readDayKey(''), '');
  assert.equal(daysBetween('2026-10-15', '2026-10-16'), 1);
  assert.equal(daysBetween('2026-10-31', '2026-11-01'), 1);
  assert.equal(daysBetween('2026-10-15', '2026-10-10'), -5);
});

test('the next day reads Tomorrow, a weekday within the week, else a date', () => {
  assert.equal(formatNextDayLabel('2026-10-16', TODAY), 'Tomorrow');
  assert.equal(formatNextDayLabel('2026-10-17', TODAY), 'Sat');
  assert.equal(formatNextDayLabel('2026-10-21', TODAY), 'Wed');
  assert.equal(formatNextDayLabel('2026-10-22', TODAY), 'Oct 22');
});

test("a workout planned today and not done is today's card, even after another done today", () => {
  const state = selectTodayState({
    workouts: [
      plan('morning', TODAY, 'completed'),
      plan('evening', TODAY, 'planned'),
      plan('fri', '2026-10-16', 'planned'),
    ],
    runs: [],
    todayKey: TODAY,
  });
  assert.equal(state.kind, 'planned');
  if (state.kind !== 'planned') return;
  assert.equal(state.workout.id, 'evening');
  assert.equal(state.doneToday, 1);
});

test('a planned workout still shows today when it has no status yet or reads missed', () => {
  const noStatus = selectTodayState({ workouts: [plan('a', TODAY, null)], runs: [], todayKey: TODAY });
  assert.equal(noStatus.kind, 'planned');
  const missed = selectTodayState({ workouts: [plan('b', TODAY, 'missed')], runs: [], todayKey: TODAY });
  assert.equal(missed.kind, 'planned');
  assert.equal(missed.kind === 'planned' ? missed.status : null, 'missed');
});

test("once today's workout is done the card says Done with on target and the next workout, not tomorrow's plan", () => {
  const state = selectTodayState({
    workouts: [
      plan('sat', '2026-10-17', 'planned', { title: 'Long run' }),
      plan('today', TODAY, 'completed', { compliance: { score: 0.92 } }),
      plan('fri', '2026-10-16', 'planned', { title: 'Tempo' }),
      plan('old', '2026-10-13', 'missed'),
    ],
    runs: [run('run-today', TODAY)],
    todayKey: TODAY,
  });
  assert.equal(state.kind, 'done');
  if (state.kind !== 'done') return;
  assert.equal(state.workout?.id, 'today');
  assert.equal(state.activityId, 'run-today');
  assert.equal(state.execution?.label, '92% on target');
  assert.equal(state.execution?.tone, 'actual');
  assert.equal(state.next?.workout.id, 'fri');
  assert.equal(state.next?.text, 'Next: Tomorrow, Tempo');
});

test('a done workout without a score yet has no on-target number', () => {
  const state = selectTodayState({ workouts: [plan('today', TODAY, 'partial', { compliance: null })], runs: [], todayKey: TODAY });
  assert.equal(state.kind, 'done');
  assert.equal(state.kind === 'done' ? state.execution : 'x', null);
  assert.equal(state.kind === 'done' ? state.status : null, 'partial');
});

test('a run without a plan today reads as done, without an on-target number unless it has a score', () => {
  const state = selectTodayState({
    workouts: [plan('tue', '2026-10-20', 'planned', { title: 'Intervals' })],
    runs: [run('yesterday', '2026-10-14'), run('easy', TODAY, { executionStatus: 'unplanned' })],
    todayKey: TODAY,
  });
  assert.equal(state.kind, 'done');
  if (state.kind !== 'done') return;
  assert.equal(state.workout, null);
  assert.equal(state.activityId, 'easy');
  assert.equal(state.title, 'Run easy');
  assert.equal(state.status, 'unplanned');
  assert.equal(state.execution, null);
  assert.equal(state.next?.text, 'Next: Tue, Intervals');
});

test('nothing planned or run today is a rest day with what comes next', () => {
  const state = selectTodayState({
    workouts: [
      plan('cancelled', TODAY, 'cancelled'),
      { ...plan('activity', TODAY, 'unplanned'), type: 'activity', assignedWorkoutId: null },
      plan('later', '2026-10-24', 'planned', { title: 'Race pace' }),
      plan('soon', '2026-10-18', 'planned', { title: 'Easy' }),
    ],
    runs: [run('yesterday', '2026-10-14')],
    todayKey: TODAY,
  });
  assert.equal(state.kind, 'rest');
  assert.equal(state.next?.workout.id, 'soon');
  assert.equal(state.next?.text, 'Next: Sun, Easy');
  assert.equal(selectTodayState({ workouts: [], runs: [], todayKey: TODAY }).next, null);
});

test('next up skips done, missed and cancelled workouts and anything before tomorrow', () => {
  const next = pickNextUp([
    plan('done-ahead', '2026-10-16', 'completed'),
    plan('cancelled', '2026-10-16', 'cancelled'),
    plan('today', TODAY, 'planned'),
    plan('legacy', '2026-10-19', null),
    plan('mon', '2026-10-19T00:00:00', 'planned', { title: '' }),
  ], TODAY);
  assert.equal(next?.workout.id, 'legacy');
  assert.equal(next?.dayLabel, 'Mon');
  assert.equal(pickNextUp([plan('done-ahead', '2026-10-16', 'completed')], TODAY), null);
});

test('Home leads with the Today card and drops the old next-workout and last-activity cards', async () => {
  const { readFileSync } = await import('node:fs');
  const { resolve } = await import('node:path');
  const home = readFileSync(resolve(import.meta.dirname, '../screens/Home.tsx'), 'utf8');
  const card = readFileSync(resolve(import.meta.dirname, '../components/home/TodayCard.tsx'), 'utf8');

  assert.match(home, /selectTodayState\(\{ workouts: athleteWorkouts, runs: recentRuns \?\? \[\], todayKey \}\)/);
  assert.match(home, /resolveDeliveryStatusUi\(todayWorkoutDetail, \{ audience: 'athlete' \}\)/);
  assert.ok(home.indexOf('<TodayCard') < home.indexOf('<ThisWeekCard'), 'Today comes before This week');
  assert.ok(home.indexOf('<ThisWeekCard') < home.indexOf('data-testid="home-insight"'), 'the insight follows the week');
  assert.ok(home.indexOf('data-testid="home-insight"') < home.indexOf('data-testid="feedback-prompt"'));
  assert.ok(home.indexOf('data-testid="feedback-prompt"') < home.indexOf('recent-workouts-heading'));
  assert.ok(home.indexOf('recent-workouts-heading') < home.indexOf('<GoalRecordsRow'), 'Goal & records sits at the bottom');
  assert.match(home, /RECENT_RUNS_ON_HOME = 3/);
  assert.doesNotMatch(home, /pickNextWorkout|Next planned workout|aria-label="Quick views"/);
  assert.match(card, /t\('Open workout'\)/);
  assert.match(card, /'Rest day'/);
  assert.match(card, /t\('Done'\)\}\s*<Check/);
});
