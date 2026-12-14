import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { setLang } from '../i18n/i18n.ts';
import { pageViewLabel, pageViewOf, pageViewReach } from './pageViews.ts';

test('athlete screens map to their stored page keys', () => {
  assert.deepEqual(pageViewOf('/'), { page: 'home' });
  assert.deepEqual(pageViewOf('/workouts'), { page: 'workouts' });
  assert.deepEqual(pageViewOf('/strength'), { page: 'strength' });
  assert.deepEqual(pageViewOf('/strength/'), { page: 'strength' });
  assert.deepEqual(pageViewOf('/progress'), { page: 'progress' });
  assert.deepEqual(pageViewOf('/me'), { page: 'me' });
});

test('a strength workout reports which workout; run and planned workout pages do not report the id', () => {
  assert.deepEqual(pageViewOf('/strength/s4'), { page: 'strength-workout', item: 's4' });
  assert.deepEqual(pageViewOf('/workout/25338645300'), { page: 'run' });
  assert.deepEqual(pageViewOf('/workouts/scheduled/e0b2cf35'), { page: 'planned-workout' });
});

test('sign-in, onboarding and coach screens are not counted', () => {
  for (const path of ['/login', '/welcome', '/onboarding', '/intake', '/change-password', '/planning', '/planning/athletes', '/owner', '/connect-garmin'])
    assert.equal(pageViewOf(path), null, path);
});

test('every counted page has a Hebrew name, and a strength workout shows its own name', (context) => {
  setLang('he');
  context.after(() => setLang('en'));
  for (const page of ['home', 'workouts', 'planned-workout', 'run', 'compare', 'progress', 'strength', 'messages', 'me', 'past-runs', 'tips']) {
    const label = pageViewLabel({ page, item: '' });
    assert.match(label, /[֐-׿]/, page);
  }
  assert.match(pageViewLabel({ page: 'strength-workout', item: 's1' }), /יציבות ברך וקרסול/);
  assert.equal(pageViewLabel({ page: 'new-screen', item: '' }), 'new-screen');
});

test('reach is the share of the club that opened the screen', () => {
  const athletes = [{ athleteId: 'a', name: 'A', opens: 3, lastOpenedOn: '2026-12-14' }];
  assert.equal(pageViewReach({ athletes }, 10), 0.1);
  assert.equal(pageViewReach({ athletes }, 0), 0);
});

test('the reporter sits inside the router and only reports for athletes', () => {
  const routes = readFileSync(new URL('../routes.tsx', import.meta.url), 'utf8');
  assert.match(routes, /<PageViewReporter \/>/);
  const reporter = readFileSync(new URL('../components/PageViewReporter.tsx', import.meta.url), 'utf8');
  assert.match(reporter, /=== 'athlete'/);
});
