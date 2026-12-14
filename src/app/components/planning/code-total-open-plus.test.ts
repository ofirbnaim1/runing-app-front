import assert from 'node:assert/strict';
import test from 'node:test';
import { anchorTarget, blocksCode, blocksToSteps, EASY, meters, NO_REST, type WorkoutBlock } from './workout-blocks.ts';
import { liveWorkoutCode } from './workout-code.ts';
import { splitCodeTotal } from './workout-code-reading.ts';

const jog400 = { kind: 'jog' as const, length: meters(400) };
const work = (reps: number, anchor: 'T' | '10K', offset = 0): WorkoutBlock =>
  ({ kind: 'work', reps, length: meters(1600), target: anchorTarget(anchor, offset), rest: jog400, sets: 1, setRest: NO_REST });
const open = { kind: 'open' as const };
const blocks = (warmLength: unknown, coolLength: unknown): WorkoutBlock[] => [
  { kind: 'warmup', length: warmLength, target: EASY, strides: false } as WorkoutBlock,
  work(2, 'T'), work(4, 'T', -5), work(4, '10K', 5),
  { kind: 'cooldown', length: coolLength, target: EASY } as WorkoutBlock,
];

// 2026-12-13 (owner): a warm-up or cool-down ended with the lap button runs longer than the total, so the total says "+".
test('a step ended with the lap button writes + after the total', () => {
  assert.equal(blocksCode('intervals', blocks(open, open)), 'INTV·6×(1.6K@T+400)›4×(1.6K@10K+400)·20.0KM+');
});

test('a workout measured end to end keeps its plain total', () => {
  assert.match(blocksCode('intervals', blocks(meters(3000), meters(2000))), /·25\.0KM$/);
});

test('a stored code from before the + moves to it, and readers strip KM+ as a total', () => {
  const steps = blocksToSteps(blocks(open, open));
  const stored = 'INTV·6×(1.6K@T+400)›4×(1.6K@10K+400)·20.0KM';
  assert.equal(liveWorkoutCode({ code: stored, workoutType: 'intervals', steps }), `${stored}+`);
  assert.deepEqual(splitCodeTotal(`${stored}+`), { head: 'INTV·6×(1.6K@T+400)›4×(1.6K@10K+400)', total: '·20.0KM+' });
});
