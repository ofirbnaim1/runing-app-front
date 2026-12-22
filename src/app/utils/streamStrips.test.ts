import assert from 'node:assert/strict';
import test from 'node:test';
import { buildScrubTrack } from './streamOverlay.ts';
import type { PlanStepSpan } from './planOverlay.ts';
import {
  availableStripMetrics,
  axisTicks,
  buildStripSeries,
  climbMeters,
  indexAtRatio,
  kmSegments,
  matchSegment,
  normalizeRange,
  planSegments,
  rangeStats,
  segmentAt,
  stepSegment,
  stripAreaPath,
  stripPath,
  stripValueAt,
  stripY,
  snapStripScale,
  trackDomain,
  xAtIndex,
} from './streamStrips.ts';

// 3 km, one point every 10 m and 3 s (5:00/km), HR rising, cadence 170, flat first km then a 4% climb.
const points = Array.from({ length: 301 }, (_, i) => {
  const d = i * 10;
  return { t: i * 3, d, pace: 300, hr: 140 + Math.floor(i / 20), cad: 170, alt: d < 1000 ? 50 : 50 + (d - 1000) * 0.04 };
});
const distance = buildScrubTrack(points, 'distance');
const time = buildScrubTrack(points, 'time');

test('strips exist for metrics with at least two samples, in a fixed order', () => {
  assert.deepEqual(availableStripMetrics(points), ['pace', 'hr', 'elevation', 'cadence']);
  assert.deepEqual(availableStripMetrics(points.map((p) => ({ ...p, cad: undefined, hr: 0 }))), ['pace', 'elevation']);
});

test('the domain follows the zoom, the pointer maps back to a stream index', () => {
  assert.deepEqual(trackDomain(distance, null), { min: 0, max: 3 });
  assert.deepEqual(trackDomain(time, null), { min: 0, max: 15 });
  const zoomed = trackDomain(distance, { start: 100, end: 200 })!;
  assert.deepEqual(zoomed, { min: 1, max: 2 });
  assert.equal(indexAtRatio(distance, zoomed, 0), 100);
  assert.equal(indexAtRatio(distance, zoomed, 0.5), 150);
  assert.equal(indexAtRatio(distance, zoomed, 7), 200, 'clamped to the right edge');
  // The same index sits at the same place in km and in minutes.
  assert.equal(xAtIndex(distance, 150), 1.5);
  assert.equal(xAtIndex(time, 150), 7.5);
  assert.equal(trackDomain({ xs: [0], indexes: [0] }, null), null);
});

test('a selection is normalised whichever way it was dragged', () => {
  assert.deepEqual(normalizeRange(40, 10), { start: 10, end: 40 });
  assert.deepEqual(normalizeRange(10, 40), { start: 10, end: 40 });
});

test('stats of a stretch: distance, time, moving pace, time-weighted means and climb', () => {
  const flat = rangeStats(points, { start: 0, end: 100 });
  assert.equal(flat.distanceMeters, 1000);
  assert.equal(flat.seconds, 300);
  assert.equal(flat.pace, 300);
  assert.equal(flat.cadence, 170);
  assert.equal(flat.climb, 0);
  const hill = rangeStats(points, { start: 100, end: 300 });
  assert.equal(Math.round(hill.climb!), 80);
  assert.ok(hill.hr! > flat.hr!);
});

test('standing still does not slow the moving pace', () => {
  // 30 s standing (no pace, no distance) in the middle of 1 km at 5:00/km.
  const stop = points.slice(0, 101).map((p, i) => (i <= 50 ? p : { ...p, t: p.t + 30 }));
  const withStop = [...stop.slice(0, 51), { t: 165, d: 500, hr: 120 }, ...stop.slice(51)];
  const stats = rangeStats(withStop, { start: 0, end: withStop.length - 1 });
  assert.equal(stats.seconds, 330);
  assert.equal(stats.distanceMeters, 1000);
  assert.ok(Math.abs(stats.pace! - 300) < 16, `pace ${stats.pace}`);
});

