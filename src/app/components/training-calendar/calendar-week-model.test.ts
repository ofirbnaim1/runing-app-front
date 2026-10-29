import assert from 'node:assert/strict';
import test from 'node:test';
import type { AthleteWorkoutListItemDto, WorkoutSummaryListItemDto } from '../../api/contracts';
import { setLang } from '../../i18n/i18n.ts';
import {
  buildRangeWeeks,
  findDay,
  findWeekOfDay,
  formatDayCount,
  formatWeekKm,
  getDayDots,
  getEntryStatus,
  kmText,
  weekProgressFraction,
} from './calendar-week-model.ts';

// 2026-10-15 is a Thursday; its week runs Sunday 2026-10-11 to Saturday 2026-10-17.
const TODAY = '2026-10-15';

function plan(over: Partial<AthleteWorkoutListItemDto>): AthleteWorkoutListItemDto {
  return {
    id: 'p1', type: 'planned', status: 'scheduled', title: 'Intervals', scheduledDate: '2026-10-15', completedAt: null,
    activityId: null, assignedWorkoutId: 'a1', plannedWorkoutKey: 'k1', distanceMeters: 10000, durationSeconds: 3000,
    targetSummary: '', source: 'coach', comparisonAvailable: false, executionStatus: 'planned', ...over,
  } as AthleteWorkoutListItemDto;
}

function run(over: Partial<WorkoutSummaryListItemDto>): WorkoutSummaryListItemDto {
  return {
    activityId: 'r1', workoutName: 'Evening run', sport: 'running', date: '2026-10-15', activityDate: '2026-10-15', totalTime: '00:23:10',
    totalTimeSeconds: 1390, totalDistanceKm: 4.1, avgHr: 150, avgPace: '5:39', localDate: '2026-10-15', ...over,
  } as WorkoutSummaryListItemDto;
}

const planned = [
  plan({}),
  plan({ id: 'p2', assignedWorkoutId: 'a2', plannedWorkoutKey: 'k2', scheduledDate: '2026-10-13', title: 'Easy', distanceMeters: 8000, executionStatus: 'completed', activityId: 'r2' }),
];
const runs = [run({}), run({ activityId: 'r2', workoutName: 'Easy', date: '2026-10-13', activityDate: '2026-10-13', localDate: '2026-10-13', totalDistanceKm: 8.4 })];

test('an entry status is one of the five app statuses (a past plan without a run reads "missed")', () => {
  assert.equal(getEntryStatus({ state: 'done', assignedWorkoutId: 'a' }), 'completed');
  assert.equal(getEntryStatus({ state: 'partial', assignedWorkoutId: 'a' }), 'completed');
  assert.equal(getEntryStatus({ state: 'open', assignedWorkoutId: 'a' }), 'missed');
  assert.equal(getEntryStatus({ state: 'today', assignedWorkoutId: 'a' }), 'planned');
  assert.equal(getEntryStatus({ state: 'upcoming', assignedWorkoutId: 'a' }), 'planned');
  assert.equal(getEntryStatus({ state: 'extra', assignedWorkoutId: null }), 'unplanned');
});

test('the week view and the month view read the same week: dots per workout, outline = planned, filled = done', () => {
  const weeks = buildRangeWeeks({ rangeStart: '2026-10-11', rangeEnd: '2026-10-17', todayKey: TODAY, planned, runs });
  assert.equal(weeks.length, 1);
  const thursday = findDay(weeks, '2026-10-15');
  assert.ok(thursday);
  // The planned intervals (still to do today) and the evening run nobody planned.
  assert.deepEqual(getDayDots(thursday).map((dot) => [dot.status, dot.filled]), [['planned', false], ['unplanned', true]]);
  const tuesday = findDay(weeks, '2026-10-13');
  assert.deepEqual(getDayDots(tuesday!).map((dot) => [dot.status, dot.filled]), [['completed', true]]);
  assert.equal(findWeekOfDay(weeks, '2026-10-17'), weeks[0]);
  assert.equal(findWeekOfDay(weeks, '2026-10-18'), undefined);
});

test('a month range is built week by week, Sunday first', () => {
  const weeks = buildRangeWeeks({ rangeStart: '2026-09-27', rangeEnd: '2026-10-31', todayKey: TODAY, planned, runs });
  assert.equal(weeks.length, 5);
  assert.deepEqual(weeks.map((week) => week.weekStart), ['2026-09-27', '2026-10-04', '2026-10-11', '2026-10-18', '2026-10-25']);
});

test('the week summary reads "done of planned km", whole numbers without .0', () => {
  setLang('he');
  try {
    assert.equal(formatWeekKm({ doneKm: 21, plannedKm: 48 }), '21 מתוך 48 ק"מ');
    assert.equal(formatWeekKm({ doneKm: 27.46, plannedKm: 44 }), '27.5 מתוך 44 ק"מ');
    assert.equal(formatWeekKm({ doneKm: 12, plannedKm: 0 }), '12 ק"מ');
    assert.equal(formatWeekKm({ doneKm: 0, plannedKm: 0 }), '');
  } finally {
    setLang('en');
  }
  assert.equal(kmText(21), '21');
  assert.equal(kmText(9.64), '9.6');
});

test('a day with several workouts says "2 אימונים", a single one says nothing', () => {
  setLang('he');
  try {
    assert.equal(formatDayCount(2), '2 אימונים');
    assert.equal(formatDayCount(3), '3 אימונים');
    assert.equal(formatDayCount(1), '');
    assert.equal(formatDayCount(0), '');
  } finally {
    setLang('en');
  }
});

test('week progress is a share of the planned km, capped at one', () => {
  assert.equal(weekProgressFraction({ doneKm: 24, plannedKm: 48 }), 0.5);
  assert.equal(weekProgressFraction({ doneKm: 60, plannedKm: 48 }), 1);
  assert.equal(weekProgressFraction({ doneKm: 5, plannedKm: 0 }), 0);
});
