import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateSmartWorkoutTotals } from './workout-step-utils.ts';

const step = (plannedNotes: string, durationValue = 1) => ({ stepKey: plannedNotes, stepType: 'run', advancementType: 'automatic' as const, durationKind: 'distance' as const, durationValue, durationUnit: 'km', plannedNotes, repeatCount: null, children: [] });

test('effort estimates anchor to base pace and Walk uses fixed ten-minute pace', () => {
  const totals = calculateSmartWorkoutTotals([step('Easy'), step('Medium'), step('Fast'), step('Walk')], { base10kPaceSeconds: 300 });
  assert.equal(totals.totalSeconds, 1410);
  assert.equal(totals.totalMeters, 4000);
});

test('missing base pace leaves pace efforts unresolved but still estimates Walk', () => {
  const totals = calculateSmartWorkoutTotals([step('Easy'), step('Walk')]);
  assert.equal(totals.totalSeconds, 600);
  assert.equal(totals.partial, true);
  assert.equal(totals.requiresAthleteContext, true);
});

test('explicit pace overrides effort and repeats multiply the result', () => {
  const totals = calculateSmartWorkoutTotals([{ ...step('5:00', 1), stepType: 'repeat', repeatCount: 3, children: [step('5:00', 1)] }], { base10kPaceSeconds: 300 });
  assert.equal(totals.totalSeconds, 900);
});