test('the climb ignores barometer noise under 2 m', () => {
  assert.equal(climbMeters([10, 11, 10, 11.5, 10, 11]), 0);
  assert.equal(climbMeters([10, 12, 11, 13, 15]), 5);
  assert.equal(climbMeters([20, 10, 14]), 4);
});

test('stats leave out what the stream does not carry', () => {
  const bare = points.map(({ t, d }) => ({ t, d }));
  const stats = rangeStats(bare, { start: 0, end: 100 });
  assert.equal(stats.distanceMeters, 1000);
  assert.equal(stats.pace, null);
  assert.equal(stats.hr, null);
  assert.equal(stats.climb, null);
});

test('strip series: pace is drawn fast-up, a gap breaks the line, elevation gets an area', () => {
  const domain = trackDomain(distance, null)!;
  const pace = buildStripSeries(points, distance, 'pace', domain, 60)!;
  assert.equal(pace.inverted, true);
  assert.ok(stripY(pace, pace.min, 50) < stripY(pace, pace.max, 50), 'faster is higher');
  assert.ok(pace.max - pace.min >= 20, 'a steady pace still gets a readable span');
  const gappy = points.map((p, i) => (i > 100 && i < 150 ? { ...p, hr: undefined } : p));
  const hr = buildStripSeries(gappy, distance, 'hr', domain, 60)!;
  assert.ok(hr.buckets.some((bucket) => bucket === null));
  assert.equal((stripPath(hr, domain, 300, 50).match(/M/g) ?? []).length, 2);
  const elevation = buildStripSeries(points, distance, 'elevation', domain, 60)!;
  assert.match(stripAreaPath(elevation, domain, 300, 50), /Z$/);
  assert.ok(stripY(elevation, elevation.max, 50) < stripY(elevation, elevation.min, 50), 'higher is higher');
});

test('a pace spike does not flatten the pace strip', () => {
  const spiky = points.map((p, i) => (i === 40 ? { ...p, pace: 2400 } : p));
  const series = buildStripSeries(spiky, distance, 'pace', trackDomain(distance, null)!, 60)!;
  assert.ok(series.max < 400, `max ${series.max}`);
});

test('point values are lightly averaged', () => {
  assert.equal(stripValueAt(points, 0, 'pace'), 300);
  assert.equal(stripValueAt(points, 150, 'cadence'), 170);
  assert.equal(stripValueAt(points.map((p, i) => (i === 10 ? { ...p, alt: undefined } : p)), 10, 'elevation'), 50);
  assert.equal(stripValueAt(points, 999, 'hr'), null);
});

test('ticks stay readable and follow the zoom', () => {
  assert.deepEqual(axisTicks({ min: 0, max: 3 }, 'distance').map((tick) => tick.label), ['0.0', '0.5', '1.0', '1.5', '2.0', '2.5', '3.0']);
  assert.deepEqual(axisTicks({ min: 0, max: 12.4 }, 'distance').map((tick) => tick.label), ['0', '5', '10']);
  assert.deepEqual(axisTicks({ min: 1, max: 2 }, 'distance').map((tick) => tick.label), ['1.0', '1.2', '1.4', '1.6', '1.8', '2.0']);
  assert.deepEqual(axisTicks({ min: 0, max: 15 }, 'time').map((tick) => tick.label), ['0:00', '5:00', '10:00', '15:00']);
  assert.deepEqual(axisTicks({ min: 0, max: 95 }, 'time').map((tick) => tick.label), ['0:00', '20:00', '40:00', '1:00:00', '1:20:00']);
});

test('side values are round, never more than the strip holds (owner 2026-11-30)', () => {
  const labels = (series: Parameters<typeof snapStripScale>[0], max: number) => snapStripScale(series, max).ticks.map((tick) => tick.label);
  assert.deepEqual(labels({ metric: 'pace', min: 250, max: 330 }, 4), ['4:00', '4:30', '5:00', '5:30']);
  assert.deepEqual(labels({ metric: 'hr', min: 120, max: 175 }, 4), ['120', '140', '160', '180']);
  assert.deepEqual(labels({ metric: 'hr', min: 120, max: 175 }, 2), ['100', '200']);
  assert.deepEqual(labels({ metric: 'hr', min: 89, max: 178 }, 4), ['80', '120', '160', '200']);
});

