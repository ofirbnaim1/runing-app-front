import assert from 'node:assert/strict';
import test from 'node:test';
import type { ManualSplitsDto, WorkoutLapDto } from '../api/contracts.ts';
import type { StepBlock } from './plannedVsActualSummary.ts';
import { splitSegmentKms } from './workoutReview.ts';
import {
  gapText, treadmillStream, parseSpeed, segmentsRequest, segmentsTotalKm, stepSpeed, totalFactor, totalRequest, treadmillGroups, watchKmOver, formatSpeed,
} from './treadmillSplits.ts';

// Treadmill paces typed by the athlete (owner 2026-12-09, Michael Bondovsky's TMPO on a treadmill was the first case).

const lap = (lapIndex: number, distanceKm: number, timeSeconds: number): WorkoutLapDto => ({
  lapIndex, distanceKm, time: '', timeSeconds, avgHr: 140, avgPace: '', workoutStepIndex: null, lapTrigger: 'manual', intensity: 'active',
});

const block = (over: Partial<StepBlock>): StepBlock => ({
  key: `b${over.stepIndex}`, stepIndex: 0, kind: 'work', repNumber: null, status: 'in_range', splitLabel: '', plannedDistanceKm: null,
  plannedTimeSeconds: null, actualDistanceKm: null, actualTimeSeconds: null, targetUnit: null, targetFast: null, targetSlow: null,
  oneSided: false, actualPaceSeconds: null, avgHr: null, deviation: null, widthPercent: 0, completionShare: null, partial: false,
  endedByLap: false, workLabel: 'rep', ...over,
});

const title = (count: number) => `${count}×10m@T`;

test('the editor groups follow the workout: warm-up, Strides, main block, recoveries (optional), cool-down', () => {
  const blocks = [
    block({ stepIndex: 0, kind: 'warmup', laps: [lap(0, 3, 1200)] }),
    block({ stepIndex: 1, plannedDistanceKm: 0.1, laps: [lap(1, 0.09, 20)] }),
    block({ stepIndex: 2, kind: 'recovery', laps: [lap(2, 0.15, 60)] }),
    block({ stepIndex: 3, repNumber: 1, repeat: { parentStepIndex: 5, iteration: 1, count: 2 }, targetUnit: 'pace', targetFast: 260, targetSlow: 270, laps: [lap(3, 2.1, 600)] }),
    block({ stepIndex: 4, kind: 'recovery', laps: [lap(4, 0.2, 120)] }),
    block({ stepIndex: 6, repNumber: 2, repeat: { parentStepIndex: 5, iteration: 2, count: 2 }, laps: [lap(5, 2.1, 600), lap(6, 0.01, 3)] }),
    block({ stepIndex: 7, kind: 'cooldown', laps: [lap(7, 1.5, 600)] }),
  ];
  const groups = treadmillGroups(blocks, [], null, title);
  assert.deepEqual(groups.map((group) => group.key), ['warmup', 'strides', 'main-5', 'recovery', 'cooldown']);
  assert.equal(groups[1].title, 'Strides · 1');
  assert.equal(groups[2].title, '2×10m@T');
  assert.match(groups[2].segments[0].name, /(חזרה|Rep) 1/);
  // The jog after a stride stays with the watch; the recovery after rep 1 is listed and optional.
  assert.equal(groups[3].segments.length, 1);
  assert.match(groups[3].segments[0].name, /1/);
  assert.equal(groups[3].optional, true);
  // A lap under 15 s is never sent.
  assert.deepEqual(groups[2].segments[1].laps.map((entry) => entry.lapIndex), [5]);
  assert.deepEqual(groups[2].segments[0].target, { fast: 260, slow: 270 });
});

test('a run without a plan lists its laps', () => {
  const groups = treadmillGroups([], [lap(1, 1, 300), lap(0, 1, 290), lap(2, 0.01, 4)], null, title);
  assert.equal(groups.length, 1);
  assert.deepEqual(groups[0].segments.map((segment) => segment.laps[0].lapIndex), [0, 1]);
});

