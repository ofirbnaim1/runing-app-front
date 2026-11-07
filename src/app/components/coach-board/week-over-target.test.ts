import assert from 'node:assert/strict';
import test from 'node:test';
import type { AutofillResult } from './week-autofill.ts';
import { weekOverTargetKm } from './mobile-board.ts';

// The board's week line (2026-11-07, Amit's week): 3 workouts of 34.2 km were scheduled against a target of 45,
// and a hand-edited LONG of 15 km was still a suggestion. The line read "0/45 · משובץ 34.2" and said nothing
// about the 4.2 km the approval would add over the target.
const week = (extra: Partial<AutofillResult> = {}): AutofillResult => ({
  athleteId: 'a1',
  status: 'ok',
  targetKm: 45,
  plannedQualityKm: 25.9,
  plannedAutofillKm: 0,
  unplannedKm: 8.3,
  qualityCount: 2,
  qualityDoneCount: 0,
  suggestedKm: 15,
  gapKm: 0,
  suggestions: [],
  warnings: [],
  unbalanced: false,
  removableIds: [],
  racePlans: [],
  raceKm: 0,
  extension: null,
  ...extra,
});

test('scheduled + suggested past the target by more than the tolerance is reported', () => {
  assert.equal(weekOverTargetKm(week(), true), 4.2);
});

test('with the suggestions hidden only the scheduled km count', () => {
  assert.equal(weekOverTargetKm(week(), false), 0);
  assert.equal(weekOverTargetKm(week({ plannedAutofillKm: 12, suggestedKm: 0 }), false), 1.2);
});

test('inside the tolerance, under the target, no target, or a proposed one: nothing', () => {
  assert.equal(weekOverTargetKm(week({ suggestedKm: 11.5 }), true), 0);
  assert.equal(weekOverTargetKm(week({ suggestedKm: 5 }), true), 0);
  assert.equal(weekOverTargetKm(week({ targetKm: null }), true), 0);
  assert.equal(weekOverTargetKm(week({ targetIsProposal: true }), true), 0);
});

test('a race day counts toward the week too', () => {
  assert.equal(weekOverTargetKm(week({ suggestedKm: 0, raceKm: 21.1 }), true), 10.3);
});
