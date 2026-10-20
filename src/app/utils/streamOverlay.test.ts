import assert from 'node:assert/strict';
import test from 'node:test';
import {
  availableOverlayMetrics,
  bearingDegrees,
  buildLineGradient,
  climbPerKm,
  buildOverlaySeries,
  extractRouteSamples,
  formatOverlayValue,
  mainBearing,
  nearestIndex,
  overlayAreaPath,
  overlayPath,
  pointerToX,
  rampColor,
  resolveSelection,
  routeBounds,
  sampleAtX,
  sampleForPointIndex,
  scaleY,
  sharedMaxX,
  timeXTicks,
} from './streamOverlay.ts';

const points = Array.from({ length: 21 }, (_, i) => ({
  t: i * 30,
  d: i * 100,
  hr: 120 + i,
  pace: 360 - i * 2,
  alt: 40 + (i % 5),
  cad: i < 3 ? null : 170 + (i % 3),
  lat: 32.08 + i * 0.0005,
  lon: 34.78 + i * 0.0003,
}));

test('builds series per metric with original indexes and skips empty metrics', () => {
  const hr = buildOverlaySeries(points, 'hr');
  assert.ok(hr);
  assert.equal(hr.points[0].index, 0);
  assert.equal(hr.points[hr.points.length - 1].x, 2);
  const cad = buildOverlaySeries(points, 'cadence');
  assert.equal(cad?.points[0].index, 3);
  assert.equal(buildOverlaySeries(points.map((p) => ({ ...p, cad: undefined })), 'cadence'), null);
  assert.deepEqual(availableOverlayMetrics(points), ['pace', 'hr', 'elevation', 'grade', 'cadence']);
});

test('time mode uses minutes', () => {
  const series = buildOverlaySeries(points, 'hr', 'time');
  assert.equal(series?.points[series.points.length - 1].x, 10);
  assert.deepEqual(timeXTicks(10), [0, 2, 4, 6, 8, 10]);
});

test('scales invert pace and keep paths inside the box', () => {
  const pace = buildOverlaySeries(points, 'pace')!;
  assert.equal(scaleY(pace, pace.minY, 100), 0);
  assert.equal(scaleY(pace, pace.maxY, 100), 100);
  const hr = buildOverlaySeries(points, 'hr')!;
  assert.equal(scaleY(hr, hr.maxY, 100), 0);
  assert.equal(scaleY(hr, 9999, 100), 0);
  assert.match(overlayPath(hr, 2, 600, 100), /^M0\.0 100\.0 L/);
  assert.match(overlayAreaPath(hr, 2, 600, 100), /Z$/);
  assert.equal(sharedMaxX([hr, buildOverlaySeries(points, 'elevation')!]), 2);
});

test('nearest lookup and pointer mapping', () => {
  assert.equal(nearestIndex([], 1), -1);
  assert.equal(nearestIndex([0, 1, 2, 3], 1.4), 1);
  assert.equal(nearestIndex([0, 1, 2, 3], 1.6), 2);
  assert.equal(nearestIndex([0, 1, 2, 3], -5), 0);
  assert.equal(nearestIndex([0, 1, 2, 3], 99), 3);
  const hr = buildOverlaySeries(points, 'hr')!;
  assert.equal(sampleAtX(hr, 1.01).index, 10);
  assert.equal(pointerToX(150, 50, 200, 4), 2);
  assert.equal(pointerToX(0, 50, 200, 4), 0);
  assert.equal(pointerToX(900, 50, 200, 4), 4);
  assert.equal(pointerToX(10, 0, 0, 4), 0);
});

test('formats overlay values', () => {
  assert.equal(formatOverlayValue('pace', 312), '5:12');
  assert.equal(formatOverlayValue('hr', 150.4), '150');
});

test('selection: default HR+elevation, stored choice, unavailable metrics dropped', () => {
  const all = ['pace', 'hr', 'elevation', 'cadence'] as const;
  assert.deepEqual(resolveSelection(null, all), ['hr', 'elevation']);
  assert.deepEqual(resolveSelection('not json', all), ['hr', 'elevation']);
  assert.deepEqual(resolveSelection('["cadence","pace"]', all), ['pace', 'cadence']);
  assert.deepEqual(resolveSelection('["cadence"]', ['pace', 'hr']), ['hr']);
  assert.deepEqual(resolveSelection(null, ['pace']), ['pace']);
  assert.deepEqual(resolveSelection(null, []), []);
});

test('route samples keep GPS points with pace/hr and original indexes', () => {
  const samples = extractRouteSamples({ hasGps: true, points });
  assert.equal(samples.length, 21);
  assert.equal(samples[4].index, 4);
  assert.equal(samples[4].hr, 124);
  assert.deepEqual(extractRouteSamples({ hasGps: false, points }), []);
  assert.equal(sampleForPointIndex(samples, 7)?.index, 7);
  assert.equal(sampleForPointIndex(samples, null), null);
  assert.deepEqual(routeBounds(samples), [[34.78, 32.08], [34.78 + 20 * 0.0003, 32.08 + 20 * 0.0005]]);
});

test('bearing points the camera along the route', () => {
  assert.ok(Math.abs(bearingDegrees({ lat: 0, lon: 0 }, { lat: 1, lon: 0 }) - 0) < 0.01);
  assert.ok(Math.abs(bearingDegrees({ lat: 0, lon: 0 }, { lat: 0, lon: 1 }) - 90) < 0.01);
  const east = [{ lat: 32, lon: 34 }, { lat: 32, lon: 34.01 }, { lat: 32, lon: 34.02 }];
  assert.equal(mainBearing(east), 90);
  assert.equal(mainBearing([{ lat: 1, lon: 1 }]), 0);
});

test('line gradient: strictly increasing stops from 0 to 1, null without data', () => {
  const samples = extractRouteSamples({ hasGps: true, points });
  const expr = buildLineGradient(samples, 'pace')!;
  assert.deepEqual(expr.slice(0, 3), ['interpolate', ['linear'], ['line-progress']]);
  const stops = expr.slice(3);
  assert.equal(stops[0], 0);
  assert.equal(stops[stops.length - 2], 1);
  for (let i = 2; i < stops.length; i += 2) assert.ok((stops[i] as number) > (stops[i - 2] as number));
  assert.ok(buildLineGradient(samples, 'hr'));
  assert.equal(buildLineGradient(samples, 'plain'), null);
  assert.equal(buildLineGradient(samples.map((s) => ({ ...s, pace: null })), 'pace'), null);
  assert.equal(rampColor(['#000000', '#ffffff'], 0.5), 'rgb(128,128,128)');
});

test('climb per km: metres gained per kilometre, ignoring small noise', () => {
  // 11 samples ~111 m apart northwards (~1.1 km), climbing 3 m each step = 30 m.
  const hill = Array.from({ length: 11 }, (_, i) => ({ lat: 32 + i * 0.001, lon: 34.8, index: i, pace: 300, hr: 150, elevation: 10 + i * 3 }));
  assert.ok(Math.abs(climbPerKm(hill) - 30 / 1.112) < 1);
  const flat = hill.map((s, i) => ({ ...s, elevation: 10 + (i % 2) }));
  assert.equal(climbPerKm(flat), 0);
  assert.equal(climbPerKm(hill.map((s) => ({ ...s, elevation: null }))), 0);
});
