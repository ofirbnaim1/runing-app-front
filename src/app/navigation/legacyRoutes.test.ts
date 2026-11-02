import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { findLegacyRoute, LEGACY_ROUTES, pendingLegacyRoutes, resolveLegacyTarget, wiredLegacyRoutes } from './legacyRoutes.ts';

const routes = readFileSync('src/app/routes.tsx', 'utf8');

test('the table lists every legacy route from the approved IA, with a complete shape', () => {
  const expected = [
    '/week', '/profile', '/settings', '/planning/day', '/planning/groups', '/planning/members',
    '/planning/payments', '/planning/planned-workouts', '/dashboard', '/coach',
  ];
  for (const from of expected) assert.ok(LEGACY_ROUTES.some((route) => route.from === from), from);
  const seen = new Set<string>();
  for (const route of LEGACY_ROUTES) {
    assert.match(route.from, /^\/[a-z0-9/-]*$/, route.from);
    assert.match(route.to, /^\/[a-z0-9/-]*(\?[^#\s]*)?(#\S*)?$/, route.to);
    assert.ok(['wired', 'pending', 'stays'].includes(route.status), route.from);
    assert.ok(route.wave.length > 0 && route.note.length > 0, route.from);
    assert.ok(!seen.has(route.from), `duplicate ${route.from}`);
    seen.add(route.from);
    // A redirect must move somewhere else; only a route that stays points at itself.
    if (route.status === 'stays') assert.equal(route.to, route.from);
    else assert.notEqual(route.to.split(/[?#]/)[0], route.from, route.from);
  }
});

test('a redirect never chains: no destination is itself a redirecting legacy route', () => {
  for (const route of LEGACY_ROUTES.filter((row) => row.status !== 'stays')) {
    const target = findLegacyRoute(route.to.split(/[?#]/)[0]);
    assert.ok(!target || target.status === 'stays', `${route.from} -> ${route.to} -> ${target?.to}`);
  }
});

test('only wired rows are mounted in routes.tsx; a wired path has no screen route of its own', () => {
  assert.match(routes, /wiredLegacyRoutes\(\)\.map\(\(route\) => \(\{ path: route\.from, element: <LegacyRedirect to=\{route\.to\} \/> \}\)\)/);
  for (const route of wiredLegacyRoutes()) {
    assert.doesNotMatch(routes, new RegExp(`path: "${route.from}"`), `${route.from} still has a screen route`);
  }
  // A pending row keeps its old screen until the destination wave flips the flag.
  for (const route of pendingLegacyRoutes()) {
    assert.match(routes, new RegExp(`path: "${route.from}"`), `${route.from} lost its screen before its redirect was wired`);
  }
});

test('the old athletes list keeps redirecting into Planning', () => {
  assert.deepEqual(wiredLegacyRoutes().map((route) => [route.from, route.to]), [['/week', '/workouts'], ['/calendar', '/workouts'], ['/weekly', '/progress'], ['/profile', '/me'], ['/settings', '/me'], ['/planning/day', '/planning?tab=day'], ['/planning/groups', '/planning/athletes?tab=groups'], ['/planning/members', '/me?section=club'], ['/planning/payments', '/planning/athletes?tab=payments'], ['/planning/planned-workouts', '/planning/templates'], ['/dashboard', '/'], ['/coach', '/planning'], ['/coach/athletes', '/planning/athletes']]);
});

test('resolveLegacyTarget keeps the old link query and hash', () => {
  assert.equal(resolveLegacyTarget('/calendar', { search: '?date=2026-10-20', hash: '#how' }), '/calendar?date=2026-10-20#how');
  assert.equal(resolveLegacyTarget('/calendar', { search: '', hash: '' }), '/calendar');
  assert.equal(resolveLegacyTarget('/calendar', {}), '/calendar');
  assert.equal(resolveLegacyTarget('/planning/athletes', { search: '?athleteId=a1' }), '/planning/athletes?athleteId=a1');
});

test('resolveLegacyTarget lets the destination fix its own parameters and keeps the sender\'s anchor', () => {
  assert.equal(resolveLegacyTarget('/planning/athletes?tab=payments', { search: '?month=2026-10&tab=old' }), '/planning/athletes?month=2026-10&tab=payments');
  assert.equal(resolveLegacyTarget('/me#profile', { hash: '#chat' }), '/me#chat');
  assert.equal(resolveLegacyTarget('/me#profile', { hash: '#' }), '/me#profile');
});

test('findLegacyRoute matches like the router: case and trailing slash do not matter', () => {
  assert.equal(findLegacyRoute('/Week/')?.to, '/workouts');
  assert.equal(findLegacyRoute('/calendar')?.to, '/workouts');
  assert.equal(findLegacyRoute('/nope'), null);
});
