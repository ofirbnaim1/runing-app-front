import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import type { DashboardMileagePointDto } from '../api/contracts.ts';
import { buildThisWeekRing, buildWeekChangeItems, buildWeeklyMileageBars, describeWeeklyMileage } from './homeWeek.ts';

const nbsp = String.fromCharCode(160);
const minus = String.fromCharCode(8722);

function point(label: string, currentDate: string, currentDistanceKm: number, comparisonDistanceKm = 0): DashboardMileagePointDto {
  return { label, currentDate, comparisonDate: '', currentDistanceKm, comparisonDistanceKm };
}

const week = [
  point('Sun', '2026-10-11', 0),
  point('Mon', '2026-10-12', 6.1),
  point('Tue', '2026-10-13', 8.4),
  point('Wed', '2026-10-14', 10.2),
  point('Thu', '2026-10-15', 0),
  point('Fri', '2026-10-16', 0),
  point('Sat', '2026-10-17', 0),
];

test('daily bars scale to the busiest day and mark days after today as upcoming', () => {
  const bars = buildWeeklyMileageBars(week, '2026-10-14');

  assert.equal(bars.length, 7);
  assert.equal(bars[3].heightPercent, 100);
  assert.equal(bars[1].heightPercent, 60);
  assert.equal(bars[0].heightPercent, 0);
  assert.equal(bars[3].isToday, true);
  assert.deepEqual(bars.map((bar) => bar.isFuture), [false, false, false, false, true, true, true]);
});

test('tiny distances stay visible and an empty week has no bars to scale', () => {
  const bars = buildWeeklyMileageBars([point('Sun', '2026-10-11', 0.1), point('Mon', '2026-10-12', 20)], '2026-10-12');
  assert.equal(bars[0].heightPercent, 4);
  assert.ok(buildWeeklyMileageBars([point('Sun', '2026-10-11', 0)], '2026-10-11').every((bar) => bar.heightPercent === 0));
});

test('the chart has a complete text alternative', () => {
  const text = describeWeeklyMileage(buildWeeklyMileageBars(week, '2026-10-14'));

  assert.equal(
    text,
    `Distance per day this week: Sun 0.00${nbsp}km, Mon 6.10${nbsp}km, Tue 8.40${nbsp}km, Wed 10.20${nbsp}km, Thu upcoming, Fri upcoming, Sat upcoming.`,
  );
  assert.equal(describeWeeklyMileage([]), 'No daily distance available for this week.');
});

test('week-over-week changes are worded, not just colored', () => {
  assert.deepEqual(buildWeekChangeItems({ distancePct: 12.46, durationPct: 5, paceImprovementPct: 2.1, avgHrDelta: -4 }, 3), [
    { key: 'distance', label: 'Distance', value: '+12.5%' },
    { key: 'pace', label: 'Pace', value: '2.1% faster' },
    { key: 'avgHr', label: 'Avg HR', value: `${minus}4 bpm` },
  ]);
  assert.deepEqual(buildWeekChangeItems({ distancePct: -30, durationPct: null, paceImprovementPct: -1.25, avgHrDelta: 3 }, 2), [
    { key: 'distance', label: 'Distance', value: `${minus}30.0%` },
    { key: 'pace', label: 'Pace', value: '1.3% slower' },
    { key: 'avgHr', label: 'Avg HR', value: '+3 bpm' },
  ]);
});

test('missing values are omitted and pace/HR are skipped in a week without runs', () => {
  assert.deepEqual(buildWeekChangeItems({ distancePct: null, durationPct: null, paceImprovementPct: null, avgHrDelta: null }, 2), []);
  assert.deepEqual(buildWeekChangeItems({ distancePct: -100, durationPct: -100, paceImprovementPct: 0, avgHrDelta: 0 }, 0), [
    { key: 'distance', label: 'Distance', value: `${minus}100.0%` },
  ]);
  assert.deepEqual(buildWeekChangeItems(null, 3), []);
});

test("last week's same weekday is a faint bar on the same scale, and the bars run Sunday first", () => {
  const bars = buildWeeklyMileageBars([
    point('Tue', '2026-10-13', 8, 4),
    point('Sun', '2026-10-11', 0, 16),
    point('Mon', '2026-10-12', 6, 0),
  ], '2026-10-13');

  assert.deepEqual(bars.map((bar) => bar.label), ['Sun', 'Mon', 'Tue']);
  assert.deepEqual(bars.map((bar) => bar.lastWeekKm), [16, 0, 4]);
  assert.deepEqual(bars.map((bar) => bar.lastWeekHeightPercent), [100, 0, 25]);
  assert.deepEqual(bars.map((bar) => bar.heightPercent), [0, 38, 50]);
  assert.equal(
    describeWeeklyMileage(bars),
    `Distance per day this week: Sun 0.00${nbsp}km (last week 16.00${nbsp}km), Mon 6.00${nbsp}km (last week 0.00${nbsp}km), Tue 8.00${nbsp}km (last week 4.00${nbsp}km).`,
  );
});

test('without any last-week distance there are no ghost bars', () => {
  const bars = buildWeeklyMileageBars(week, '2026-10-14');
  assert.ok(bars.every((bar) => bar.lastWeekKm === null && bar.lastWeekHeightPercent === 0));
});

test('the week ring measures km against the target, else the planned km, else shows the km alone', () => {
  assert.deepEqual(buildThisWeekRing({ completedKm: 24.66, targetKm: 45, plannedKm: 38 }), {
    value: 24.66,
    max: 45,
    label: '24.7',
    sub: 'of 45.0 km target',
    progressText: '20.3 km to go',
    ariaLabel: '24.7 of 45.0 kilometres target, 55 percent',
  });
  assert.equal(buildThisWeekRing({ completedKm: 46, targetKm: 45, plannedKm: 0 }).progressText, 'Weekly target reached');

  const planned = buildThisWeekRing({ completedKm: 10, targetKm: null, plannedKm: 38 });
  assert.equal(planned.max, 38);
  assert.equal(planned.sub, 'of 38.0 km planned');
  assert.equal(planned.progressText, 'No weekly target set');

  const alone = buildThisWeekRing({ completedKm: null, targetKm: 0, plannedKm: 0 });
  assert.equal(alone.max, null);
  assert.equal(alone.label, '0.0');
  assert.equal(alone.sub, 'km this week');
});

test('Home renders one week card: ring, day bars and the change row', () => {
  const home = readFileSync(resolve(import.meta.dirname, '../screens/Home.tsx'), 'utf8');
  const card = readFileSync(resolve(import.meta.dirname, '../components/home/ThisWeekCard.tsx'), 'utf8');
  const strip = readFileSync(resolve(import.meta.dirname, '../components/home/HomeWeekStrip.tsx'), 'utf8');

  // Home (A1): one 7-day strip with one progress line; the old ring card stays in the repo, off Home.
  assert.match(card, /<WeeklyMileageChart points=\{mileage\}/);
  assert.match(home, /<HomeWeekStrip /);
  assert.match(home, /buildWeekProgress\(\{ doneKm: weekRing\.value, totalKm: weekRing\.max, mileage: dashboard\.weeklyMileage, todayKey \}\)/);
  assert.doesNotMatch(card, /text-(?:emerald|green|red|rose)-\d+/);
  assert.doesNotMatch(strip, /text-(?:emerald|green|red|rose)-\d+/);
  // The old cards that repeated the weekly volume are gone.
  assert.doesNotMatch(home, /Weekly distance|Weekly time|Weekly runs|This week by day|Last activity/);
});
