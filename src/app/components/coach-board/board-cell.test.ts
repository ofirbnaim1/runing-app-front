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

test('cell B: a race in segments shows the average pace, not the first segment (HM 10K@4:43 + 8K@4:36 + 3.4K@4:25 = 4:38)', () => {
  const steps = [
    step({ stepKey: 'step-1', durationValue: 10, plannedNotes: '4:43' }),
    step({ stepKey: 'step-2', durationValue: 8, plannedNotes: '4:36' }),
    step({ stepKey: 'step-3', durationValue: 3.4, plannedNotes: '4:25' }),
  ];
  const summary = cellSummary({ steps, code: 'RACE · HM · 1:38:59', pace: null });
  assert.equal(summary.mainPace, Math.round(((10 * 283 + 8 * 276 + 3.4 * 265) / 21.4)));
  assert.equal(summary.meters, 21400);
});
