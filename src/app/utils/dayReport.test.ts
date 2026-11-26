import assert from 'node:assert/strict';
import test from 'node:test';
import type { CoachDayAthlete } from '../api/day-report-contracts';
import {
  buildDayPath,
  countDayFilters,
  describeDayHeadline,
  describePlannedFor,
  filterDayRows,
  formatDeviation,
  getCompletionPercent,
  getDeviationTone,
  isEveningSummary,
  normalizeDayParam,
  shiftDay,
  sortDayRows,
  summarizeTodayFromUpcoming,
  toExecutionStatus,
} from './dayReport.ts';

function row(partial: Partial<CoachDayAthlete> & { athleteId: string }): CoachDayAthlete {
  return {
    displayName: partial.athleteId,
    email: `${partial.athleteId}@example.com`,
    groupId: null,
    groupName: null,
    groupIds: [],
    status: 'completed',
    hasKeySession: false,
    plannedKm: 10,
    plannedDurationSeconds: 3000,
    actualKm: 10,
    actualDurationSeconds: 3000,
    distanceDeviationPercent: 0,
    durationDeviationPercent: 0,
    complianceScore: null,
    painReported: false,
    maxRpe: null,
    flags: [],
    workouts: [],
    unplannedRuns: [],
    ...partial,
  };
}

test('deviation tone: within 10% green, 10-25% amber, beyond red, missed always red', () => {
  assert.equal(getDeviationTone(0), 'good');
  assert.equal(getDeviationTone(10), 'good');
  assert.equal(getDeviationTone(-10), 'good');
  assert.equal(getDeviationTone(10.1), 'partial');
  assert.equal(getDeviationTone(-25), 'partial');
  assert.equal(getDeviationTone(25.1), 'bad');
  assert.equal(getDeviationTone(-60), 'bad');
  assert.equal(getDeviationTone(0, 'missed'), 'bad');
  assert.equal(getDeviationTone(null), 'neutral');
  assert.equal(getDeviationTone(Number.NaN), 'neutral');
});

test('formatDeviation signs the rounded percent and is empty without a number', () => {
  assert.equal(formatDeviation(12.4), '+12%');
  assert.equal(formatDeviation(-8.6), '−9%');
  assert.equal(formatDeviation(0.2), '0%');
  assert.equal(formatDeviation(null), '');
});

test('filters by status, flagged and group; counts follow the group', () => {
  const rows = [
    row({ athleteId: 'a', status: 'completed', groupIds: ['g1'] }),
    row({ athleteId: 'b', status: 'missed', groupIds: ['g1'], flags: ['missed_key_session'] }),
    row({ athleteId: 'c', status: 'partial', groupIds: ['g2'], flags: ['pain'] }),
    row({ athleteId: 'd', status: 'pending', groupIds: [] }),
    row({ athleteId: 'e', status: 'rest', groupIds: ['g2'] }),
  ];
  assert.deepEqual(filterDayRows(rows, 'all').map((r) => r.athleteId), ['a', 'b', 'c', 'd', 'e']);
  assert.deepEqual(filterDayRows(rows, 'missed').map((r) => r.athleteId), ['b']);
  assert.deepEqual(filterDayRows(rows, 'flagged').map((r) => r.athleteId), ['b', 'c']);
  assert.deepEqual(filterDayRows(rows, 'all', 'g2').map((r) => r.athleteId), ['c', 'e']);
  assert.deepEqual(filterDayRows(rows, 'flagged', 'g2').map((r) => r.athleteId), ['c']);
  assert.deepEqual(countDayFilters(rows), { all: 5, completed: 2, missed: 1, pending: 1, flagged: 2 });
  assert.deepEqual(countDayFilters(rows, 'g1'), { all: 2, completed: 1, missed: 1, pending: 0, flagged: 1 });
});

test('sort by status puts misses first; by deviation puts missed, then the biggest miss; never mutates', () => {
  const rows = [
    row({ athleteId: 'ok', status: 'completed', distanceDeviationPercent: 2 }),
    row({ athleteId: 'over', status: 'completed', distanceDeviationPercent: 30 }),
    row({ athleteId: 'under', status: 'partial', distanceDeviationPercent: -45 }),
    row({ athleteId: 'miss', status: 'missed', distanceDeviationPercent: null }),
    row({ athleteId: 'wait', status: 'pending', distanceDeviationPercent: null }),
  ];
  const snapshot = rows.map((r) => r.athleteId);
  assert.deepEqual(sortDayRows(rows, 'status').map((r) => r.athleteId), ['miss', 'under', 'wait', 'ok', 'over']);
  assert.deepEqual(sortDayRows(rows, 'deviation').map((r) => r.athleteId), ['miss', 'under', 'over', 'ok', 'wait']);
  assert.deepEqual(sortDayRows(rows, 'name').map((r) => r.athleteId), ['miss', 'ok', 'over', 'under', 'wait']);
  assert.deepEqual(rows.map((r) => r.athleteId), snapshot);
});

test('day status maps to the shared execution statuses; rest has none', () => {
  assert.equal(toExecutionStatus('completed'), 'completed');
  assert.equal(toExecutionStatus('pending'), 'planned');
  assert.equal(toExecutionStatus('missed'), 'missed');
  assert.equal(toExecutionStatus('rest'), null);
});

