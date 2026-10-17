import assert from 'node:assert/strict';
import test from 'node:test';
import {
  EMPTY_METRIC,
  formatDistance,
  formatDistanceValue,
  formatDuration,
  formatDurationText,
  formatPace,
  formatPaceClock,
  formatPaceRange,
  formatPaceText,
} from './formatters.ts';

const nbsp = '\u00a0';

test('pace has no leading zero and always shows the unit', () => {
  assert.equal(formatPace(330), `5:30${nbsp}/km`);
  assert.equal(formatPace(245), `4:05${nbsp}/km`);
  assert.equal(formatPace(659), `10:59${nbsp}/km`);
});

test('pace rounds to the second without producing ":60"', () => {
  assert.equal(formatPace(329.6), `5:30${nbsp}/km`);
  assert.equal(formatPace(359.5), `6:00${nbsp}/km`);
  assert.equal(formatPace(209.375), `3:29${nbsp}/km`);
});

test('missing, zero or invalid pace renders the empty metric', () => {
  for (const value of [null, undefined, 0, -5, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.equal(formatPace(value), EMPTY_METRIC);
  }
});

test('pace range shows the faster bound first and collapses equal bounds', () => {
  assert.equal(formatPaceRange(250, 260), `4:10–4:20${nbsp}/km`);
  assert.equal(formatPaceRange(260, 250), `4:10–4:20${nbsp}/km`);
  assert.equal(formatPaceRange(300, 300.2), `5:00${nbsp}/km`);
  assert.equal(formatPaceRange(0, 300), `5:00${nbsp}/km`);
  assert.equal(formatPaceRange(null, null), EMPTY_METRIC);
});

test('pace text from the API is normalized', () => {
  assert.equal(formatPaceText('05:30'), `5:30${nbsp}/km`);
  assert.equal(formatPaceText('5:30/km'), `5:30${nbsp}/km`);
  assert.equal(formatPaceText('04:30 /km'), `4:30${nbsp}/km`);
  assert.equal(formatPaceText('4:10-4:20'), `4:10–4:20${nbsp}/km`);
  assert.equal(formatPaceText('00:00'), EMPTY_METRIC);
  assert.equal(formatPaceText(''), EMPTY_METRIC);
  assert.equal(formatPaceText(null), EMPTY_METRIC);
  assert.equal(formatPaceText('HR 150 bpm'), 'HR 150 bpm');
});

test('duration is m:ss below an hour and h:mm:ss from an hour', () => {
  assert.equal(formatDuration(0), '0:00');
  assert.equal(formatDuration(9), '0:09');
  assert.equal(formatDuration(309), '5:09');
  assert.equal(formatDuration(2700), '45:00');
  assert.equal(formatDuration(3599.6), '1:00:00');
  assert.equal(formatDuration(3909), '1:05:09');
  assert.equal(formatDuration(36000), '10:00:00');
});

test('missing or invalid duration renders the empty metric', () => {
  for (const value of [null, undefined, -1, Number.NaN]) {
    assert.equal(formatDuration(value), EMPTY_METRIC);
  }
});

test('duration text from the API is normalized', () => {
  assert.equal(formatDurationText('00:03:02'), '3:02');
  assert.equal(formatDurationText('01:05:09'), '1:05:09');
  assert.equal(formatDurationText('45:00'), '45:00');
  assert.equal(formatDurationText(''), EMPTY_METRIC);
});

test('distance is rounded to two decimals and always shows the unit', () => {
  assert.equal(formatDistance(10.2), `10.20${nbsp}km`);
  assert.equal(formatDistance(10.236), `10.24${nbsp}km`);
  assert.equal(formatDistance(0.8), `0.80${nbsp}km`);
  assert.equal(formatDistance(0), `0.00${nbsp}km`);
  assert.equal(formatDistanceValue(42.195), '42.20');
});

test('missing or negative distance renders the empty metric', () => {
  for (const value of [null, undefined, -0.1, Number.NaN]) {
    assert.equal(formatDistance(value), EMPTY_METRIC);
    assert.equal(formatDistanceValue(value), EMPTY_METRIC);
  }
});

test('Hebrew isolates pace tokens so ranges and numbers keep their order', async () => {
  const { setLang } = await import('../i18n/i18n.ts');
  setLang('he');
  try {
    assert.equal(formatPaceRange(250, 260), '⁦4:10–4:20⁩ דק\'/ק"מ');
    assert.equal(formatPace(296), '⁦4:56⁩ דק\'/ק"מ');
  } finally {
    setLang('en');
  }
});

test('the pace clock alone has no unit, so it fits the centre of a ring', () => {
  assert.equal(formatPaceClock(645).replace(/[‎‏⁦-⁩]/g, ''), '10:45');
  assert.equal(formatPaceClock(null), EMPTY_METRIC);
  assert.equal(formatPaceClock(0), EMPTY_METRIC);
});
