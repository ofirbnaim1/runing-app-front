import assert from 'node:assert/strict';
import test from 'node:test';
import { anchorTarget, blocksCode, EASY, meters, minutes, NO_REST, type WorkoutBlock } from './workout-blocks.ts';

const jog400 = { kind: 'jog' as const, length: meters(400) };
const work = (reps: number, anchor: 'T' | '10K' | 'I', offset = 0, rest: WorkoutBlock = undefined as never): WorkoutBlock =>
  rest ?? { kind: 'work', reps, length: meters(1600), target: anchorTarget(anchor, offset), rest: jog400, sets: 1, setRest: NO_REST };
const warmup: WorkoutBlock = { kind: 'warmup', length: minutes(20), target: EASY, strides: true };
const cooldown: WorkoutBlock = { kind: 'cooldown', length: minutes(10), target: EASY };

// 2026-12-13, the owner's own workout: the full chain ran off the assign card. Each block keeps its anchor, the
// offsets leave the name, and blocks in a row with the same anchor are one.
test('a chain of repeat blocks names each block by its anchor alone and merges blocks with the same anchor', () => {
  const code = blocksCode('intervals', [warmup, work(2, 'T'), work(4, 'T', -5), work(4, '10K', 5), cooldown]);
  assert.match(code, /^INTV·6×\(1\.6K@T\+400\)›4×\(1\.6K@10K\+400\)(·|$)/);
});

test('blocks that all share one anchor read as one counted block', () => {
  const code = blocksCode('intervals', [warmup, work(2, 'T'), work(4, 'T', -5), cooldown]);
  assert.match(code, /^INTV·6×\(1\.6K@T\+400\)(·|$)/);
});

test('two blocks with different anchors keep both, without their offsets', () => {
  const code = blocksCode('intervals', [warmup, work(3, 'T', -3), work(5, 'I', 2), cooldown]);
  assert.match(code, /^INTV·3×\(1\.6K@T\+400\)›5×\(1\.6K@I\+400\)(·|$)/);
});

test('a rest between two blocks keeps them apart', () => {
  const rest: WorkoutBlock = { kind: 'rest', rest: { kind: 'jog', length: minutes(3) } };
  const code = blocksCode('intervals', [warmup, work(2, 'T'), rest, work(4, 'T', -5), cooldown]);
  assert.match(code, /^INTV·2×\(1\.6K@T\+400\)\+3m›4×\(1\.6K@T\+400\)(·|$)/);
});

test('a single block keeps its offset', () => {
  const code = blocksCode('intervals', [warmup, work(5, 'T', -5), cooldown]);
  assert.match(code, /^INTV·5×\(1\.6K@T-5s\+400\)(·|$)/);
});
