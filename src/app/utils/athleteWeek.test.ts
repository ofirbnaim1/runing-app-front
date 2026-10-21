import assert from 'node:assert/strict';
import test from 'node:test';
import type { AthleteWorkoutListItemDto, WorkoutSummaryListItemDto } from '../api/contracts';
import {
  addDaysToKey,
  buildAthleteWeek,
  buildWeekGoal,
  buildWeekHeadline,
  formatGoalCountdown,
  formatWeekTitle,
  pickAnchorDay,
  plannedIdsForDetails,
  readWeekParam,
  typeAccentVar,
  weekDayKeys,
  weekOffset,
  weekStartKey,
} from './athleteWeek.ts';

// 2026-10-16 is a Friday; its Israeli week runs Sunday 2026-10-11 to Saturday 2026-10-17.
const TODAY = '2026-10-16';
const START = '2026-10-11';

function plan(over: Partial<AthleteWorkoutListItemDto>): AthleteWorkoutListItemDto {
  return {
    id: 'p1', type: 'planned', status: 'scheduled', title: 'Easy', scheduledDate: '2026-10-12', completedAt: null,
    activityId: null, assignedWorkoutId: 'a1', plannedWorkoutKey: 'k1', distanceMeters: 8000, durationSeconds: 2700,
    targetSummary: '', source: 'coach', comparisonAvailable: false, executionStatus: 'planned', ...over,
  } as AthleteWorkoutListItemDto;
}

function run(over: Partial<WorkoutSummaryListItemDto>): WorkoutSummaryListItemDto {
  return {
    activityId: 'r1', workoutName: 'Morning run', sport: 'running', date: '2026-10-12', activityDate: '2026-10-12', totalTime: '00:45:00',
    totalTimeSeconds: 2700, totalDistanceKm: 8.2, avgHr: 150, avgPace: '5:29', localDate: '2026-10-12', ...over,
  } as WorkoutSummaryListItemDto;
}

test('the week starts on Sunday and has seven days', () => {
  assert.equal(weekStartKey('2026-10-16'), START);
  assert.equal(weekStartKey('2026-10-11'), START);
  assert.equal(weekStartKey('2026-10-17'), START);
  assert.equal(weekStartKey('2026-10-18'), '2026-10-18');
  assert.deepEqual(weekDayKeys(START), ['2026-10-11', '2026-10-12', '2026-10-13', '2026-10-14', '2026-10-15', '2026-10-16', '2026-10-17']);
  assert.equal(addDaysToKey('2026-10-31', 1), '2026-11-01');
  assert.equal(weekStartKey('garbage'), '');
});

test('the ?week param falls back to the current week', () => {
  assert.equal(readWeekParam(null, TODAY), START);
  assert.equal(readWeekParam('nope', TODAY), START);
  assert.equal(readWeekParam('2026-10-21', TODAY), '2026-10-18');
  assert.equal(weekOffset('2026-10-18', TODAY), 1);
  assert.equal(weekOffset('2026-10-04', TODAY), -1);
  assert.equal(formatWeekTitle(START, TODAY), 'This week');
  assert.equal(formatWeekTitle('2026-10-18', TODAY), 'Next week');
  assert.equal(formatWeekTitle('2026-10-04', TODAY), 'Last week');
});

