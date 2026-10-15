import assert from 'node:assert/strict';
import test from 'node:test';
import {
  availableMetrics,
  buildChartSeries,
  buildSplitRows,
  chartPath,
  chartXTicks,
  chartYTicks,
  extractRoute,
  formatSplitLabel,
  formatSplitTime,
  formatStreamPace,
  formatZoneRange,
  hasStreamContent,
  thin,
  zoneSecondsToMinutes,
} from './workoutStreams.ts';

const points = [
  { t: 0, d: 0, hr: 100, pace: 340, alt: 40, lat: 32.08, lon: 34.78 },
  { t: 10, d: 30, hr: 120, pace: 330, alt: 41, lat: 32.081, lon: 34.781 },
  { t: 20, d: 60, hr: 140, pace: 320, alt: 43, lat: 32.082, lon: 34.782 },
];

test('formats pace and split times', () => {
  assert.equal(formatStreamPace(312), '5:12');
  assert.equal(formatStreamPace(null), '—');
  assert.equal(formatStreamPace(0), '—');
  assert.equal(formatSplitTime(312), '5:12');
  assert.equal(formatSplitTime(3725), '1:02:05');
  assert.equal(formatSplitTime(undefined), '—');
});

test('labels full and partial splits', () => {
  assert.equal(formatSplitLabel({ km: 3, distanceMeters: 1000, timeSeconds: 300 }), '3');
  assert.equal(formatSplitLabel({ km: 4, distanceMeters: 300, timeSeconds: 90 }), '3.3');
});

test('buildChartSeries uses distance in km and units', () => {
  const pace = buildChartSeries(points, 'pace');
  assert.ok(pace);
  assert.equal(pace.unit, 'min/km');
  assert.equal(pace.maxX, 0.06);
  assert.equal(buildChartSeries(points, 'hr')?.unit, 'bpm');
  assert.equal(buildChartSeries(points, 'elevation')?.unit, 'm');
});

test('buildChartSeries is null without enough samples', () => {
  assert.equal(buildChartSeries([{ t: 0, d: 0, hr: 100 }], 'hr'), null);
  assert.equal(buildChartSeries(points.map((p) => ({ t: p.t, d: p.d })), 'hr'), null);
  assert.equal(buildChartSeries(points.map((p) => ({ t: p.t, hr: p.hr })), 'hr'), null);
});

test('availableMetrics lists only metrics with data', () => {
  assert.deepEqual(availableMetrics(points), ['pace', 'hr', 'elevation']);
  assert.deepEqual(availableMetrics(points.map((p) => ({ t: p.t, d: p.d, hr: p.hr }))), ['hr']);
});

test('pace chart ignores standing outliers in the range', () => {
  const many = Array.from({ length: 100 }, (_, index) => ({ t: index, d: index * 10, pace: 300 + (index % 5) }));
  many[50] = { t: 50, d: 500, pace: 1800 };
  const series = buildChartSeries(many, 'pace');
  assert.ok(series && series.maxY < 400);
});

test('chartPath puts faster pace higher and higher hr higher', () => {
  const ys = (path: string) => path.split(' L').map((part) => Number(part.split(' ')[1]));
  const pace = ys(chartPath(buildChartSeries(points, 'pace')!, 100, 50));
  // Pace gets faster (320 < 340): the line ends higher, so y shrinks.
  assert.ok(pace[0] > pace[pace.length - 1]);
  const hr = ys(chartPath(buildChartSeries(points, 'hr')!, 100, 50));
  assert.ok(hr[0] > hr[hr.length - 1]);
});

test('chartYTicks read top to bottom', () => {
  assert.deepEqual(chartYTicks(buildChartSeries(points, 'hr')!), ['140', '120', '100']);
  assert.deepEqual(chartYTicks(buildChartSeries(points, 'pace')!), ['5:20', '5:30', '5:40']);
});

test('chartXTicks picks a readable step', () => {
  assert.deepEqual(chartXTicks(4.2), [0, 1, 2, 3, 4]);
  assert.deepEqual(chartXTicks(21.1), [0, 5, 10, 15, 20]);
  assert.deepEqual(chartXTicks(0), [0]);
});

test('thin keeps first and last', () => {
  const list = Array.from({ length: 1000 }, (_, i) => i);
  const out = thin(list, 100);
  assert.equal(out.length, 100);
  assert.equal(out[0], 0);
  assert.equal(out[99], 999);
  assert.equal(thin([1, 2], 100).length, 2);
});

test('extractRoute needs GPS and drops bad coordinates', () => {
  assert.equal(extractRoute({ hasGps: false, points }).length, 0);
  assert.equal(extractRoute(null).length, 0);
  assert.equal(extractRoute({ hasGps: true, points }).length, 3);
  const dirty = [{ t: 0, lat: 0, lon: 0 }, { t: 1, lat: 95, lon: 10 }, { t: 2, lat: 32, lon: 34 }];
  assert.equal(extractRoute({ hasGps: true, points: dirty }).length, 0);
});

test('zoneSecondsToMinutes converts and nulls empty data', () => {
  assert.deepEqual(zoneSecondsToMinutes([120, 900, 0, 0, 0]), [2, 15, 0, 0, 0]);
  assert.equal(zoneSecondsToMinutes(null), null);
  assert.equal(zoneSecondsToMinutes([0, 0, 0, 0, 0]), null);
});

test('formatZoneRange', () => {
  assert.equal(formatZoneRange({ zones: [{ zone: 1, lowBpm: 110, highBpm: 125 }] }, 1), '110-125 bpm');
  assert.equal(formatZoneRange({ zones: [{ zone: 1 }] }, 1), '');
  assert.equal(formatZoneRange({ zones: null }, 2), '');
});

test('hasStreamContent', () => {
  const base = { activityId: '1', hasStream: true, hasGps: false, sampleIntervalSeconds: 2, points: [], splits: [] };
  assert.equal(hasStreamContent(null), false);
  assert.equal(hasStreamContent({ ...base, hasStream: false }), false);
  assert.equal(hasStreamContent(base), false);
  assert.equal(hasStreamContent({ ...base, points }), true);
});

test('buildSplitRows flags the fastest full km and formats cells', () => {
  const rows = buildSplitRows([
    { km: 1, distanceMeters: 1000, timeSeconds: 312, paceSecondsPerKm: 312, avgHr: 148, elevationGainMeters: 4 },
    { km: 2, distanceMeters: 1000, timeSeconds: 300, paceSecondsPerKm: 300, avgHr: null, elevationGainMeters: null },
    { km: 3, distanceMeters: 200, timeSeconds: 50, paceSecondsPerKm: 250 },
  ]);
  assert.equal(rows[0].pace, '5:12');
  assert.equal(rows[0].hr, '148');
  assert.equal(rows[0].elevation, '+4');
  assert.equal(rows[1].hr, '—');
  assert.equal(rows[1].fastest, true);
  assert.equal(rows[2].fastest, false);
  assert.equal(rows[2].label, '2.2');
});
