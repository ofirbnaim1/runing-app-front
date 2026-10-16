import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildRacePlan,
  formatClock,
  paceKmToMile,
  paceToSpeedKmh,
  parseClock,
  parseDistanceKm,
  parseSpeed,
  planToText,
  speedKmhToPace,
  timesAtPace,
  HALF_MARATHON_KM,
  MARATHON_KM,
} from './raceCalculator.ts';

test('parseClock and formatClock round trip and reject bad input', () => {
  assert.equal(parseClock('19:57'), 1197);
  assert.equal(parseClock('1:45:30'), 6330);
  assert.equal(parseClock('45:10.4'), 2710);
  assert.equal(parseClock('75:00'), 4500);
  assert.equal(parseClock('1:75:00'), null);
  assert.equal(parseClock('abc'), null);
  assert.equal(parseClock('90'), null);
  assert.equal(parseClock('0:00'), null);
  assert.equal(formatClock(1197), '19:57');
  assert.equal(formatClock(6330), '1:45:30');
  assert.equal(formatClock(59), '0:59');
});

test('pace, speed and mile conversions', () => {
  assert.equal(paceToSpeedKmh(300), 12);
  assert.equal(speedKmhToPace(12), 300);
  assert.equal(Math.round(paceKmToMile(300)), 483);
  assert.equal(parseSpeed('12,5'), 12.5);
  assert.equal(parseSpeed('0'), null);
  assert.equal(parseDistanceKm('21,1'), 21.1);
  assert.equal(parseDistanceKm('0.1'), null);
  assert.deepEqual(timesAtPace(300).map((row) => [row.key, row.seconds]), [
    ['5k', 1500], ['10k', 3000], ['15k', 4500], ['half', 6329], ['marathon', 12659],
  ]);
});

test('even plan: per-km rows add up to the goal and end exactly on it', () => {
  const plan = buildRacePlan({ distanceKm: 10, goalSeconds: 3000, strategy: 'even' });
  assert.ok(plan.ok);
  assert.equal(plan.rows.length, 10);
  assert.equal(plan.rows[0].paceSecondsPerKm, 300);
  assert.equal(plan.rows[9].cumulativeSeconds, 3000);
  assert.equal(plan.rows.reduce((sum, row) => sum + row.segmentSeconds, 0), 3000);
  assert.equal(plan.firstHalfSeconds, 1500);
  assert.equal(plan.bandSeconds, 3);
});

test('negative split: second half is the requested seconds per km faster', () => {
  const plan = buildRacePlan({ distanceKm: 10, goalSeconds: 3000, strategy: 'negative', negativeSplitSecPerKm: 10 });
  assert.ok(plan.ok);
  assert.equal(plan.firstHalfPace, 305);
  assert.equal(plan.secondHalfPace, 295);
  assert.equal(plan.firstHalfSeconds, 1525);
  assert.equal(plan.secondHalfSeconds, 1475);
  assert.equal(plan.rows[0].paceSecondsPerKm, 305);
  assert.equal(plan.rows[9].paceSecondsPerKm, 295);
  assert.equal(plan.rows[9].cumulativeSeconds, 3000);
});

test('custom first half sets both half paces; invalid first half is rejected', () => {
  const plan = buildRacePlan({ distanceKm: 10, goalSeconds: 3000, strategy: 'custom', firstHalfSeconds: 1450 });
  assert.ok(plan.ok);
  assert.equal(plan.firstHalfPace, 290);
  assert.equal(plan.secondHalfPace, 310);
  assert.deepEqual(buildRacePlan({ distanceKm: 10, goalSeconds: 3000, strategy: 'custom', firstHalfSeconds: 3000 }), { ok: false, error: 'first_half' });
  assert.deepEqual(buildRacePlan({ distanceKm: 10, goalSeconds: 3000, strategy: 'custom' }), { ok: false, error: 'first_half' });
});

test('invalid inputs are reported, not thrown', () => {
  assert.deepEqual(buildRacePlan({ distanceKm: 0, goalSeconds: 3000, strategy: 'even' }), { ok: false, error: 'distance' });
  assert.deepEqual(buildRacePlan({ distanceKm: 10, goalSeconds: 0, strategy: 'even' }), { ok: false, error: 'goal' });
  assert.deepEqual(buildRacePlan({ distanceKm: 10, goalSeconds: 3000, strategy: 'negative', negativeSplitSecPerKm: 700 }), { ok: false, error: 'split' });
});

test('half marathon: partial last km, halfway note and gels every 40 minutes', () => {
  const plan = buildRacePlan({ distanceKm: HALF_MARATHON_KM, goalSeconds: 6300, strategy: 'even', fuelling: true });
  assert.ok(plan.ok);
  assert.equal(plan.rows.length, 22);
  assert.ok(Math.abs(plan.rows[21].segmentKm - 0.0975) < 1e-6);
  assert.equal(plan.rows[21].cumulativeSeconds, 6300);
  assert.ok(plan.rows[10].notes.some((note) => note.kind === 'half'));
  const gels = plan.rows.flatMap((row) => row.notes).filter((note) => note.kind === 'gel');
  assert.deepEqual(gels.map((note) => (note.kind === 'gel' ? note.minute : 0)), [40, 80]);
  assert.ok(plan.rows[0].notes.some((note) => note.kind === 'start'));
  assert.ok(plan.rows[21].notes.some((note) => note.kind === 'finish'));
});

test('no gel notes when fuelling is off or the race is short', () => {
  const off = buildRacePlan({ distanceKm: HALF_MARATHON_KM, goalSeconds: 6300, strategy: 'even', fuelling: false });
  const short = buildRacePlan({ distanceKm: 10, goalSeconds: 3000, strategy: 'even', fuelling: true });
  assert.ok(off.ok && short.ok);
  assert.equal(off.rows.flatMap((row) => row.notes).filter((note) => note.kind === 'gel').length, 0);
  assert.equal(short.rows.flatMap((row) => row.notes).filter((note) => note.kind === 'gel').length, 0);
});

test('marathon uses per-5K rows', () => {
  const plan = buildRacePlan({ distanceKm: MARATHON_KM, goalSeconds: 12600, strategy: 'even', fuelling: true });
  assert.ok(plan.ok);
  assert.equal(plan.segmentKm, 5);
  assert.equal(plan.rows.length, 9);
  assert.equal(plan.rows[0].endKm, 5);
  assert.equal(plan.rows[8].endKm, MARATHON_KM);
  assert.equal(plan.rows[8].cumulativeSeconds, 12600);
});

test('copy text lists every split', () => {
  const plan = buildRacePlan({ distanceKm: 5, goalSeconds: 1500, strategy: 'even' });
  assert.ok(plan.ok);
  const lines = planToText(plan, { distanceLabel: '5K', strategy: 'even' }).split('\n');
  assert.equal(lines[0], 'Race plan · 5K');
  assert.ok(lines.includes('km 5: 25:00 (5:00/km) · Finish'));
  assert.equal(lines.filter((line) => line.startsWith('km ')).length, 5);
});
