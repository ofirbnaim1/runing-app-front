import assert from 'node:assert/strict';
import test from 'node:test';
import { setLang } from '../i18n/i18n.ts';
import {
  availableStreamMetrics,
  cellAtKm,
  describeTimeGap,
  GRID_STEP_KM,
  mainSetStartKm,
  metricRange,
  niceTicks,
  snapRange,
  resampleRun,
} from './compareStreams.ts';

/** A steady run: one point every 10 m at `pace` s/km, HR rising with the distance. */
function steady(meters: number, pace: number, extra: { hr?: boolean; gps?: boolean } = {}) {
  const points = [];
  for (let d = 0; d <= meters; d += 10) {
    points.push({
      t: (d / 1000) * pace,
      d,
      hr: extra.hr === false ? null : 140 + d / 100,
      alt: 20,
      cad: 0,
      lat: extra.gps === false ? null : 32 + d / 1e6,
      lon: extra.gps === false ? null : 34.8,
    });
  }
  return points;
}

test('resampleRun puts a run on the 20 m grid with its pace, HR and position', () => {
  const run = resampleRun('a', steady(1000, 300));
  assert.ok(run);
  assert.equal(run.seconds.length, Math.round(1 / GRID_STEP_KM) + 1);
  assert.equal(run.seconds[0], 0);
  assert.ok(Math.abs((run.seconds[50] ?? 0) - 300) < 1e-6);
  assert.ok(Math.abs((run.values.pace[25] ?? 0) - 300) < 1e-6);
  assert.ok(Math.abs((run.values.hr[25] ?? 0) - 145) < 0.5);
  // A cadence of 0 is no cadence.
  assert.ok(run.values.cadence.every((value) => value === null));
  assert.ok(run.lat[10] !== null);
});

test('resampleRun with an offset starts the grid at the main set', () => {
  const run = resampleRun('a', steady(2000, 300), 1);
  assert.ok(run);
  assert.equal(run.seconds[0], 0);
  assert.equal(run.seconds.length, Math.round(1 / GRID_STEP_KM) + 1);
  assert.equal(resampleRun('a', steady(500, 300), 1), null);
  assert.equal(resampleRun('a', []), null);
});

test('mainSetStartKm adds up the steps before the first rep', () => {
  const comparison = {
    splitSeries: [
      { role: 'warmup', values: [{ activityId: 'a', actualDistanceKm: 2.5 }, { activityId: 'b', actualDistanceKm: 2.4 }] },
      { role: 'work', values: [{ activityId: 'a', actualDistanceKm: 1 }] },
    ],
  } as never;
  assert.equal(mainSetStartKm(comparison, 'a'), 2.5);
  assert.equal(mainSetStartKm(comparison, 'b'), null);
  assert.equal(mainSetStartKm({ splitSeries: [] } as never, 'a'), null);
});

test('describeTimeGap reads the run against the reference at one distance', () => {
  setLang('he');
  const fast = resampleRun('fast', steady(1000, 290));
  const slow = resampleRun('slow', steady(1000, 300));
  assert.ok(fast && slow);
  const cell = cellAtKm(1);
  const ahead = describeTimeGap(fast, slow, cell);
  assert.equal(ahead?.ahead, true);
  assert.match(ahead?.text ?? '', /10s/);
  assert.match(ahead?.text ?? '', /לפני/);
  assert.equal(describeTimeGap(slow, fast, cell)?.ahead, false);
  assert.match(describeTimeGap(slow, slow, cell)?.text ?? '', /ייחוס/);
  assert.equal(describeTimeGap(fast, slow, 999), null);
  // Streams whose first sample is a few metres in still get a clock.
  const late = resampleRun('late', steady(1000, 290).slice(1));
  assert.ok(late);
  assert.equal(describeTimeGap(late, slow, cell)?.ahead, true);
});

test('availableStreamMetrics and metricRange skip what no run carries', () => {
  const run = resampleRun('a', steady(1000, 300, { hr: false }));
  assert.ok(run);
  assert.deepEqual(availableStreamMetrics([run]), ['pace', 'elevation']);
  assert.equal(metricRange([run], 'hr'), null);
  const pace = metricRange([run], 'pace');
  assert.ok(pace && pace.lo < 300 && pace.hi > 300);
});

test('the compare scale starts and ends on a labelled value, like Garmin (owner 2026-12-22)', () => {
  const range = snapRange({ lo: 118, hi: 181 }, 'hr');
  const ticks = niceTicks(range, 'hr');
  assert.equal(ticks[0], range.lo);
  assert.equal(ticks[ticks.length - 1], range.hi);
  const gaps = ticks.slice(1).map((tick, at) => tick - ticks[at]);
  assert.ok(gaps.every((gap) => gap === gaps[0]));
});

test('niceTicks lands on round values', () => {
  assert.deepEqual(niceTicks({ lo: 223, hi: 365 }, 'pace'), [240, 300, 360]);
  assert.deepEqual(niceTicks({ lo: 136, hi: 181 }, 'hr'), [140, 160, 180]);
});
