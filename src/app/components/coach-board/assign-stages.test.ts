import test from 'node:test';
import assert from 'node:assert/strict';
import type { WorkoutStep } from '../../api/planning-contracts.ts';
import { isEasyRun, isStageSequence, mainSets } from './assign-flow.ts';

const run = (seconds: number, notes: string): WorkoutStep => ({ stepType: 'run', durationType: 'time', durationValue: seconds, plannedNotes: notes } as WorkoutStep);
const warm = { ...run(1200, 'vdot_easy'), stepType: 'warmup' } as WorkoutStep;
const cool = { ...run(600, 'vdot_easy'), stepType: 'cooldown' } as WorkoutStep;

test('a progression\'s single runs in a row are stages, and the easy one reads as easy', () => {
  const sets = mainSets([warm, run(900, 'vdot_easy'), run(720, 'vdot_marathon'), run(600, 'vdot_threshold'), cool]);
  assert.equal(sets.length, 3);
  assert.equal(isStageSequence(sets), true);
  assert.equal(isEasyRun(sets[0].work), true);
  assert.equal(isEasyRun(sets[1].work), false);
});

test('repeats with rest are sets, not stages', () => {
  const rep = (count: number) => ({ stepType: 'repeat', repeatCount: count, children: [run(180, 'vdot_interval'), { ...run(120, ''), stepType: 'recover' }] } as WorkoutStep);
  assert.equal(isStageSequence(mainSets([warm, rep(4), rep(3), cool])), false);
});
