import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

// A timed workout's km differs per athlete, so the code carries no total and the screens show it (decided 2026-11-11).
const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('the Library shows the club km range under each workout', () => {
  const source = read('../../screens/PlanningTemplates.tsx');
  const call = source.slice(source.indexOf('<LibraryRailBrowser'));
  assert.match(call.slice(0, call.indexOf('/>')), /kmPaces=\{familyPaces\}/);
});

test('choosing a workout sizes the km for the board day athlete, else the athletes checked, else the club', () => {
  const source = read('./AssignFlow.tsx');
  assert.match(source, /const railKmPaces = useMemo\(\(\) => \{\s*const who = fixed \? athletes\.filter\(\(athlete\) => athlete\.athleteId === presetAthlete\) : chosen\.length \? chosen : athletes;/);
  const call = source.slice(source.indexOf('<LibraryRailBrowser'));
  assert.match(call.slice(0, call.indexOf('/>')), /kmPaces=\{railKmPaces\}/);
});

test('each athlete card in the review shows that athlete\'s own total', () => {
  const source = read('./AssignFlowReview.tsx');
  assert.match(source, /estimateWorkoutForAthlete\(steps, athlete\.pace \?\? \{ anchors: null \}\)\.meters/);
  assert.match(source, /t\('Total \{km\}'/);
});
