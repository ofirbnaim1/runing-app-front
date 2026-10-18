import assert from 'node:assert/strict';
import test from 'node:test';
import { formatAppDate } from './formatters.ts';
import {
  describeVdotSource,
  describeZoneMethod,
  formatVdotValue,
  formatZoneRange,
  hasHeartRateErrors,
  isTrainingProfileUnavailable,
  mapPaceTableForDisplay,
  mapZonesForDisplay,
  validateHeartRateInputs,
} from './trainingProfile.ts';

const hr = (maxHr = '', restingHr = '', lthr = '') => validateHeartRateInputs({ maxHr, restingHr, lthr });

test('empty heart-rate inputs are valid and read as not set', () => {
  const result = hr();
  assert.deepEqual(result.values, { maxHr: null, restingHr: null, lthr: null });
  assert.equal(hasHeartRateErrors(result), false);
});

test('valid heart-rate inputs parse to whole bpm', () => {
  const result = hr('188', ' 50 ', '170');
  assert.deepEqual(result.values, { maxHr: 188, restingHr: 50, lthr: 170 });
  assert.deepEqual(result.errors, {});
});

test('non-numeric and decimal values are rejected per field', () => {
  const result = hr('abc', '50.5', '-1');
  assert.match(result.errors.maxHr ?? '', /whole number/);
  assert.match(result.errors.restingHr ?? '', /whole number/);
  assert.match(result.errors.lthr ?? '', /whole number/);
});

test('resting HR and LTHR follow the backend ranges', () => {
  assert.match(hr('', '24', '').errors.restingHr ?? '', /between 25 and 120/);
  assert.match(hr('', '121', '').errors.restingHr ?? '', /between 25 and 120/);
  assert.equal(hr('', '25', '').errors.restingHr, undefined);
  assert.match(hr('', '', '79').errors.lthr ?? '', /between 80 and 230/);
  assert.match(hr('', '', '231').errors.lthr ?? '', /between 80 and 230/);
  assert.equal(hr('', '', '230').errors.lthr, undefined);
});

test('resting < LTHR < max is enforced when both sides are filled', () => {
  assert.equal(hr('', '100', '100').errors.lthr, 'LTHR must be higher than resting HR.');
  assert.equal(hr('170', '', '170').errors.lthr, 'LTHR must be lower than max HR.');
  assert.equal(hr('100', '100', '').errors.restingHr, 'Resting HR must be lower than max HR.');
  assert.equal(hasHeartRateErrors(hr('', '50', '')), false);
  assert.equal(hasHeartRateErrors(hr('190', '', '')), false);
});

test('zone method labels', () => {
  assert.equal(describeZoneMethod('lthr'), 'From LTHR');
  assert.equal(describeZoneMethod('hrr'), 'Karvonen (heart-rate reserve)');
  assert.equal(describeZoneMethod('max_hr'), '% of max HR');
  assert.equal(describeZoneMethod('estimated'), 'Estimated from age');
  assert.equal(describeZoneMethod('custom'), 'Set by your coach');
  assert.equal(describeZoneMethod('something-new'), 'Calculated');
  assert.equal(describeZoneMethod(null), 'Calculated');
});

test('zone ranges treat null bounds as open ends', () => {
  assert.equal(formatZoneRange(145, 152), '145–152 bpm');
  assert.equal(formatZoneRange(null, 144), '≤ 144 bpm');
  assert.equal(formatZoneRange(171, null), '≥ 171 bpm');
  assert.equal(formatZoneRange(null, null), '—');
});

test('zones map to five ordered rows with the Glass zone colours', () => {
  const rows = mapZonesForDisplay({
    zones: {
      method: 'lthr',
      available: true,
      zones: [
        { zone: 2, name: 'Easy', lowBpm: 145, highBpm: 152 },
        { zone: 1, name: 'Recovery', lowBpm: null, highBpm: 144 },
        { zone: 5, name: null, lowBpm: 171, highBpm: null },
      ],
    },
  });
  assert.deepEqual(rows.map((row) => row.zone), [1, 2, 3, 4, 5]);
  assert.deepEqual(rows.map((row) => row.name), ['Recovery', 'Easy', 'Steady', 'Threshold', 'VO2max']);
  assert.deepEqual(rows.map((row) => row.range), ['≤ 144 bpm', '145–152 bpm', '—', '—', '≥ 171 bpm']);
  assert.equal(rows[3].colorClass, 'g-z4');
});

test('unavailable zones produce no rows', () => {
  assert.deepEqual(mapZonesForDisplay({ zones: { method: 'none', available: false, zones: [] } }), []);
  assert.deepEqual(mapZonesForDisplay(null), []);
  assert.deepEqual(mapZonesForDisplay({}), []);
});

test('pace table rows keep order and show the zone chip', () => {
  const rows = mapPaceTableForDisplay({
    paceTable: [
      { code: 'E', name: 'Easy', zone: 2, zoneName: 'Easy', paceSecondsPerKm: 334, paceLowSecondsPerKm: 296, paceHighSecondsPerKm: 334, display: '4:56-5:34/km' },
      { code: 'T', name: 'Threshold', zone: 4, zoneName: 'Threshold', paceSecondsPerKm: 255, display: null },
      { code: 'E', name: 'Easy', zone: null, paceSecondsPerKm: null, display: null },
    ],
  });
  assert.deepEqual(rows.map((row) => row.pace), ['4:56–5:34/km', '4:15/km', '—']);
  assert.equal(rows[0].zoneLabel, 'Z2 Easy');
  assert.equal(rows[1].zoneColorClass, 'g-z4');
  assert.equal(rows[2].zoneLabel, null);
  assert.deepEqual(mapPaceTableForDisplay({ paceTable: null }), []);
});

test('VDOT value and source copy', () => {
  assert.equal(formatVdotValue({ value: 50 }), '50');
  assert.equal(formatVdotValue({ value: 48.24 }), '48.2');
  assert.equal(formatVdotValue(null), null);
  assert.equal(describeVdotSource({ value: 41, source: 'threshold_pace', isProvisional: true }), 'Estimate from your threshold pace');
  assert.equal(describeVdotSource({ value: 41, source: 'base_pace', isProvisional: true }), 'Estimate from your threshold pace');
  assert.equal(describeVdotSource({ value: 50, source: 'recent_race', sourceDate: '2026-09-01' }), 'From your race on 2026-09-01');
});

test('403, 404 and 501 hide the training section; other failures do not', () => {
  assert.equal(isTrainingProfileUnavailable({ response: { status: 404 } }), true);
  assert.equal(isTrainingProfileUnavailable({ response: { status: 501 } }), true);
  assert.equal(isTrainingProfileUnavailable({ response: { status: 403 } }), true);
  assert.equal(isTrainingProfileUnavailable({ response: { status: 500 } }), false);
  assert.equal(isTrainingProfileUnavailable(new Error('network')), false);
  assert.equal(isTrainingProfileUnavailable(null), false);
});

test('the paces name the personal record they come from', () => {
  assert.equal(
    describeVdotSource({ value: 50, source: 'recent_race', sourceDistance: '10k', sourceTimeSeconds: 2480, sourceDate: '2026-10-12' }),
    `From a personal record · 10K · 41:20 · ${formatAppDate('2026-10-12')}`,
  );
  assert.match(
    describeVdotSource({ value: 50, source: 'recent_race', sourceDistance: 'half', sourceTimeSeconds: 5400 }),
    /^From a personal record · Half marathon · 1:30:00$/,
  );
});
