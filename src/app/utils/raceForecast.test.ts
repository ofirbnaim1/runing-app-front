import assert from 'node:assert/strict';
import test from 'node:test';
import { setLang } from '../i18n/i18n.ts';
import type { RaceForecast } from '../api/race-forecasts.ts';
import type { RaceForecastItem } from '../api/race-forecasts.ts';
import {
  approvedSplits,
  comparableResultSeconds,
  shortCourseNote,
  confidenceTone,
  filterByDistance,
  defaultLadderRung,
  equivalentSeconds,
  forecastImpacts,
  forecastBasis,
  forecastLadder,
  formatPercent,
  shortDate,
  nudgeGoal,
  parseForecastKm,
  raceDistanceLabel,
  readinessPercent,
  resultGapWords,
  resultVs,
  signedDuration,
  suggestionVsGoal,
} from './raceForecast.ts';

const forecast = (patch: Partial<RaceForecast['readiness']> & { forecastSeconds?: number } = {}): RaceForecast => ({
  modelVersion: 1,
  asOf: '2026-10-28',
  distanceKm: 10,
  vdot: 50,
  forecastSeconds: patch.forecastSeconds ?? 2400,
  conservativeSeconds: 2420,
  ambitiousSeconds: 2380,
  spread: 0.01,
  confidence: 'high',
  signalSpreadVdot: 0.5,
  conservativeShiftVdot: 0,
  signals: [],
  readiness: { ratio: 1, weeklyKm: 50, needWeeklyKm: 40, longestKm: 16, needLongKm: 14, missedWeeks: 0, ...patch },
  steadyRuns: 10,
  efforts: [],
  blocks: [],
});

test('confidence maps to the badge tones', () => {
  assert.equal(confidenceTone('high'), 'good');
  assert.equal(confidenceTone('medium'), 'partial');
  assert.equal(confidenceTone('low'), 'bad');
});

test('the suggestion is compared with the athlete goal in words', () => {
  assert.equal(suggestionVsGoal(2400, null), '');
  assert.equal(suggestionVsGoal(2490, 2400), 'The suggestion is slower by 90s');
  assert.equal(suggestionVsGoal(2385, 2400), 'The suggestion is faster by 15s');
  assert.equal(suggestionVsGoal(2400, 2400), 'Same as the suggestion');
  setLang('he');
  try {
    assert.equal(suggestionVsGoal(2490, 2400), 'ההצעה איטית ב-90s');
  } finally {
    setLang('en');
  }
});

test('the result gap tells optimistic from conservative', () => {
  assert.equal(resultGapWords(2380, 2420), 'Optimistic by 40s');
  assert.equal(resultGapWords(2435, 2420), 'Conservative by 15s');
  assert.equal(resultGapWords(2420, 2420), 'Exact');
  assert.equal(resultVs(2392, 2420, 'suggestion'), 'Faster than the suggestion by 28s');
  assert.equal(resultVs(2430, 2400, 'goal'), 'Slower than your goal by 30s');
});

test('splits exist only for a standard distance with an approved goal', () => {
  assert.deepEqual(approvedSplits(10, null), []);
  assert.deepEqual(approvedSplits(15, 3600), []);
  const rows = approvedSplits(10, 2400);
  assert.ok(rows.length > 1);
  assert.equal(rows[0].range.startsWith('0–'), true);
  const last = rows[rows.length - 1].cumulative.split(':').map(Number);
  assert.ok(Math.abs(last[0] * 60 + last[1] - 2400) <= 5);
});

test('readiness and missed weeks are split out of the forecast', () => {
  assert.deepEqual(forecastImpacts(forecast()), [{ key: 'readiness', seconds: 0 }, { key: 'gaps', seconds: 0 }]);
  const impacts = forecastImpacts(forecast({ ratio: 0.5, missedWeeks: 2, forecastSeconds: Math.round(2400 * 1.04 * 1.01) }));
  assert.equal(impacts[0].seconds, 96);
  assert.equal(impacts[1].seconds, 25);
  assert.equal(readinessPercent(forecast({ ratio: 0.837 })), 84);
});

test('the impacts come from the model time, not the calibrated forecast (2026-11-08 bug)', () => {
  const model = Math.round(2400 * 1.04 * 1.01);
  const calibrated = { ...forecast({ ratio: 0.5, missedWeeks: 2, forecastSeconds: model + 60 }), uncalibratedSeconds: model };
  const impacts = forecastImpacts(calibrated);
  assert.equal(impacts[0].seconds, 96);
  assert.equal(impacts[1].seconds, 25);
});

