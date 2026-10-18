import assert from 'node:assert/strict';
import test from 'node:test';
import { formatPaceTick, formatTickNumber, niceStep, paceTicks, pickLabelIndexes, rangeTicks, toBarPercent, toPlotPercent, zeroBasedTicks } from './chartScale.ts';

test('niceStep picks 1, 2, 2.5, 5 times a power of ten', () => {
  assert.equal(niceStep(0.3), 0.5);
  assert.equal(niceStep(3), 5);
  assert.equal(niceStep(12), 20);
  assert.equal(niceStep(0), 1);
});

test('zeroBasedTicks gives a nice top at or above the data', () => {
  const axis = zeroBasedTicks([0, 12.4, 31], 3);
  assert.equal(axis.min, 0);
  assert.ok(axis.max >= 31);
  assert.deepEqual(axis.ticks[0], 0);
  assert.equal(axis.ticks[axis.ticks.length - 1], axis.max);
});

test('zeroBasedTicks handles empty and all-zero data', () => {
  assert.deepEqual(zeroBasedTicks([]).ticks, [0, 0.5, 1]);
  assert.deepEqual(zeroBasedTicks([0, null, undefined]).max, 1);
});

test('rangeTicks never collapses equal values', () => {
  const axis = rangeTicks([150, 150], 3, 2);
  assert.ok(axis.max > axis.min);
  assert.ok(axis.min <= 150 && axis.max >= 150);
});

test('rangeTicks covers the data range with whole steps', () => {
  const axis = rangeTicks([141, 163], 3, 2);
  assert.ok(axis.min <= 141 && axis.max >= 163);
  assert.equal(axis.min % axis.step, 0);
});

test('paceTicks uses clock-friendly steps and covers the data', () => {
  const axis = paceTicks([300, 345], 3);
  assert.ok(axis.min <= 300 && axis.max >= 345);
  assert.ok([5, 10, 15, 20, 30, 60].includes(axis.step));
  assert.ok(axis.ticks.every((tick) => tick % axis.step === 0));
});

test('paceTicks widens identical paces', () => {
  const axis = paceTicks([330, 330]);
  assert.ok(axis.max > axis.min);
});

test('toPlotPercent clamps and can invert', () => {
  const axis = { min: 100, max: 200 };
  assert.equal(toPlotPercent(150, axis), 50);
  assert.equal(toPlotPercent(250, axis), 100);
  assert.equal(toPlotPercent(100, axis, true), 100);
  assert.equal(toPlotPercent(Number.NaN, axis), 0);
});

test('toBarPercent keeps small positive values visible and zero empty', () => {
  const axis = { min: 0, max: 100 };
  assert.equal(toBarPercent(0.1, axis), 1.5);
  assert.equal(toBarPercent(0, axis), 0);
  assert.equal(toBarPercent(null, axis), 0);
  assert.equal(toBarPercent(50, axis), 50);
});

test('pickLabelIndexes keeps first and last and respects the limit', () => {
  assert.deepEqual(pickLabelIndexes(3, 5), [0, 1, 2]);
  const picked = pickLabelIndexes(20, 5);
  assert.equal(picked[0], 0);
  assert.equal(picked[picked.length - 1], 19);
  assert.ok(picked.length <= 5);
  assert.deepEqual(pickLabelIndexes(0, 5), []);
});

test('tick formatters', () => {
  assert.equal(formatTickNumber(10), '10');
  assert.equal(formatTickNumber(2.5), '2.5');
  assert.equal(formatPaceTick(270), '4:30');
  assert.equal(formatPaceTick(305), '5:05');
});

test('diverging ticks always include zero and cover bars on both sides', async () => {
  const { divergingTicks } = await import('./chartScale.ts');
  const axis = divergingTicks([12, -7, 3]);
  assert.ok(axis.ticks.includes(0));
  assert.ok(axis.min <= -7 && axis.max >= 12);
  const onlyUp = divergingTicks([5, 9]);
  assert.equal(onlyUp.min, 0);
  assert.ok(onlyUp.max >= 9);
  assert.deepEqual(divergingTicks([]).ticks, [-1, 0, 1]);
  assert.deepEqual(divergingTicks([null, 0]).ticks, [-1, 0, 1]);
});
