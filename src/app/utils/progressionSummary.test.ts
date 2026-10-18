import assert from 'node:assert/strict';
import test from 'node:test';
import { buildProgressionSummary, showableSummary } from './progressionSummary.ts';

const span = (startMeters: number, endMeters: number, fastest: number | null, slowest: number | null, kind = 'work') =>
  ({ key: `${startMeters}`, stepIndex: 0, kind, label: '', fastest, slowest, startMeters, endMeters }) as never;
const km = (seconds: number) => ({ distanceMeters: 1000, timeSeconds: seconds });

test('averages only the km inside work segments and compares with the target', () => {
  const splits = [km(360), km(330), km(300), km(290), km(280)];
  const summary = buildProgressionSummary(splits, [span(0, 1000, null, null, 'warmup'), span(1000, 3000, 310, 320), span(3000, 5000, 280, 290)]);
  assert.ok(summary);
  assert.equal(summary.segments, 2);
  assert.equal(Math.round(summary.actualSeconds), 300);
  assert.equal(Math.round(summary.targetSeconds as number), 300);
  assert.equal(Math.round(summary.deltaSeconds as number), 0);
});

test('a partial overlap is weighted by distance', () => {
  const summary = buildProgressionSummary([km(300), km(240)], [span(500, 1500, 270, 270)]);
  assert.equal(Math.round(summary?.actualSeconds ?? 0), 270);
});

test('no work segments or no splits gives null; no target gives a null delta', () => {
  assert.equal(buildProgressionSummary([km(300)], []), null);
  assert.equal(buildProgressionSummary([], [span(0, 1000, 300, 300)]), null);
  const noTarget = buildProgressionSummary([km(300)], [span(0, 1000, null, null)]);
  assert.equal(noTarget?.deltaSeconds, null);
});

test('showableSummary needs a target pace on the work segments; unplanned runs show nothing', () => {
  assert.equal(showableSummary(buildProgressionSummary([km(300)], undefined)), null);
  assert.equal(showableSummary(buildProgressionSummary([km(300)], [span(0, 1000, null, null)])), null);
  assert.ok(showableSummary(buildProgressionSummary([km(300)], [span(0, 1000, 300, 300)])));
});