test('date param: valid ISO days only, else today; today has no query string', () => {
  assert.equal(normalizeDayParam('2026-10-12', '2026-10-14'), '2026-10-12');
  assert.equal(normalizeDayParam('2026-02-30', '2026-10-14'), '2026-10-14');
  assert.equal(normalizeDayParam('12/10/2026', '2026-10-14'), '2026-10-14');
  assert.equal(normalizeDayParam(null, '2026-10-14'), '2026-10-14');
  assert.equal(buildDayPath('2026-10-14', '2026-10-14'), '/planning?tab=day');
  assert.equal(buildDayPath('2026-10-13', '2026-10-14'), '/planning?tab=day&date=2026-10-13');
  assert.equal(shiftDay('2026-10-31', 1), '2026-11-01');
  assert.equal(shiftDay('2026-01-01', -1), '2025-12-31');
});

test('evening framing: only today, from 19:00 local', () => {
  assert.equal(isEveningSummary(true, new Date(2026, 9, 14, 18, 59)), false);
  assert.equal(isEveningSummary(true, new Date(2026, 9, 14, 19, 0)), true);
  assert.equal(isEveningSummary(true, new Date(2026, 9, 14, 23, 30)), true);
  assert.equal(isEveningSummary(false, new Date(2026, 9, 14, 21, 0)), false);
});

const summary = {
  athleteCount: 10,
  athletesPlanned: 10,
  completed: 6,
  partial: 2,
  missed: 1,
  pending: 1,
  rest: 0,
  restWithRun: 0,
  workoutsPlanned: 10,
  workoutsDone: 8,
  unplannedRunCount: 0,
  flaggedCount: 0,
  completionRate: 0.889,
  plannedKm: 90,
  actualKm: 80,
  unplannedKm: 0,
  distanceDeviationPercent: -3,
  avgComplianceScore: 0.82,
};

test('headline reads the verdict of the day', () => {
  assert.equal(describeDayHeadline(summary, false), '8 of 10 athletes did their workout');
  assert.equal(describeDayHeadline({ ...summary, athletesPlanned: 0 }, false), 'Nobody has a workout this day.');
  assert.equal(describeDayHeadline({ ...summary, athleteCount: 0, athletesPlanned: 0 }, false), 'No athletes in the club yet.');
  assert.equal(describeDayHeadline({ ...summary, completed: 0, partial: 0, missed: 0, pending: 10 }, false), 'Waiting on 10 athletes');
  assert.equal(describeDayHeadline(summary, true), '10 athletes have a workout planned');
  assert.equal(getCompletionPercent(summary), 89);
  assert.equal(getCompletionPercent({ ...summary, completionRate: null }), null);
});

test('hub teaser counts today only, skips cancelled and treats unknown as pending', () => {
  const upcoming = [
    { date: '2026-10-14', items: [
      { executionStatus: 'completed' }, { executionStatus: 'partial' }, { executionStatus: 'missed' },
      { executionStatus: 'planned' }, { executionStatus: 'cancelled' }, {},
    ] },
    { date: '2026-10-15', items: [{ executionStatus: 'planned' }] },
  ];
  assert.deepEqual(summarizeTodayFromUpcoming(upcoming, '2026-10-14'), { total: 5, done: 1, partial: 1, missed: 1, pending: 2 });
  assert.deepEqual(summarizeTodayFromUpcoming(null, '2026-10-14'), { total: 0, done: 0, partial: 0, missed: 0, pending: 0 });
});

import { isRunUnseen, isWorkoutUnseen, markRowsSeen } from './dayReport.ts';

test('a dot shows only for a run that is explicitly unseen; a missing flag shows nothing', () => {
  const base = { activityId: 'a1', actualDistanceKm: 5 };
  assert.equal(isWorkoutUnseen({ ...base, coachSeen: false }), true);
  assert.equal(isWorkoutUnseen({ ...base, coachSeen: true }), false);
  assert.equal(isWorkoutUnseen({ ...base }), false);
  assert.equal(isWorkoutUnseen({ activityId: null, actualDistanceKm: null, coachSeen: false }), false);
  assert.equal(isWorkoutUnseen({ activityId: 'a1', actualDistanceKm: null, coachSeen: false }), false);
  assert.equal(isRunUnseen({ coachSeen: false }), true);
  assert.equal(isRunUnseen({}), false);
});

test('markRowsSeen clears only the opened workout and recounts', () => {
  const rows = [{
    athleteId: 'x', unseenCompletedCount: 2,
    workouts: [{ assignedWorkoutId: 'w1', activityId: 'a1', actualDistanceKm: 5, coachSeen: false }],
    unplannedRuns: [{ activityId: 'r1', coachSeen: false }],
  }] as unknown as CoachDayAthlete[];
  const next = markRowsSeen(rows, 'x', { kind: 'assignment', id: 'w1' });
  assert.equal(next[0].workouts[0].coachSeen, true);
  assert.equal(next[0].unplannedRuns[0].coachSeen, false);
  assert.equal(next[0].unseenCompletedCount, 1);
  assert.equal(rows[0].workouts[0].coachSeen, false);
  const after = markRowsSeen(next, 'x', { kind: 'activity', id: 'r1' });
  assert.equal(after[0].unseenCompletedCount, 0);
});

// Regression 2026-11-26: a run done today against yesterday's plan was missing from the coach "Today".
test('describePlannedFor names the planned day only for a workout run on another day', () => {
  assert.match(describePlannedFor({ plannedForDate: '2026-11-25' }) ?? '', /25\.11/);
  assert.match(describePlannedFor({ plannedForDate: '2026-01-05' }) ?? '', /5\.1(?!\d)/);
  assert.equal(describePlannedFor({ plannedForDate: null }), null);
  assert.equal(describePlannedFor({}), null);
});
