import assert from 'node:assert/strict';
import test from 'node:test';
import {
  durationDigits,
  durationTextFromDigits,
  formatDurationParts,
  parseDurationText,
  pushDurationDigit,
  stepDurationPart,
  withDurationPart,
} from './durationParts.ts';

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

test('timer keypad: digits fill from the right, so 4530 is 45:30 and 14500 is 1:45:00', () => {
  const type = (keys: string[]) => keys.reduce(pushDurationDigit, '');
  assert.equal(durationTextFromDigits(type(['4', '5', '3', '0'])), '0:45:30');
  assert.equal(durationTextFromDigits(type(['1', '4', '5', '0', '0'])), '1:45:00');
  assert.equal(durationTextFromDigits(type(['3', '1', '5', '00'])), '3:15:00');
  assert.equal(durationTextFromDigits(type(['4', '5', '3', '0', 'back'])), '0:04:53');
  assert.equal(durationTextFromDigits(type(['0', '0', '7'])), '0:00:07');
  assert.equal(durationTextFromDigits(''), '');
  // Six digits at most: hh:mm:ss.
  assert.equal(durationTextFromDigits(type(['1', '2', '3', '0', '0', '0', '9'])), '12:30:00');
});

test('timer keypad: 75 minutes stays as typed but is not a valid time', () => {
  const text = durationTextFromDigits(['7', '5', '0', '0'].reduce(pushDurationDigit, ''));
  assert.equal(text, '0:75:00');
  assert.equal(parseDurationText(text), null);
});

test('a stored value opens the keypad on its own digits', () => {
  assert.equal(durationDigits('0:45:30'), '4530');
  assert.equal(durationDigits('45:30'), '4530');
  assert.equal(durationDigits('1:5:0'), '10500');
  assert.equal(durationDigits('0:75:00'), '7500');
  assert.equal(durationDigits(''), '');
});

test('arrow keys change one part: minutes and seconds wrap, hours stay 0-23', () => {
  assert.equal(stepDurationPart('0:45:30', 'minutes', 1), '0:46:30');
  assert.equal(stepDurationPart('0:59:30', 'minutes', 1), '0:00:30');
  assert.equal(stepDurationPart('0:45:05', 'seconds', -10), '0:45:55');
  assert.equal(stepDurationPart('0:45:00', 'hours', -1), '0:45:00');
  assert.equal(stepDurationPart('', 'minutes', 1), '0:01:00');
});
