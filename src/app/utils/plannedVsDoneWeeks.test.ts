import assert from 'node:assert/strict';
import test from 'node:test';
import type { PlanVsActualWeekResponse } from '../api/planning-contracts';
import { buildPlannedVsDoneWeeks, describePlannedVsDoneWeek, summarizePlannedVsDone } from './plannedVsDoneWeeks.ts';

const week = (weekStart: string, plannedKm: number, doneKm: number, targetKm: number | null = null, isCurrentWeek = false) =>
  ({ weekStart, isCurrentWeek, plannedKm, doneKm, plannedMinutes: 0, doneMinutes: 0, plannedCount: 0, doneCount: 0, targetKm }) as PlanVsActualWeekResponse;

test('scales bars to the tallest value and marks the current and empty weeks', () => {
  const weeks = buildPlannedVsDoneWeeks([week('2026-10-04', 40, 30, 45), week('2026-10-11', 0, 0), week('2026-10-18', 20, 0.4, null, true)]);
  assert.equal(weeks[0].plannedHeight, 100);
  assert.equal(weeks[0].doneHeight, 75);
  assert.equal(weeks[0].targetKm, 45);
  assert.equal(weeks[0].percent, 75);
  assert.equal(weeks[1].empty, true);
  assert.equal(weeks[1].percent, null);
  // A small value stays visible.
  assert.equal(weeks[2].doneHeight, 4);
  assert.equal(weeks[2].isCurrentWeek, true);
  assert.deepEqual(buildPlannedVsDoneWeeks(null), []);
});

test('summarizes done over planned', () => {
  const weeks = buildPlannedVsDoneWeeks([week('2026-10-04', 40, 30), week('2026-10-11', 40, 50)]);
  assert.deepEqual(summarizePlannedVsDone(weeks), { plannedKm: 80, doneKm: 80, percent: 100 });
  assert.equal(summarizePlannedVsDone([]).percent, null);
});

test('the tapped week line: planned, done and the percent; the current week says so far', () => {
  const weeks = buildPlannedVsDoneWeeks([week('2026-10-04', 40, 36), week('2026-10-11', 0, 6), week('2026-10-18', 20, 5, null, true)]);
  assert.equal(describePlannedVsDoneWeek(weeks[0]), 'Week of Oct 4: planned 40, done 36 · 90%');
  assert.equal(describePlannedVsDoneWeek(weeks[1]), 'Week of Oct 11: planned 0, done 6');
  assert.equal(describePlannedVsDoneWeek(weeks[2]), 'This week so far: planned 20, done 5 · 25%');
});
