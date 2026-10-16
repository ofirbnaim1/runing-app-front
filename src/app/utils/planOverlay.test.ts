import assert from 'node:assert/strict';
import test from 'node:test';
import { bandLabelDetail, buildPlanSpans, labelEvery, placePlanBands } from './planOverlay.ts';

function lap(lapIndex: number, distanceKm: number, workoutStepIndex: number | null) {
  return { lapIndex, distanceKm, workoutStepIndex };
}

function group(stepIndex: number, intensity: string, lapIndexes: number[], overrides: Record<string, unknown> = {}) {
  return { stepIndex, intensity, hasReliableMapping: true, actualLaps: lapIndexes.map((lapIndex) => ({ lapIndex })), ...overrides } as never;
}

// Cumulative metres: lap0 0-2000, lap1 2000-3000, lap2 3000-3400, lap3 3400-4400, lap4 4400-4800, lap5 4800-5800.
const laps = [lap(0, 2, 0), lap(1, 1, 1), lap(2, 0.4, 2), lap(3, 1, 4), lap(4, 0.4, 2), lap(5, 1, 3)];
const inputs = [
  { key: 'step-0', label: 'WU', plannedFastest: null, plannedSlowest: null },
  { key: 'step-1', label: 'R1', plannedFastest: 240, plannedSlowest: 250 },
  { key: 'step-4', label: 'R2', plannedFastest: 240, plannedSlowest: 250 },
  { key: 'step-3', label: 'CD', plannedFastest: null, plannedSlowest: null },
];

test('plan spans follow the cumulative distance of each step group laps', () => {
  const groups = [group(0, 'warmup', [0]), group(1, 'active', [1]), group(2, 'recovery', [2]), group(4, 'active', [3]), group(3, 'cooldown', [5])];
  const spans = buildPlanSpans(laps, groups, inputs);
  assert.deepEqual(spans.map((span) => [span.stepIndex, span.kind, span.startMeters, span.endMeters]), [
    [0, 'warmup', 0, 2000],
    [1, 'work', 2000, 3000],
    [2, 'recovery', 3000, 3400],
    [4, 'work', 3400, 4400],
    [3, 'cooldown', 4800, 5800],
  ]);
  assert.equal(spans[1].label, 'R1');
  assert.equal(spans[1].fastest, 240);
  assert.equal(spans[0].fastest, null);
});

test('a group spans all its laps (a repeat step run in two pieces)', () => {
  const spans = buildPlanSpans(laps, [group(2, 'recovery', [2, 3])], inputs);
  assert.deepEqual([spans[0].startMeters, spans[0].endMeters], [3000, 4400]);
});

test('steps without laps or a reliable mapping are left out; laps link by workoutStepIndex as a fallback', () => {
  const groups = [group(0, 'warmup', []), group(1, 'active', [1], { hasReliableMapping: false }), group(9, 'cooldown', [])];
  const spans = buildPlanSpans(laps, groups, inputs);
  assert.deepEqual(spans.map((span) => span.stepIndex), [0]);
  assert.equal(spans[0].endMeters, 2000); // warm-up found through lap.workoutStepIndex === 0
});

test('bands are placed in km, or in minutes through the stream distance to time map', () => {
  const spans = buildPlanSpans(laps, [group(1, 'active', [1])], inputs);
  const stream = [{ t: 0, d: 0 }, { t: 600, d: 2000 }, { t: 900, d: 3000 }];
  const distance = placePlanBands(spans, 'distance', stream);
  assert.deepEqual([distance[0].startX, distance[0].endX], [2, 3]);
  const time = placePlanBands(spans, 'time', stream);
  assert.deepEqual([time[0].startX, time[0].endX], [10, 15]);
  assert.deepEqual(placePlanBands(spans, 'time', [{ t: 0 }]), []);
});

test('labels degrade with column width: full, short, none; thinned when columns are narrow', () => {
  assert.equal(bandLabelDetail(80), 'full');
  assert.equal(bandLabelDetail(30), 'short');
  assert.equal(bandLabelDetail(10), 'none');
  assert.equal(labelEvery(60, 30), 1);
  assert.equal(labelEvery(14, 30), 3);
  assert.equal(labelEvery(0, 30), 1);
});