test('typed values parse within the treadmill bounds', () => {
  assert.equal(parseSpeed('13.4', 'kmh'), 13.4);
  assert.equal(parseSpeed('13,4', 'kmh'), 13.4);
  assert.equal(parseSpeed('2.5', 'kmh'), null);
  assert.equal(parseSpeed('31', 'kmh'), null);
  assert.equal(parseSpeed('abc', 'kmh'), null);
  assert.equal(parseSpeed('4:00', 'pace'), 15);
  assert.equal(parseSpeed('1:59', 'pace'), null);
  assert.equal(parseSpeed('20:01', 'pace'), null);
  assert.equal(parseSpeed('4:6', 'pace'), null);
  assert.equal(formatSpeed(15, 'pace'), '4:00');
  assert.equal(formatSpeed(13.44, 'kmh'), '13.4');
});

test('the steppers move 0.1 km/h or 1 s, and an empty row starts at the watch × 1.08', () => {
  assert.equal(stepSpeed(13.4, 'kmh', 1, 12), 13.5);
  assert.equal(stepSpeed(13.4, 'kmh', -1, 12), 13.3);
  assert.equal(stepSpeed(15, 'pace', 1, 12), 3600 / 241);
  assert.equal(stepSpeed(null, 'kmh', 1, 12.5), 13.5);
});

test('only a rep gets a judgement, with a 5 s tolerance', () => {
  const target = { fast: 260, slow: 270 };
  assert.equal(gapText(272, target)?.tone, 'good');
  assert.match(gapText(280, target)?.text ?? '', /10/);
  assert.equal(gapText(280, target)?.tone, 'slow');
  assert.equal(gapText(250, target)?.tone, 'fast');
  assert.equal(gapText(250, null), null);
});

test('a segment speed spreads over its laps by their time', () => {
  const groups = treadmillGroups([], [lap(0, 1.8, 300), lap(1, 1.8, 600)], null, title);
  const [first, second] = groups[0].segments;
  const request = segmentsRequest(groups, { [first.key]: 12, [second.key]: null });
  assert.deepEqual(request.laps, [{ lapIndex: 0, distanceKm: 1 }]);
});

// Reported 2026-12-16 (Daya, INTV 6×800 treadmill): the per-segment total was not shown, so a wrong total (15.77 for
// paces summing 14.44) went unnoticed. The sheet shows the sum the server stores: typed laps + untouched watch laps.
test('"per segment" shows the total its paces make: typed laps plus the untouched watch laps', () => {
  const laps = [lap(0, 1.8, 300), lap(1, 1.8, 600), lap(2, 0.01, 4)];
  const groups = treadmillGroups([], laps, null, title);
  const [first, second] = groups[0].segments;
  assert.equal(segmentsTotalKm(groups, { [first.key]: null, [second.key]: null }, laps, null), null);
  // 12 km/h over 300 s = 1.0, the 600 s lap keeps the watch's 1.8, the 4 s lap its 0.01.
  assert.equal(segmentsTotalKm(groups, { [first.key]: 12, [second.key]: null }, laps, null), 2.81);
  // A lap saved before counts its watch distance, not the saved treadmill one, when it is cleared now.
  const manual: ManualSplitsDto = { savedAt: '', applied: true, watchTotalDistanceKm: 3.61, laps: [{ lapIndex: 1, distanceKm: 2, watchDistanceKm: 1.8 }] };
  const shown = [lap(0, 1.8, 300), lap(1, 2, 600), lap(2, 0.01, 4)];
  assert.equal(segmentsTotalKm(groups, { [first.key]: 12, [second.key]: null }, shown, manual), 2.81);
});

test('"total only" scales every editable lap, keeping the short ones', () => {
  const laps = [lap(0, 2, 600), lap(1, 2, 600), lap(2, 0.02, 5)];
  const factor = totalFactor(4.42, laps, null);
  assert.ok(factor != null && Math.abs(factor - 1.1) < 1e-9);
  assert.deepEqual(totalRequest(factor!, laps, null).laps, [{ lapIndex: 0, distanceKm: 2.2 }, { lapIndex: 1, distanceKm: 2.2 }]);
  assert.equal(totalFactor(0.01, laps, null), null);
  assert.equal(totalFactor(100, laps, null), null);
});

