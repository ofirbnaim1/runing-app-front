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
  // Every screen is lazy: no static screen imports remain.
  assert.deepEqual([...routes.matchAll(/^import \{ (\w+) \} from "\.\/screens\/[\w/]+";$/gm)].map((match) => match[1]), []);
});

test('one Suspense around the screens keeps the shell; a stale chunk heals once, a failed prefetch never reloads', () => {
  assert.match(routes, /<Suspense fallback=\{<LoadingState \/>\}>\s*<Outlet \/>\s*<\/Suspense>/);
  assert.match(routes, /<PrefetchRoleScreens \/>/);
  const lazyScreen = read('src/app/navigation/lazyScreen.ts');
  assert.match(lazyScreen, /addEventListener\('vite:preloadError'/);
  assert.match(lazyScreen, /if \(screensAwaited > 0 && heal\?\.\(\)\) event\.preventDefault\(\);/);
  assert.match(read('index.html'), /window\.__rcHealChunk = function \(\) \{ return reset\("rc-chunk-heal"\); \};/);
});

test('a stale chunk heals after every deploy, not once a session; "Try again" always clears the saved app', async () => {
  const html = read('index.html');
  // Owner 2026-11-27: the day's second deploy left the installed app on "המסך לא נפתח".
  assert.match(html, /if \(!force && Date\.now\(\) - last < 60000\) return false;/);
  assert.doesNotMatch(html, /if \(sessionStorage\.getItem\(key\)\) return false;/);
  assert.match(html, /window\.__rcHealNow = function \(\) \{ return reset\("rc-chunk-heal", true\); \};/);
  // Owner 2026-11-28: a chunk asked for mid-deploy came back as the app page with the year-long /assets/ cache, and
  // closing the browser did not help. The heal fetches the failed file and every app file seen from the network first.
  assert.match(html, /window\.addEventListener\("vite:preloadError", function \(event\) \{\s*noteFailed\(/);
  assert.match(html, /performance\.getEntriesByType\("resource"\)/);
  assert.match(html, /fetch\(u, \{ cache: "reload", credentials: "same-origin" \}\)/);
  const screenError = read('src/app/components/ScreenError.tsx');
  assert.match(screenError, /if \(stale\) \(window as HealWindow\)\.__rcHealChunk\?\.\(\);/);
  assert.match(screenError, /onRetry=\{\(\) => \{ if \(!\(window as HealWindow\)\.__rcHealNow\?\.\(\)\) window\.location\.reload\(\); \}\}/);
  const { isStaleChunkError } = await import('./staleChunk.ts');
  assert.ok(isStaleChunkError("'text/html' is not a valid JavaScript MIME type for module script 'https://coachofir.com/assets/range-events-BwJaB-o0.js'."));
  assert.ok(isStaleChunkError('Failed to fetch dynamically imported module: https://coachofir.com/assets/x.js'));
  assert.ok(isStaleChunkError('Importing a module script failed.'));
  assert.ok(!isStaleChunkError('Failed to fetch'));
  assert.ok(!isStaleChunkError("Cannot read properties of undefined (reading 'km')"));
});
