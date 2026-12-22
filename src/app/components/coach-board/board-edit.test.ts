import assert from 'node:assert/strict';
import test from 'node:test';
import type { WorkoutStep } from '../../api/planning-contracts.ts';
import { stepsToBlocks } from '../planning/workout-blocks.ts';
import { boardEditPatch } from './board-edit.ts';

// Amit's workout of 2026-12-23 as saved after the edit (production, read 2026-12-22).
const AMIT_STEPS = [
  { stepType: 'warmup', durationKind: 'time', durationValue: 15, durationUnit: 'minutes', targetKind: 'vdot_easy', plannedNotes: 'vdot_easy', children: [] },
  { stepType: 'repeat', durationKind: 'repeat', durationValue: null, durationUnit: 'repeat', repeatCount: 3, targetKind: 'free_text', plannedNotes: '', children: [
    { stepType: 'run', durationKind: 'distance', durationValue: 100, durationUnit: 'meters', targetKind: 'vdot_repetition', plannedNotes: 'vdot_repetition', children: [] },
    { stepType: 'recover', durationKind: 'time', durationValue: 1, durationUnit: 'minutes', targetKind: 'empty', plannedNotes: '', children: [] },
  ] },
  { stepType: 'repeat', durationKind: 'repeat', durationValue: null, durationUnit: 'repeat', repeatCount: 3, targetKind: 'free_text', plannedNotes: '', children: [
    { stepType: 'run', durationKind: 'distance', durationValue: 3, durationUnit: 'km', targetKind: 'vdot_10k', plannedNotes: 'vdot_10k', children: [] },
    { stepType: 'rest', durationKind: 'time', durationValue: 90, durationUnit: 'seconds', targetKind: 'empty', plannedNotes: '', children: [] },
  ] },
  { stepType: 'cooldown', durationKind: 'time', durationValue: 5, durationUnit: 'minutes', targetKind: 'vdot_easy', plannedNotes: 'vdot_easy', children: [] },
] as unknown as WorkoutStep[];

test('עריכה from the board card writes the description from the edited steps, never the old text (owner 2026-12-22)', () => {
  const blocks = stepsToBlocks(AMIT_STEPS);
  assert.ok(blocks, 'the steps read as blocks');
  const patch = boardEditPatch({ name: 'TMPO·5×(3K@HM+1mS)', workoutType: 'tempo' }, blocks);
  assert.ok(patch.description, 'a description is written');
  // The text of the library workout the edit replaced (5 × 3K at half-marathon pace) is gone.
  assert.doesNotMatch(patch.description!, /5 repeats/);
  assert.doesNotMatch(patch.description!, /half marathon/i);
  assert.match(patch.description!, /3 repeats of 3 km at 10K pace/);
  assert.match(patch.description!, /a minute and a half standing/);
});