test('the ladder runs from the sources to the forecast and its steps add up', () => {
  assert.equal(forecastLadder(forecast()), null, 'no server steps: the old table');
  const base: RaceForecast = {
    ...forecast({ ratio: 0.8, missedWeeks: 1 }),
    forecastSeconds: 2520,
    uncalibratedSeconds: 2490,
    signals: [
      { key: 'all', label: '', vdot: 48, timeSeconds: 2570, weight: 0.2, coverage: 1, count: 12 },
      { key: 'key', label: '', vdot: 50, timeSeconds: 2480, weight: 0.5, coverage: 1, count: 3 },
      { key: 'pr', label: '', vdot: 0, timeSeconds: 0, weight: 0, coverage: 0, count: 0 },
    ] as RaceForecast['signals'],
    calibration: { seconds: 30 } as RaceForecast['calibration'],
    ladder: { blendSeconds: 2440, shiftSeconds: 0, floorSeconds: 0, floorApplied: false, readinessSeconds: 39, continuitySeconds: 11 },
  };
  const rungs = forecastLadder(base);
  assert.ok(rungs);
  assert.deepEqual(rungs.map((rung) => rung.key), ['key', 'all', 'blend', 'readiness', 'gaps', 'calibration', 'forecast'],
    'empty source, zero shift and an unused floor are left out');
  const blend = rungs.find((rung) => rung.key === 'blend')!.seconds;
  const steps = rungs.filter((rung) => rung.kind === 'step').reduce((sum, rung) => sum + rung.seconds, 0);
  assert.equal(blend + steps, base.forecastSeconds);
  assert.equal(defaultLadderRung(rungs), 'key');

  const shifted = forecastLadder({ ...base, ladder: { ...base.ladder!, shiftSeconds: 12, floorApplied: true, floorSeconds: -12 } })!;
  assert.deepEqual(shifted.slice(2, 5).map((rung) => rung.key), ['blend', 'shift', 'floor']);

  // Model 4: a race course with a climb adds its own rung, and the steps still add up.
  const hilly = forecastLadder({ ...base, forecastSeconds: 2570, courseAscentM: 180, flatSeconds: 2490, ladder: { ...base.ladder!, courseSeconds: 50 } })!;
  assert.deepEqual(hilly.map((rung) => rung.key), ['key', 'all', 'blend', 'readiness', 'gaps', 'course', 'calibration', 'forecast']);
  assert.equal(hilly.find((rung) => rung.key === 'blend')!.seconds + hilly.filter((rung) => rung.kind === 'step').reduce((sum, rung) => sum + rung.seconds, 0), 2570);
});

test('the summary line names what the forecast rests on, source by source', () => {
  const base = forecast();
  const signals = [
    { key: 'pr', vdot: 50, timeSeconds: 2480, weight: 0.35, coverage: 1, count: 2 },
    { key: 'key', vdot: 50, timeSeconds: 2480, weight: 0.5, coverage: 1, count: 7 },
    { key: 'all', vdot: 48, timeSeconds: 2570, weight: 0.15, coverage: 1, count: 1 },
  ] as RaceForecast['signals'];
  assert.equal(forecastBasis({ ...base, signals, mainParts: [] }), '2 races and records · 7 key sessions counted · 1 steady run');
  assert.equal(forecastBasis({ ...base, signals: signals.slice(1), mainParts: null }), '7 fast blocks · 1 steady run');
});

test('equivalentSeconds follows the Daniels table', () => {
  // Daniels: VDOT 50 runs 10K in 41:21 and 5K in 19:57.
  assert.ok(Math.abs(equivalentSeconds(50, 10) - 2481) <= 3);
  assert.ok(Math.abs(equivalentSeconds(50, 5) - 1197) <= 3);
  assert.ok(equivalentSeconds(55, 10) < equivalentSeconds(50, 10));
});

test('shortDate is day.month', () => {
  assert.equal(shortDate('2026-11-04'), '4.11');
  assert.equal(shortDate('2026-01-15T07:00:00Z'), '15.1');
  assert.equal(shortDate(null), '—');
});

test('formatting helpers', () => {
  assert.equal(signedDuration(40), '+0:40');
  assert.equal(signedDuration(-75), '−1:15');
  assert.equal(signedDuration(0), '0:00');
  assert.equal(formatPercent(-0.84), '0.8%');
  assert.equal(formatPercent(null), '—');
  assert.equal(nudgeGoal(2400, 15), 2415);
  assert.equal(nudgeGoal(70, -15), 60);
  assert.equal(raceDistanceLabel(21.1), 'Half marathon');
  assert.equal(raceDistanceLabel(10.02), '10K');
  assert.equal(raceDistanceLabel(15), '15 km');
  const items = [{ distanceKm: 10 }, { distanceKm: 21.1 }, { distanceKm: 5 }];
  assert.deepEqual(filterByDistance(items, 'HM'), [{ distanceKm: 21.1 }]);
  assert.equal(filterByDistance(items, 'all').length, 3);
});

test('parseForecastKm: the "other" distance field takes 1..100 km with a dot or a comma', () => {
  assert.equal(parseForecastKm('15'), 15);
  assert.equal(parseForecastKm(' 7,5 '), 7.5);
  assert.equal(parseForecastKm('21.0975'), 21.1);
  assert.equal(parseForecastKm('0.5'), null);
  assert.equal(parseForecastKm('120'), null);
  assert.equal(parseForecastKm('abc'), null);
  assert.equal(parseForecastKm(''), null);
});

test('a short course is compared at the race distance and says so', () => {
  setLang('he');
  const item = { actualSeconds: 1923, actualDistanceKm: 9.63, actualAtRaceDistanceSeconds: 2000 } as RaceForecastItem;
  assert.equal(comparableResultSeconds(item), 2000);
  assert.equal(shortCourseNote(item), 'מסלול קצר · 9.63 ק"מ ב-32:03');
  const measured = { actualSeconds: 3229, actualDistanceKm: 10.11 } as RaceForecastItem;
  assert.equal(comparableResultSeconds(measured), 3229);
  assert.equal(shortCourseNote(measured), '');
});
