import assert from 'node:assert/strict';
import test from 'node:test';
import { buildRacePlan, MARATHON_KM } from './raceCalculator.ts';
import { groupPlanRows, mapWithLimit, runnersToText } from './raceGroup.ts';

test('a marathon per-km plan groups into 9 blocks of 5 km', () => {
  const plan = buildRacePlan({ distanceKm: MARATHON_KM, goalSeconds: 3 * 3600, strategy: 'even', segmentKm: 1 });
  assert.ok(plan.ok);
  const groups = groupPlanRows(plan.rows, 5);
  assert.equal(groups.length, 9);
  assert.equal(groups[0].rows.length, 5);
  assert.equal(groups[8].endKm, MARATHON_KM);
  assert.equal(groups[8].cumulativeSeconds, 3 * 3600);
  assert.equal(groups.reduce((sum, g) => sum + g.segmentSeconds, 0), 3 * 3600);
});

test('a 10K plan has 2 blocks and a 5K plan one', () => {
  const ten = buildRacePlan({ distanceKm: 10, goalSeconds: 2400, strategy: 'even', segmentKm: 1 });
  const five = buildRacePlan({ distanceKm: 5, goalSeconds: 1200, strategy: 'even', segmentKm: 1 });
  assert.ok(ten.ok && five.ok);
  assert.equal(groupPlanRows(ten.rows).length, 2);
  assert.equal(groupPlanRows(five.rows).length, 1);
});

test('mapWithLimit keeps order and respects the limit', async () => {
  let running = 0;
  let peak = 0;
  const out = await mapWithLimit([1, 2, 3, 4, 5, 6], 2, async (n) => {
    running++;
    peak = Math.max(peak, running);
    await new Promise((r) => setTimeout(r, 5));
    running--;
    return n * 2;
  });
  assert.deepEqual(out, [2, 4, 6, 8, 10, 12]);
  assert.ok(peak <= 2);
});

test('runnersToText lists every runner', () => {
  const text = runnersToText('10K', [{ name: 'A', seconds: 2400, paceSecondsPerKm: 240, vdot: 50 }, { name: 'B', seconds: 3000, paceSecondsPerKm: 300, vdot: null }]);
  assert.match(text, /A: 40:00 \(4:00\//);
  assert.match(text, /B: 50:00/);
  assert.match(text, /VDOT 50\.0/);
});