test('the watch distance is read back from the saved splits', () => {
  const manual: ManualSplitsDto = { savedAt: '', applied: true, watchTotalDistanceKm: 4, laps: [{ lapIndex: 0, distanceKm: 2.2, watchDistanceKm: 2 }] };
  assert.equal(watchKmOver([{ lapIndex: 0, distanceKm: 2.2 }, { lapIndex: 1, distanceKm: 1 }], manual), 3);
  assert.equal(watchKmOver([{ lapIndex: 1, distanceKm: 1 }], manual), null);
  const groups = treadmillGroups([], [lap(0, 2.2, 600)], manual, title);
  assert.equal(groups[0].segments[0].watchKm, 2);
  assert.equal(groups[0].segments[0].savedSpeed, 13.2);
});

test('the stream pace follows the treadmill lap by lap; heart rate stays the watch\'s; the watch view is untouched', () => {
  const laps = [lap(0, 1, 300), lap(1, 2, 600)];
  const manual: ManualSplitsDto = {
    savedAt: '', applied: true, watchTotalDistanceKm: 2.6,
    laps: [{ lapIndex: 0, distanceKm: 1, watchDistanceKm: 0.8 }, { lapIndex: 1, distanceKm: 2, watchDistanceKm: 1.8 }],
  };
  const stream = {
    activityId: 'a', hasStream: true, hasGps: false, sampleIntervalSeconds: 1, splits: [],
    points: [{ t: 100, pace: 375, hr: 150 }, { t: 400, pace: 333, hr: 160 }, { t: 500, pace: null, hr: 161 }],
  };
  const scaled = treadmillStream(stream, laps, manual);
  assert.equal(scaled.points[0].pace, 300);
  assert.equal(Math.round(scaled.points[1].pace!), 300);
  assert.equal(scaled.points[1].hr, 160);
  assert.equal(scaled.points[2].pace, null);
  assert.equal(treadmillStream(stream, laps, { ...manual, applied: false }), stream);
});

// Reported 2026-12-09: the pace line followed the treadmill but the distance axis still ended at the watch's 13.35 km.
test('the stream distance axis follows the treadmill: each lap\'s watch metres are stretched to the typed ones', () => {
  const laps = [lap(0, 1, 300), lap(1, 0.2, 60), lap(2, 2, 600)];
  const manual: ManualSplitsDto = {
    savedAt: '', applied: true, watchTotalDistanceKm: 2.8,
    laps: [{ lapIndex: 0, distanceKm: 1, watchDistanceKm: 0.8 }, { lapIndex: 2, distanceKm: 2, watchDistanceKm: 1.8 }],
  };
  const stream = {
    activityId: 'a', hasStream: true, hasGps: false, sampleIntervalSeconds: 1, splits: [],
    points: [{ t: 0, d: 0, pace: 375 }, { t: 300, d: 800, pace: 375 }, { t: 360, d: 1000, pace: 300 }, { t: 960, d: 2800, pace: 333 }, { t: 961, d: null, pace: null }],
  };
  const scaled = treadmillStream(stream, laps, manual);
  assert.deepEqual(scaled.points.map((point) => point.d == null ? null : Math.round(point.d)), [0, 1000, 1200, 3200, null]);
  // The untyped lap in between keeps its own metres and pace.
  assert.equal(scaled.points[2].pace, 300);
});

// Owner 2026-12-09: "תכנון מול ביצוע" splits a rep longer than a km into km columns read from the stream by distance.
// Michael's 10-min reps (1.22 + 1.06 km typed) stayed at the watch's 5:21 there while the score followed the treadmill.
test('the plan-vs-execution km columns of a long rep read the typed paces', () => {
  const laps = [lap(0, 2, 600)];
  const manual: ManualSplitsDto = {
    savedAt: '', applied: true, watchTotalDistanceKm: 2,
    laps: [{ lapIndex: 0, distanceKm: 2.4, watchDistanceKm: 2 }],
  };
  const points = Array.from({ length: 601 }, (_, t) => ({ t, d: (t / 600) * 2000, pace: 300 }));
  const stream = { activityId: 'a', hasStream: true, hasGps: false, sampleIntervalSeconds: 1, splits: [], points };
  const rows = splitSegmentKms(treadmillStream(stream, laps, manual).points, { startMeters: 0, endMeters: 2400 });
  assert.deepEqual(rows.map((row) => Math.round(row.paceSeconds)), [250, 250, 250]);
});
