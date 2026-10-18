import assert from 'node:assert/strict';
import test from 'node:test';
import { expandIntervalPattern, parseIntervalPattern } from './intervalPattern.ts';

const minute = { kind: 'time', seconds: 60 };

test('reads the common spellings of 10 x 1 minute work / 1 minute rest', () => {
  for (const name of ["פארטלק 10×1′/1′", "Fartlek 10x1'/1'", 'Fartlek 10*1/1', 'פרטלק 10 × 1 דק׳ / 1 דק׳', 'FRT · 10×1’/1’', 'fartlek 10 x 1min/1min']) {
    assert.deepEqual(parseIntervalPattern(name), { reps: 10, work: minute, rest: minute }, name);
  }
});

test('handles seconds, metres and kilometres, and a unit given on one side only', () => {
  assert.deepEqual(parseIntervalPattern('8x400/200'), { reps: 8, work: { kind: 'distance', meters: 400 }, rest: { kind: 'distance', meters: 200 } });
  assert.deepEqual(parseIntervalPattern('6×90″/60″'), { reps: 6, work: { kind: 'time', seconds: 90 }, rest: { kind: 'time', seconds: 60 } });
  assert.deepEqual(parseIntervalPattern('5×1.5K/90s'), { reps: 5, work: { kind: 'distance', meters: 1500 }, rest: { kind: 'time', seconds: 90 } });
  assert.deepEqual(parseIntervalPattern('12×2/1′'), { reps: 12, work: { kind: 'time', seconds: 120 }, rest: minute });
});

test('names without a repeat pattern give null', () => {
  assert.equal(parseIntervalPattern('ריצה קלה 45 דקות'), null);
  assert.equal(parseIntervalPattern('Fartlek'), null);
  assert.equal(parseIntervalPattern(null), null);
  assert.equal(parseIntervalPattern('1×1/1'), null);
});

test('expands to 10 work and 10 rest segments, alternating', () => {
  const segments = expandIntervalPattern(parseIntervalPattern('פארטלק 10×1′/1′')!);
  assert.equal(segments.length, 20);
  assert.equal(segments.filter((s) => s.kind === 'work').length, 10);
  assert.equal(segments.filter((s) => s.kind === 'rest').length, 10);
  assert.deepEqual(segments.slice(0, 3).map((s) => `${s.kind}${s.index}`), ['work1', 'rest1', 'work2']);
});
