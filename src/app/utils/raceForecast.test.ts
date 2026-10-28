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
  forecastImpacts,
  formatPercent,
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
