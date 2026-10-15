import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPrimaryNavItems, isPrimaryNavItemActive, normalizeNavRole } from './primaryNavigation.ts';

const paths = (items: { path: string }[]) => items.map((item) => item.path);

test('athletes get Home, Calendar, Workouts, Compare and Settings in that order', () => {
  const items = buildPrimaryNavItems({ isAthlete: true, showCoach: false, showOwner: false });
  assert.deepEqual(paths(items), ['/', '/calendar', '/workouts', '/compare', '/settings']);
  assert.deepEqual(items.map((item) => item.label), ['Home', 'Calendar', 'Workouts', 'Compare', 'Settings']);
});

test('coaches see Coach and Settings only; athlete sections stay hidden', () => {
  assert.deepEqual(paths(buildPrimaryNavItems({ isAthlete: false, showCoach: true, showOwner: false })), ['/coach', '/settings']);
});

test('the global owner sees Owner, plus Coach when they also have a coach workspace', () => {
  assert.deepEqual(paths(buildPrimaryNavItems({ isAthlete: false, showCoach: false, showOwner: true })), ['/owner', '/settings']);
  assert.deepEqual(paths(buildPrimaryNavItems({ isAthlete: false, showCoach: true, showOwner: true })), ['/coach', '/owner', '/settings']);
});

test('Settings is always present, even with no other access', () => {
  assert.deepEqual(paths(buildPrimaryNavItems({ isAthlete: false, showCoach: false, showOwner: false })), ['/settings']);
});

test('normalizeNavRole trims and lower-cases the role', () => {
  assert.equal(normalizeNavRole('  Athlete '), 'athlete');
  assert.equal(normalizeNavRole(undefined), '');
});

test('nested routes keep their section highlighted', () => {
  assert.equal(isPrimaryNavItemActive('/', '/dashboard', true), true);
  assert.equal(isPrimaryNavItemActive('/', '/workouts', true), false);
  assert.equal(isPrimaryNavItemActive('/workouts', '/workout/123', true), true);
  assert.equal(isPrimaryNavItemActive('/workouts', '/workouts/scheduled/a1', true), true);
  assert.equal(isPrimaryNavItemActive('/calendar', '/calendar', true), true);
  assert.equal(isPrimaryNavItemActive('/settings', '/profile', true), true);
  assert.equal(isPrimaryNavItemActive('/settings', '/change-password', true), true);
  assert.equal(isPrimaryNavItemActive('/owner', '/owner/clubs', true), true);
  assert.equal(isPrimaryNavItemActive('/compare', '/compare', true), true);
  assert.equal(isPrimaryNavItemActive('/compare', '/weekly', true), false);
});

test('Coach covers the coach landing, planning pages and, without an athlete Workouts tab, workout pages', () => {
  for (const pathname of ['/', '/dashboard', '/coach', '/coach/athletes', '/planning', '/planning/assignments']) {
    assert.equal(isPrimaryNavItemActive('/coach', pathname, false), true, pathname);
  }
  assert.equal(isPrimaryNavItemActive('/coach', '/workout/1', false), true);
  assert.equal(isPrimaryNavItemActive('/coach', '/workout/1', true), false);
  assert.equal(isPrimaryNavItemActive('/coach', '/settings', false), false);
});