test('the side scale starts and ends on a labelled value with equal gaps, like Garmin (owner 2026-12-22)', () => {
  // Heart rate 72..183: before, the strip ran 72..183 with labels at 100 and 150 only, so the gap under 100 looked
  // shorter than the gap from 100 to 150.
  const hr = snapStripScale({ metric: 'hr', min: 72, max: 183 }, 4);
  assert.deepEqual(hr.ticks.map((tick) => tick.label), ['50', '100', '150', '200']);
  assert.equal(hr.series.min, hr.ticks[0].value);
  assert.equal(hr.series.max, hr.ticks[hr.ticks.length - 1].value);
  const pace = snapStripScale({ metric: 'pace', min: 252, max: 331 }, 5);
  assert.equal(pace.series.min, pace.ticks[0].value);
  assert.equal(pace.series.max, pace.ticks[pace.ticks.length - 1].value);
  for (const scale of [hr, pace]) {
    const gaps = scale.ticks.slice(1).map((tick, at) => tick.value - scale.ticks[at].value);
    assert.ok(gaps.every((gap) => gap === gaps[0]), `uneven gaps ${gaps}`);
    assert.ok(scale.ticks.length <= (scale === hr ? 4 : 5));
  }
  assert.deepEqual(snapStripScale({ metric: 'cadence', min: 170, max: 170 }, 4).ticks, []);
});

test('a tap selects the planned step, numbering only the work reps', () => {
  const plan: PlanStepSpan[] = [
    { key: 'step-0', stepIndex: 0, kind: 'warmup', label: 'WU', fastest: null, slowest: null, startMeters: 0, endMeters: 1000 },
    { key: 'step-1', stepIndex: 1, kind: 'work', label: 'R1', fastest: 240, slowest: 250, startMeters: 1000, endMeters: 1400 },
    { key: 'step-2', stepIndex: 2, kind: 'recovery', label: '', fastest: null, slowest: null, startMeters: 1400, endMeters: 1600 },
    { key: 'step-3', stepIndex: 3, kind: 'work', label: 'R2', fastest: 240, slowest: 250, startMeters: 1600, endMeters: 2000 },
    { key: 'step-4', stepIndex: 4, kind: 'cooldown', label: 'CD', fastest: null, slowest: null, startMeters: 2000, endMeters: 3000 },
  ];
  const segments = planSegments(plan, distance);
  assert.deepEqual(segments.map((s) => [s.kind, s.number]), [['warmup', null], ['work', 1], ['recovery', null], ['work', 2], ['cooldown', null]]);
  assert.deepEqual(segmentAt(segments, 120)!.range, { start: 100, end: 140 });
  assert.equal(segmentAt(segments, 140)!.kind, 'recovery', 'a shared boundary belongs to the later step');
  assert.equal(matchSegment(segments, { start: 160, end: 200 })!.number, 2);
  assert.equal(matchSegment(segments, { start: 161, end: 200 }), null);
  assert.equal(stepSegment(segments, { start: 100, end: 140 }, 1)!.kind, 'recovery');
  assert.equal(stepSegment(segments, { start: 0, end: 100 }, -1)!.kind, 'warmup', 'stops at the first');
  assert.equal(stepSegment(segments, null, 1)!.kind, 'warmup');
  assert.equal(stepSegment(segments, { start: 105, end: 120 }, 1)!.kind, 'recovery');
});

test('without a plan a tap selects the kilometre', () => {
  const kms = kmSegments(distance);
  assert.deepEqual(kms.map((s) => s.number), [1, 2, 3]);
  assert.deepEqual(kms[1].range, { start: 100, end: 200 });
  // A last 50 m is too short to be its own segment.
  const longer = buildScrubTrack([...points, { t: 906, d: 3050, pace: 300 }], 'distance');
  assert.equal(kmSegments(longer).length, 3);
  assert.equal(kmSegments({ xs: [], indexes: [] }).length, 0);
});
