import assert from 'node:assert/strict';
import test from 'node:test';
import { formatDurationParts, parseDurationText, withDurationPart } from './durationParts.ts';

test('h:mm:ss and mm:ss both parse; anything else is not a time', () => {
  assert.deepEqual(parseDurationText('3:15:00'), { hours: 3, minutes: 15, seconds: 0 });
  assert.deepEqual(parseDurationText('45:30'), { hours: 0, minutes: 45, seconds: 30 });
  assert.equal(parseDurationText(''), null);
  assert.equal(parseDurationText('3:75:00'), null);
  assert.equal(parseDurationText('abc'), null);
  assert.equal(parseDurationText('1:2:3:4'), null);
});

test('picking hours, minutes and seconds one at a time builds 3:15:00 without a keyboard', () => {
  let value = '';
  value = withDurationPart(value, 'hours', 3);
  assert.equal(value, '3:00:00');
  value = withDurationPart(value, 'minutes', 15);
  assert.equal(value, '3:15:00');
  value = withDurationPart(value, 'seconds', 0);
  assert.equal(value, '3:15:00');
  assert.equal(formatDurationParts(parseDurationText(value)!), '3:15:00');
});

test('a typed mm:ss value keeps its minutes when an hour is picked', () => {
  assert.equal(withDurationPart('45:00', 'hours', 1), '1:45:00');
});
