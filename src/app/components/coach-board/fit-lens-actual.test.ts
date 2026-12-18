import assert from 'node:assert/strict';
import test from 'node:test';
import { partsFromBlocks } from './fit-lens-actual.ts';
import { setLang } from '../../i18n/i18n.ts';
import type { StepBlock } from '../../utils/plannedVsActualSummary.ts';

// Dia's FRTK·7×(2m@medium+1m@fast+1m@medium+1m@fast) of 2026-12-14, from the laps the watch recorded (owner 2026-12-18:
// on the board a run already done reads as the assign flow's parts table, not 28 columns of "Rep n").
setLang('he');

const block = (over: Partial<StepBlock>): StepBlock => ({
  key: `b${over.stepIndex ?? 0}-${over.repeat?.iteration ?? 0}`, stepIndex: 0, kind: 'work', repNumber: null, status: 'none', splitLabel: '',
  plannedDistanceKm: null, plannedTimeSeconds: null, actualDistanceKm: null, actualTimeSeconds: null,
  targetUnit: null, targetFast: null, targetSlow: null, oneSided: false, actualPaceSeconds: null, avgHr: null, deviation: null,
  widthPercent: 1, completionShare: 1, partial: false, endedByLap: false, workLabel: 'segment',
  ...over,
});
const ran = (meters: number, seconds: number, hr: number) => ({ actualDistanceKm: meters / 1000, actualTimeSeconds: seconds, actualPaceSeconds: seconds / (meters / 1000), avgHr: hr });

const meters: Record<number, number[]> = {
  5: [414.57, 411.33, 401.89, 414.5, 417.38, 416.7, 401.26],
  6: [231.06, 228.87, 229.4, 220.75, 226.88, 229.68, 229.25],
  7: [212.7, 216.79, 214.79, 215.87, 212.57, 216.76, 214.3],
  8: [238.84, 241.07, 242.81, 244.12, 246.87, 237.64, 246.25],
};
const feel: Record<number, string> = { 5: 'medium', 6: 'fast', 7: 'medium', 8: 'fast' };
// The server lists every pass of a repeat as steps of their own: the step index grows through the rounds.
const numbered = (list: Array<Partial<StepBlock>>) => list.map((over, index) => block({ ...over, stepIndex: index, key: `step-${index}` }));
const blocks: StepBlock[] = numbered([
  { kind: 'warmup', plannedDistanceKm: 3.5, ...ran(3520, 1200, 145) },
  ...[0, 1, 2].flatMap((i) => [
    { plannedDistanceKm: 0.1, repeat: { parentStepIndex: 1, iteration: i + 1, count: 4 }, ...ran(100, [22, 22, 21][i], 165) },
    { kind: 'recovery' as const, plannedTimeSeconds: 60, repeat: { parentStepIndex: 1, iteration: i + 1, count: 4 }, ...ran(178, 60, 166) },
  ]),
  { plannedDistanceKm: 0.1, repeat: { parentStepIndex: 1, iteration: 4, count: 4 }, status: 'not_run' as const },
  ...[0, 1, 2, 3, 4, 5, 6].flatMap((i) => [5, 6, 7, 8].map((step) => ({
    plannedTimeSeconds: step === 5 ? 120 : 60, targetLabel: feel[step],
    repeat: { parentStepIndex: 4, iteration: i + 1, count: 7 }, ...ran(meters[step][i], step === 5 ? 120 : 60, 170),
  }))),
  { kind: 'cooldown', plannedDistanceKm: 3, ...ran(2997, 981, 154) },
]);

test('a run already done reads in the workout\'s order: warm-up, strides, a row per step of the round, cool-down', () => {
  const parts = partsFromBlocks(blocks, null, { totalDistanceKm: 15.03, totalTimeSeconds: 4526, avgHr: 159 });
  assert.deepEqual(parts.rows.map((row) => row.kind), ['warmup', 'strides', 'main', 'main', 'main', 'main', 'cooldown']);
  const [, strides, first, fast] = parts.rows;
  // Three of the four strides, each one under the row; the jog between them is not a rest of the main set.
  assert.match(strides.detail, /3\/4×100/);
  assert.equal(strides.items.length, 4);
  // One amber row per step, its seven rounds under it, named by its feel.
  assert.match(first.label, /7×/);
  assert.match(first.label, /7×2m/);
  assert.equal(first.detail, 'בינוני');
  assert.equal(fast.detail, 'מהיר');
  assert.equal(first.items.length, 7);
  assert.equal(first.items[0].label, 'סבב 1');
  assert.equal(Math.round(first.value.pace ?? 0), 292); // 4:52
  assert.equal(first.value.seconds, 840);
  assert.equal(Math.round(fast.value.pace ?? 0), 263); // 4:23
});

test('the main part sums the rounds only, the whole workout is the watch\'s total', () => {
  const parts = partsFromBlocks(blocks, null, { totalDistanceKm: 15.03, totalTimeSeconds: 4526, avgHr: 159 });
  assert.ok(parts.main);
  assert.equal(parts.main.km?.toFixed(2), '7.67');
  assert.equal(parts.main.seconds, 2100);
  assert.equal(Math.round(parts.main.pace ?? 0), 274); // 4:34
  assert.equal(parts.whole.km, 15.03);
  assert.equal(parts.whole.seconds, 4526);
  assert.equal(Math.round(parts.whole.pace ?? 0), 301); // 5:01
  assert.equal(parts.whole.hr, 159);
});

test('a rest after the reps is its own grey row; a run that is only reps has no separate main part', () => {
  const reps = numbered([0, 1].flatMap((i) => [
    { plannedDistanceKm: 0.8, targetUnit: 'pace' as const, targetFast: 290, targetSlow: 295, targetLabel: 'T', repeat: { parentStepIndex: 0, iteration: i + 1, count: 2 }, ...ran(800, 240, 170) },
    { kind: 'recovery' as const, plannedTimeSeconds: 120, restKind: 'recover' as const, repeat: { parentStepIndex: 0, iteration: i + 1, count: 2 }, ...ran(330, 120, 150) },
  ]));
  const parts = partsFromBlocks(reps, null, {});
  assert.deepEqual(parts.rows.map((row) => row.kind), ['main', 'rest']);
  assert.match(parts.rows[0].label, /2×800m@T/);
  assert.equal(parts.rows[0].detail, '');
  // 5:00 against 4:50–4:55: the bubble says how far, never a bare sign.
  assert.match(parts.rows[0].tip, /איטי מהיעד ב-5s/);
  assert.equal(parts.rows[1].label, 'מנוחה');
  assert.ok(parts.main);
  assert.equal(parts.whole.km?.toFixed(2), '2.26');
});
