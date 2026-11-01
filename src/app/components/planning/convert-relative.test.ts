import assert from 'node:assert/strict';
import test from 'node:test';
import { convertFixedPaces, hasFixedPace, relativeTargetFor } from './convert-relative.ts';

const anchors = { easy: 330, marathon: 270, half: 260, threshold: 215, tenK: 240, fiveK: 205, interval: 200, repetition: 185 };

test('a fixed pace becomes the nearest Daniels anchor with an offset rounded to 5 s', () => {
  assert.equal(relativeTargetFor(222, anchors), 'vdot_threshold+5s');
  assert.equal(relativeTargetFor(230, anchors), 'vdot_10k-10s');
  assert.equal(relativeTargetFor(270, anchors), 'vdot_marathon');
  assert.equal(relativeTargetFor(202, anchors), 'vdot_interval');
  assert.equal(relativeTargetFor(600, anchors), null);
});

test('every fixed-pace step converts, repeat children too, other targets stay', () => {
  const steps = [
    { stepKey: 'w', stepType: 'warmup', plannedNotes: 'vdot_easy', children: [] },
    { stepKey: 'r', stepType: 'repeat', plannedNotes: '', repeatCount: 4, children: [
      { stepKey: 'r1', stepType: 'run', plannedNotes: '3:50', children: [] },
      { stepKey: 'r2', stepType: 'recover', plannedNotes: 'hr 140 bpm', children: [] },
    ] },
    { stepKey: 'c', stepType: 'cooldown', plannedNotes: '9:59', children: [] },
  ] as never[];
  assert.equal(hasFixedPace(steps), true);
  const result = convertFixedPaces(steps, anchors);
  assert.equal(result.converted, 1);
  assert.equal(result.left, 1);
  assert.equal((result.steps[1] as { children: { plannedNotes: string }[] }).children[0].plannedNotes, 'vdot_10k-10s');
  assert.equal((result.steps[2] as { plannedNotes: string }).plannedNotes, '9:59');
});

test('blocks with a fixed pace convert and still build in blocks (the one editor\'s convert bar)', async () => {
  const { blocksToSteps, stepsToBlocks, meters, EASY, NO_REST, minutes } = await import('./workout-blocks.ts');
  const blocks = [
    { kind: 'warmup', length: minutes(20), target: EASY, strides: false },
    { kind: 'work', reps: 5, length: meters(1000), target: { kind: 'pace', seconds: 222 }, rest: { kind: 'jog', length: { kind: 'time', seconds: 90 } }, sets: 1, setRest: NO_REST },
    { kind: 'cooldown', length: minutes(10), target: EASY },
  ] as never[];
  const steps = blocksToSteps(blocks);
  assert.equal(hasFixedPace(steps), true);
  const back = stepsToBlocks(convertFixedPaces(steps, anchors).steps);
  assert.ok(back);
  assert.deepEqual((back[1] as { target: unknown }).target, { kind: 'anchor', anchor: 'T', offsetSeconds: 5, percent: 100 });
});