test('days carry planned workouts, their run, free runs and rest days', () => {
  const week = buildAthleteWeek({
    weekStart: START,
    todayKey: TODAY,
    planned: [
      plan({ assignedWorkoutId: 'a1', scheduledDate: '2026-10-12', activityId: 'r1', executionStatus: 'completed' }),
      plan({ assignedWorkoutId: 'a2', title: 'Tempo', scheduledDate: '2026-10-14', distanceMeters: 10000, executionStatus: 'missed' }),
      plan({ assignedWorkoutId: 'a3', title: 'Long', scheduledDate: '2026-10-16', distanceMeters: 16000, durationSeconds: 5400, executionStatus: 'planned' }),
      plan({ assignedWorkoutId: 'a4', title: 'Cut', scheduledDate: '2026-10-17', executionStatus: 'cancelled' }),
      plan({ assignedWorkoutId: 'out', scheduledDate: '2026-10-25' }),
    ],
    runs: [
      run({ activityId: 'r1' }),
      run({ activityId: 'free', workoutName: 'Shakeout', localDate: '2026-10-13', date: '2026-10-13', activityDate: '2026-10-13', totalDistanceKm: 3 }),
      run({ activityId: 'bike', sport: 'cycling', localDate: '2026-10-15' }),
    ],
  });

  assert.equal(week.days.length, 7);
  const [sun, mon, tue, wed, thu, fri, sat] = week.days;
  assert.equal(sun.isRest, true);
  assert.equal(mon.entries[0].state, 'done');
  assert.equal(mon.entries[0].actual?.km, 8.2);
  assert.equal(mon.entries[0].actual?.pace, '5:29');
  assert.equal(tue.entries[0].state, 'extra');
  assert.equal(tue.entries[0].assignedWorkoutId, null);
  assert.equal(wed.entries[0].state, 'missed');
  assert.equal(thu.isRest, true, 'a bike ride is not a run');
  assert.equal(fri.isToday, true);
  assert.equal(fri.entries[0].state, 'today');
  assert.equal(sat.entries[0].state, 'cancelled');

  assert.equal(week.totals.sessions, 3, 'cancelled and out-of-week are left out');
  assert.equal(week.totals.doneSessions, 1);
  assert.equal(week.totals.plannedKm, 34);
  assert.equal(week.totals.plannedSeconds, 2700 + 2700 + 5400);
  assert.equal(week.totals.doneKm, 11.2);
  assert.equal(week.hasPlan, true);
  assert.equal(pickAnchorDay(week), TODAY);
  assert.deepEqual(plannedIdsForDetails(week), ['a1', 'a2', 'a3']);
});

test('an unscored item is open in the past, upcoming ahead and done when a run is linked', () => {
  const week = buildAthleteWeek({
    weekStart: START,
    todayKey: TODAY,
    planned: [
      plan({ assignedWorkoutId: 'a1', scheduledDate: '2026-10-12', executionStatus: null }),
      plan({ assignedWorkoutId: 'a2', scheduledDate: '2026-10-17', executionStatus: null }),
      plan({ assignedWorkoutId: 'a3', scheduledDate: '2026-10-13', executionStatus: null, activityId: 'x' }),
    ],
    runs: [],
  });
  assert.equal(week.days[1].entries[0].state, 'open');
  assert.equal(week.days[6].entries[0].state, 'upcoming');
  assert.equal(week.days[2].entries[0].state, 'done');
});

test('a week without a plan is empty; only runs make it "has anything"', () => {
  const empty = buildAthleteWeek({ weekStart: START, todayKey: TODAY, planned: [], runs: [] });
  assert.equal(empty.hasPlan, false);
  assert.equal(empty.hasAnything, false);
  assert.ok(empty.days.every((day) => day.isRest));
  assert.equal(pickAnchorDay(buildAthleteWeek({ weekStart: '2026-10-18', todayKey: TODAY, planned: [], runs: [] })), null);

  const runsOnly = buildAthleteWeek({ weekStart: START, todayKey: TODAY, planned: [], runs: [run({})] });
  assert.equal(runsOnly.hasPlan, false);
  assert.equal(runsOnly.hasAnything, true);
  assert.equal(buildWeekHeadline(runsOnly, 0), 'Nothing planned yet');
});

