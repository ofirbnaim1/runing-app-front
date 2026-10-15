import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('the map is lazy-loaded, uses OSM with attribution and no key', () => {
  const section = read('./WorkoutStreamsSection.tsx');
  assert.match(section, /lazy\(\(\) => import\('\.\/WorkoutRouteMap'\)\)/);
  assert.doesNotMatch(section, /from 'leaflet'/);
  const map = read('./WorkoutRouteMap.tsx');
  assert.match(map, /https:\/\/\{s\}\.tile\.openstreetmap\.org/);
  assert.match(map, /openstreetmap\.org\/copyright/);
  assert.doesNotMatch(map, /apikey|access_token|api_key/i);
});

test('the streams endpoint and weekly zones are wired', () => {
  const api = read('../../api/runcompare.ts');
  assert.match(api, /\/api\/workouts\/\$\{encodeURIComponent\(activityId\)\}\/streams/);
  assert.match(api, /\/api\/athlete\/weekly-summary/);
  assert.match(read('../weekly/WeeklyOverview.tsx'), /summary\.zoneMinutes/);
  assert.match(read('../../screens/WorkoutDetails.tsx'), /<WorkoutStreamsSection /);
});

test('the section shows loading, error with retry and empty states', () => {
  const section = read('./WorkoutStreamsSection.tsx');
  assert.match(section, /GlassLoadingState/);
  assert.match(section, /Try again/);
  assert.match(section, /No GPS route for this run/);
  assert.match(section, /No route or charts for this run/);
});
