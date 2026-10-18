import assert from 'node:assert/strict';
import test from 'node:test';
import type { AthleteWeeklySummaryResponse } from '../api/planning-contracts';
import { buildPlannedVsDoneWeeks, listWeekStarts, summarizePlannedVsDone } from './plannedVsDoneWeeks.ts';

const summary = (weekStart: string, plannedDistanceKm: number | null, distanceKm: number, targetKm: number | null = null) =>
  ({ weekStart, days: [], plannedDistanceKm, distanceKm, targetKm }) as AthleteWeeklySummaryResponse;

test('lists twelve Sundays ending with the current week, oldest first', () => {
  const weeks = listWeekStarts('2026-10-21');
  assert.equal(weeks.length, 12);
  assert.equal(weeks[11], '2026-10-18');
  assert.equal(weeks[10], '2026-10-11');
  assert.equal(weeks[0], '2026-08-02');
});

test('scales bars to the tallest value and marks the current and empty weeks', () => {
  const starts = ['2026-10-04', '2026-10-11', '2026-10-18'];
  const weeks = buildPlannedVsDoneWeeks(starts, {
    '2026-10-04': summary('2026-10-04', 40, 30, 45),
    '2026-10-11': summary('2026-10-11', null, 0),
  }, '2026-10-20');
  assert.equal(weeks[0].plannedHeight, 100);
  assert.equal(weeks[0].doneHeight, 75);
  assert.equal(weeks[0].targetKm, 45);
  assert.equal(weeks[1].empty, true);
  assert.equal(weeks[2].plannedKm, null);
  assert.equal(weeks[2].isCurrentWeek, true);
});

test('summarizes done over planned', () => {
  const weeks = buildPlannedVsDoneWeeks(['2026-10-04', '2026-10-11'], {
    '2026-10-04': summary('2026-10-04', 40, 30),
    '2026-10-11': summary('2026-10-11', 40, 50),
  }, '2026-10-20');
  assert.deepEqual(summarizePlannedVsDone(weeks), { plannedKm: 80, doneKm: 80, percent: 100 });
  assert.equal(summarizePlannedVsDone([]).percent, null);
});
