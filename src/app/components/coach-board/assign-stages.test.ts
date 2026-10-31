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

test('a sequence repeat shows every run of it, and its rest closes the last one', () => {
  const km2 = (notes: string) => ({ stepType: 'run', durationKind: 'distance', durationValue: 2, durationUnit: 'km', plannedNotes: notes } as WorkoutStep);
  const seq = { stepType: 'repeat', repeatCount: 3, children: [km2('vdot_marathon'), km2('vdot_half'), km2('vdot_threshold'), { ...run(180, ''), stepType: 'recovery' }] } as WorkoutStep;
  const sets = mainSets([warm, seq, cool]);
  assert.deepEqual(sets.map((set) => [set.reps, set.anchor, Boolean(set.rest)]), [[3, 'M', false], [3, 'HM', false], [3, 'T', true]]);
});