test('the headline follows progress and the week offset', () => {
  const base = { hasPlan: true };
  assert.equal(buildWeekHeadline({ ...base, totals: { sessions: 4, doneSessions: 0 } as never }, 0), '4 workouts are waiting for you');
  assert.equal(buildWeekHeadline({ ...base, totals: { sessions: 1, doneSessions: 0 } as never }, 0), '1 workout is waiting for you');
  assert.equal(buildWeekHeadline({ ...base, totals: { sessions: 4, doneSessions: 2 } as never }, 0), '2 of 4 workouts done');
  assert.equal(buildWeekHeadline({ ...base, totals: { sessions: 4, doneSessions: 4 } as never }, 0), 'You finished the whole week. Well done!');
  assert.equal(buildWeekHeadline({ ...base, totals: { sessions: 4, doneSessions: 0 } as never }, 1), 'A look at the week ahead');
  assert.equal(buildWeekHeadline({ ...base, totals: { sessions: 4, doneSessions: 3 } as never }, -1), '3 of 4 workouts done');
});

test('the goal countdown only shows for a goal that is still ahead', () => {
  assert.equal(buildWeekGoal('Berlin', '', TODAY), null);
  assert.equal(buildWeekGoal('Berlin', '2026-10-01', TODAY), null);
  assert.deepEqual(buildWeekGoal(' Berlin ', '2026-11-15', TODAY), { name: 'Berlin', days: 30 });
  assert.equal(formatGoalCountdown(0), 'Race day is today');
  assert.equal(formatGoalCountdown(1), 'Race day is tomorrow');
  assert.equal(formatGoalCountdown(30), '30 days to go');
});

test('workout types map to colour tokens with a neutral default', () => {
  assert.equal(typeAccentVar('intervals'), 'var(--g-partial)');
  assert.equal(typeAccentVar('long'), 'var(--g-accent)');
  assert.equal(typeAccentVar('race'), 'var(--g-missed)');
  assert.equal(typeAccentVar(undefined), 'var(--g-planned)');
});

test('a second run of a planned day goes on the same card instead of disappearing', () => {
  const week = buildAthleteWeek({
    weekStart: START,
    todayKey: TODAY,
    planned: [plan({ assignedWorkoutId: 'a1', plannedWorkoutKey: 'k1', scheduledDate: '2026-10-12', activityId: 'r1', executionStatus: 'completed' })],
    runs: [
      run({ activityId: 'r2', workoutName: 'Evening jog', totalDistanceKm: 4, plannedWorkoutKey: 'k1' }),
      run({ activityId: 'r1', plannedWorkoutKey: 'k1', assignedWorkoutId: 'a1' }),
    ],
  });
  const monday = week.days[1];
  assert.equal(monday.entries.length, 1);
  assert.equal(monday.entries[0].actual?.activityId, 'r1');
  assert.deepEqual(monday.entries[0].moreRuns.map((item) => item.activityId), ['r2']);
  assert.equal(week.totals.doneKm, 12.2, 'both runs count toward the week');
});

test('an unplanned run on a planned day still gets its own "not planned" card', () => {
  const week = buildAthleteWeek({
    weekStart: START,
    todayKey: TODAY,
    planned: [plan({ assignedWorkoutId: 'a1', scheduledDate: '2026-10-12', activityId: 'r1', executionStatus: 'completed' })],
    runs: [run({ activityId: 'r1' }), run({ activityId: 'r2', totalDistanceKm: 3 })],
  });
  assert.equal(week.days[1].entries.length, 2);
  assert.equal(week.days[1].entries[1].state, 'extra');
});

test('a run on the week row is the whole run with its heart rate, not just the main part', () => {
  const week = buildAthleteWeek({
    weekStart: START, todayKey: TODAY, planned: [],
    runs: [run({ totalDistanceKm: 15, totalTimeSeconds: 4500, actualRunDistanceKm: 7.5, actualRunDurationSeconds: 2100, avgHr: 152.4 })],
  });
  const actual = week.days.flatMap((day) => day.entries).find((entry) => entry.actual)?.actual;
  assert.equal(actual?.km, 15);
  assert.equal(actual?.seconds, 4500);
  assert.equal(actual?.avgHr, 152);
});
