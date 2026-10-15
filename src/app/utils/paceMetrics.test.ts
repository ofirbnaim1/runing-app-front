import assert from 'node:assert/strict';
import test from 'node:test';
import { EMPTY_METRIC } from './formatters.ts';
import { AVG_PACE_LABEL, formatAvgPace, formatRunPace, getRunPaceSeconds, RUN_PACE_LABEL } from './paceMetrics.ts';

test('each pace has its own label', () => {
  assert.equal(AVG_PACE_LABEL, 'Avg pace');
  assert.equal(RUN_PACE_LABEL, 'Run pace');
  assert.notEqual(AVG_PACE_LABEL, RUN_PACE_LABEL);
});

test('Avg pace formats the API pace text', () => {
  assert.equal(formatAvgPace('05:02'), '5:02 /km');
  assert.equal(formatAvgPace('4:59'), '4:59 /km');
  assert.equal(formatAvgPace(''), EMPTY_METRIC);
  assert.equal(formatAvgPace(null), EMPTY_METRIC);
  assert.equal(formatAvgPace(undefined), EMPTY_METRIC);
});

test('Run pace formats seconds per km and is empty when the run has none', () => {
  assert.equal(formatRunPace(300), '5:00 /km');
  assert.equal(formatRunPace(209.375), '3:29 /km');
  for (const missing of [null, undefined, 0, -5, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.equal(getRunPaceSeconds(missing), null);
    assert.equal(formatRunPace(missing), EMPTY_METRIC);
  }
});
