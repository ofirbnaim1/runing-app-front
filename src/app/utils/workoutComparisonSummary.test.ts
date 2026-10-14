import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildCompareMetricRows,
  buildCompareVerdict,
  buildLapSeries,
  buildSeriesLabels,
  getCompareSeriesStyle,
  getItemPaceSeconds,
} from './workoutComparisonSummary.ts';

function item(activityId: string, date: string, km: number, seconds: number, avgHr: number, extra: Record<string, unknown> = {}) {
  return { activityId, workoutName: 'Easy Run', activityDate: date, date, totalDistanceKm: km, totalTimeSeconds: seconds, avgHr, avgPace: '', ...extra };
}

const items = [
  item('a', '2026-10-14', 10.2, 3080, 142),
  item('b', '2026-10-07', 10.0, 3090, 145),
  item('c', '2026-09-30', 10.1, 3181, 148),
];

test('series colours follow a fixed order and dash after five', () => {
  assert.equal(getCompareSeriesStyle(0).color, '#E58BFF');
  assert.equal(getCompareSeriesStyle(1).color, '#F5C76B');
  assert.equal(getCompareSeriesStyle(4).dashed, false);
  assert.deepEqual(getCompareSeriesStyle(5), { color: '#E58BFF', dashed: true });
});

test('labels use the date, adding the name when dates collide', () => {
  assert.deepEqual(buildSeriesLabels(items), ['Oct 14', 'Oct 7', 'Sep 30']);
  assert.deepEqual(buildSeriesLabels([items[0], { ...items[1], date: '2026-10-14', activityDate: '2026-10-14', workoutName: 'Tempo' }]), ['Easy Run · Oct 14', 'Tempo · Oct 14']);
});

test('pace comes from distance and time, else the pace text', () => {
  assert.equal(getItemPaceSeconds(items[0]), 302);
  assert.equal(getItemPaceSeconds(item('x', '2026-10-01', 0, 0, 0, { avgPace: '5:09' })), 309);
  assert.equal(getItemPaceSeconds(item('x', '2026-10-01', 0, 0, 0)), null);
});

test('metric rows mark the fastest pace and lowest HR, and no best for distance', () => {
  const rows = buildCompareMetricRows(items);
  assert.deepEqual(rows.map((row) => row.key), ['distance', 'duration', 'pace', 'hr']);
  assert.equal(rows.find((row) => row.key === 'distance')?.best, null);
  assert.deepEqual(rows.find((row) => row.key === 'pace')?.best, { activityId: 'a', label: 'Oct 14' });
  assert.deepEqual(rows.find((row) => row.key === 'hr')?.best, { activityId: 'a', label: 'Oct 14' });
  assert.equal(rows.find((row) => row.key === 'pace')?.cells[0].display, '5:02 /km');
});

test('compliance row appears only when a run has a compliance score; ties have no best', () => {
  const rows = buildCompareMetricRows([item('a', '2026-10-14', 10, 3000, 140, { complianceScore: 0.86 }), item('b', '2026-10-07', 10, 3000, 140)]);
  const compliance = rows.find((row) => row.key === 'compliance');
  assert.ok(compliance);
  assert.equal(compliance.cells[0].display, '86%');
  assert.equal(compliance.best, null);
  assert.equal(rows.find((row) => row.key === 'pace')?.best, null);
});

test('verdict compares the fastest and slowest run', () => {
  const verdict = buildCompareVerdict(items);
  assert.ok(verdict);
  assert.equal(verdict.paceDeltaSeconds, -13);
  assert.equal(verdict.hrDelta, -6);
  assert.equal(verdict.headline, 'Oct 14 was 13 s/km faster than Sep 30 at 6 bpm lower average HR.');
  assert.equal(buildCompareVerdict([items[0]]), null);
});

test('lap series prefers planned-step splits and falls back to laps', () => {
  const fromLaps = buildLapSeries({
    splitSeries: [],
    lapSeries: [{ lapIndex: 0, values: [{ activityId: 'a', label: 'a', distanceKm: 1, timeSeconds: 300, displayTime: '5:00', avgHr: 140 }] }],
  });
  assert.deepEqual(fromLaps, [{ label: 'Lap 1', values: { a: { paceSeconds: 300, hr: 140 } } }]);

  const fromSplits = buildLapSeries({
    splitSeries: [{
      splitIndex: 0,
      label: 'Warmup',
      durationType: 'distance',
      values: [{ activityId: 'a', label: 'a', displayPace: '5:30', paceSeconds: 330, avgHr: 0, actualDistanceKm: 2, actualTimeSeconds: 660 }],
    }],
    lapSeries: [],
  });
  assert.deepEqual(fromSplits, [{ label: 'Warmup', values: { a: { paceSeconds: 330, hr: null } } }]);
});
