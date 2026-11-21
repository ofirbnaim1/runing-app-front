import assert from 'node:assert/strict';
import test from 'node:test';
import type { WorkoutStep } from '../../api/planning-contracts.ts';
import { workoutMeasure } from './library-groups.ts';
import { buildRail, countLevels, filterRail } from './library-rail-model.ts';

const step = (stepType: string, durationValue: number, durationUnit: string, extra: Partial<WorkoutStep> = {}) =>
  ({ stepType, durationValue, durationUnit, plannedNotes: '', ...extra }) as WorkoutStep;
const run = (value: number, unit: string, notes: string) => step('run', value, unit, { plannedNotes: notes });
const repeat = (count: number, children: WorkoutStep[]) => step('repeat', 0, '', { repeatCount: count, children });
const warm = step('warmup', 20, 'minutes');
const cool = step('cooldown', 10, 'minutes');

test('the main part decides: km or meters is distance, minutes or seconds is time, both is mixed', () => {
  assert.equal(workoutMeasure('easy', [run(10, 'km', 'vdot_easy')]), 'distance');
  assert.equal(workoutMeasure('easy', [run(60, 'minutes', 'vdot_easy')]), 'time');
  // A timed warm-up and cool-down do not turn a distance session into a timed one.
  const reps = repeat(5, [run(1000, 'meters', 'vdot_interval'), step('recovery', 90, 'seconds')]);
  assert.equal(workoutMeasure('intervals', [warm, reps, cool]), 'distance');
  assert.equal(workoutMeasure('tempo', [warm, run(20, 'minutes', 'vdot_threshold'), cool]), 'time');
  assert.equal(workoutMeasure('tempo', [warm, run(3, 'km', 'vdot_threshold'), run(10, 'minutes', 'vdot_marathon'), cool]), 'mixed');
  assert.equal(workoutMeasure('easy', []), null);
});

test('easy-day types go by the easy running, the other types by the fast running', () => {
  // 40′ easy + Strides (with or without a jog back): a timed easy run.
  const strides = repeat(6, [run(100, 'meters', 'vdot_repetition'), step('recovery', 60, 'seconds')]);
  assert.equal(workoutMeasure('easy', [run(40, 'minutes', 'vdot_easy'), strides]), 'time');
  const uphill = repeat(6, [run(100, 'meters', 'vdot_5k'), run(100, 'meters', 'vdot_easy')]);
  assert.equal(workoutMeasure('easy', [run(40, 'minutes', 'vdot_easy'), uphill]), 'time');
  // A long run with 30″ pick-ups inside 880 m of easy running: by distance.
  assert.equal(workoutMeasure('long', [repeat(8, [run(30, 'seconds', 'vdot_10k'), run(880, 'meters', 'vdot_easy')])]), 'distance');
  // 200 m reps with a 1′ jog: a distance session.
  const jogs = repeat(6, [run(200, 'meters', 'vdot_repetition'), run(1, 'minutes', 'vdot_easy')]);
  assert.equal(workoutMeasure('repetitions', [warm, jogs, cool]), 'distance');
});

test('the easy type offers both, and filtering keeps only that kind', () => {
  const easy = buildRail([], []).find((one) => one.type === 'easy');
  assert.ok(easy, 'the easy type is on the rail');
  const measureOf = (row: { kind: string; cell?: { steps: WorkoutStep[] } }) => (row.kind === 'base' ? workoutMeasure('easy', row.cell!.steps) : null);
  const counts = countLevels(easy.groups, measureOf as never);
  assert.ok(counts.get('distance'), 'easy runs by distance exist');
  assert.ok(counts.get('time'), 'easy runs by time exist');
  const left = filterRail(easy.groups, (row) => measureOf(row as never) === 'time').flatMap((group) => [...group.saved, ...group.bases]);
  assert.equal(left.length, counts.get('time'));
  assert.ok(left.every((row) => measureOf(row as never) === 'time'));
});
