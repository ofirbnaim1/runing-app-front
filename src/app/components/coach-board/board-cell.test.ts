import assert from 'node:assert/strict';
import test from 'node:test';
import type { WorkoutStep } from '../../api/planning-contracts.ts';
import { cellSummary, mainBlockOf } from './board-cell.ts';

const step = (over: Partial<WorkoutStep>): WorkoutStep => ({
  stepOrder: 1, stepType: 'run', durationKind: 'distance', durationValue: 1, durationUnit: 'km', plannedNotes: '', ...over,
} as WorkoutStep);

test('cell B: the main block without the type prefix and the total', () => {
  assert.equal(mainBlockOf('INTV·5×(1.5K+90s)@10K·~12.5KM'), '5×(1.5K+90s)@10K');
  assert.equal(mainBlockOf('THRS·3×(10m+2m)'), '3×(10m+2m)');
  assert.equal(mainBlockOf('Easy run'), 'Easy run');
  assert.equal(mainBlockOf(null), '');
});

test('cell B: an easy run has an easy edge, no pace without the athlete paces, and falls back to the estimate', () => {
  const summary = cellSummary({ steps: [step({ durationValue: 8, plannedNotes: '' })], code: 'EASY·8K', pace: null, estimatedMeters: 8000 });
  assert.equal(summary.block, '8K');
  assert.equal(summary.mainPace, null);
  assert.equal(summary.meters, 8000);
  assert.notEqual(summary.edge, 'hard');
});
