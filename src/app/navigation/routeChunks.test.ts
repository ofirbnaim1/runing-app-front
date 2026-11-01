import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { screenForPath, screensForRole, type ScreenChunk } from './routeChunks.ts';

const read = (relativePath: string) => readFileSync(resolve(process.cwd(), relativePath), 'utf8');
const routes = read('src/app/routes.tsx');
const chunks = read('src/app/navigation/routeChunks.ts');

const coachOnly = (screen: ScreenChunk) => /^(coach|planning|raceForecast|weekProposal|owner)/.test(screen);

test('an athlete prefetches only athlete screens, never a coach or owner screen', () => {
  const athlete = screensForRole('athlete', false);
  assert.ok(athlete.includes('home') && athlete.includes('trainingCalendar') && athlete.includes('messages'));
  assert.deepEqual(athlete.filter(coachOnly), []);
});

test('a coach prefetches the coach screens, the global owner adds the owner dashboard, no role prefetches nothing', () => {
  for (const role of ['coach', 'Owner', ' admin ']) {
    const coach = screensForRole(role, false);
    assert.ok(coach.includes('planningDashboard') && coach.includes('planningTemplates'), role);
    assert.equal(coach.includes('home'), false, role);
    assert.equal(coach.includes('ownerDashboard'), false, role);
  }
  const owner = screensForRole('', true);
  assert.deepEqual(owner, ['ownerDashboard', 'me']);
  assert.equal(new Set(screensForRole('coach', true)).size, screensForRole('coach', true).length);
  assert.deepEqual(screensForRole('', false), []);
  assert.deepEqual(screensForRole(undefined, false), []);
});

test('a cold start downloads the screen of its address; a role-dependent address waits for the session', () => {
  assert.equal(screenForPath('/'), 'home');
  assert.equal(screenForPath('/dashboard'), 'home');
  assert.equal(screenForPath('/workout/abc-1'), 'workoutDetails');
  assert.equal(screenForPath('/workouts/scheduled/a1'), 'scheduledWorkoutDetails');
  assert.equal(screenForPath('/planning/'), 'planningDashboard');
  assert.equal(screenForPath('/planning/assign'), 'planningAssignments');
  assert.equal(screenForPath('/messages'), 'messages');
  assert.equal(screenForPath('/workouts'), null);
  assert.equal(screenForPath('/workout/abc/extra'), null);
  assert.equal(screenForPath('/nowhere'), null);
});

test('every route screen is lazy, through its one loader, named after its export', () => {
  const lazyScreens = [...routes.matchAll(/const (\w+) = lazyScreen\(screenChunks\.(\w+), "(\w+)"\);/g)];
  assert.ok(lazyScreens.length >= 30, `${lazyScreens.length} lazy screens`);
  for (const [, component, key, exportName] of lazyScreens) {
    assert.equal(component, exportName);
    const loader = chunks.match(new RegExp(`\\n  ${key}: \\(\\) => import\\('\\.\\./screens/([\\w/]+)'\\),`));
    assert.ok(loader, `${key} has no loader`);
    const file = `src/app/screens/${loader![1]}.tsx`;
    assert.equal(existsSync(resolve(process.cwd(), file)), true, file);
    assert.match(read(file), new RegExp(`export (function|const) ${exportName}\\b`), `${file} exports ${exportName}`);
  }
  // Only the dev-only table proof of concept is still imported statically (its route is dropped in production).
  assert.deepEqual([...routes.matchAll(/^import \{ (\w+) \} from "\.\/screens\/[\w/]+";$/gm)].map((match) => match[1]), ['WorkoutComparisonTablePoc']);
});

test('one Suspense around the screens keeps the shell; a stale chunk heals once, a failed prefetch never reloads', () => {
  assert.match(routes, /<Suspense fallback=\{<LoadingState \/>\}>\s*<Outlet \/>\s*<\/Suspense>/);
  assert.match(routes, /<PrefetchRoleScreens \/>/);
  const lazyScreen = read('src/app/navigation/lazyScreen.ts');
  assert.match(lazyScreen, /addEventListener\('vite:preloadError'/);
  assert.match(lazyScreen, /if \(screensAwaited > 0 && heal\?\.\(\)\) event\.preventDefault\(\);/);
  assert.match(read('index.html'), /window\.__rcHealChunk = function \(\) \{ return reset\("rc-chunk-heal"\); \};/);
});
