import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPrimaryNavItems, isPrimaryNavItemActive, normalizeNavRole, PRIMARY_NAV_LABEL_MAX } from './primaryNavigation.ts';

const paths = (items: { path: string }[]) => items.map((item) => item.path);
const labels = (items: { label: string }[]) => items.map((item) => item.label);

test('athletes get Home, Workouts, Progress, Messages and You in that order (Messages next to You)', () => {
  const items = buildPrimaryNavItems({ isAthlete: true, showCoach: false, showOwner: false });
  assert.deepEqual(paths(items), ['/', '/workouts', '/progress', '/messages', '/me']);
  assert.deepEqual(labels(items), ['Home', 'Workouts', 'Progress', 'Messages', 'You']);
});

test('coaches get Today, Athletes, Calendar, Library and You (no Assign or Payments item: assigning starts in the Library)', () => {
  const items = buildPrimaryNavItems({ isAthlete: false, showCoach: true, showOwner: false });
  assert.deepEqual(paths(items), ['/planning', '/planning/athletes', '/planning/assignments', '/planning/templates', '/me']);
  assert.deepEqual(labels(items), ['Today', 'Athletes', 'Calendar', 'Library', 'You']);
  assert.equal(items.find((item) => item.key === 'schedule')?.title, 'Calendar');
});

test('the global owner has no Owner nav item: system management is a row inside You', () => {
  assert.deepEqual(paths(buildPrimaryNavItems({ isAthlete: false, showCoach: false, showOwner: true })), ['/me']);
  assert.deepEqual(
    labels(buildPrimaryNavItems({ isAthlete: false, showCoach: true, showOwner: true })),
    ['Today', 'Athletes', 'Calendar', 'Library', 'You'],
  );
});

test('an athlete with a coach workspace keeps one Coach entry', () => {
  assert.deepEqual(
    labels(buildPrimaryNavItems({ isAthlete: true, showCoach: true, showOwner: false })),
    ['Home', 'Workouts', 'Progress', 'Coach', 'Messages', 'You'],
  );
});

test('You is always present, even with no other access', () => {
  assert.deepEqual(paths(buildPrimaryNavItems({ isAthlete: false, showCoach: false, showOwner: false })), ['/me']);
});

test('every visible label is short enough for the labelled dock', () => {
  const all = [
    ...buildPrimaryNavItems({ isAthlete: true, showCoach: true, showOwner: true }),
    ...buildPrimaryNavItems({ isAthlete: false, showCoach: true, showOwner: true }),
  ];
  for (const item of all) {
    assert.ok(item.label.length <= PRIMARY_NAV_LABEL_MAX, item.label);
    assert.ok(item.title.length > 0);
  }
});

test('normalizeNavRole trims and lower-cases the role', () => {
  assert.equal(normalizeNavRole('  Athlete '), 'athlete');
  assert.equal(normalizeNavRole(undefined), '');
});

test('athlete sections keep their nested routes highlighted', () => {
  assert.equal(isPrimaryNavItemActive('/', '/dashboard', true), true);
  assert.equal(isPrimaryNavItemActive('/', '/workouts', true), false);
  assert.equal(isPrimaryNavItemActive('/workouts', '/workout/123', true), true);
  assert.equal(isPrimaryNavItemActive('/workouts', '/workouts/scheduled/a1', true), true);
  assert.equal(isPrimaryNavItemActive('/workouts', '/calendar', true), true);
  assert.equal(isPrimaryNavItemActive('/workouts', '/week', true), true);
  assert.equal(isPrimaryNavItemActive('/me', '/profile', true), true);
  assert.equal(isPrimaryNavItemActive('/me', '/settings', true), true);
  assert.equal(isPrimaryNavItemActive('/me', '/me', true), true);
  assert.equal(isPrimaryNavItemActive('/me', '/change-password', true), true);
  // The owner screen is entered from You, so You stays highlighted there.
  assert.equal(isPrimaryNavItemActive('/me', '/owner', true), true);
  assert.equal(isPrimaryNavItemActive('/me', '/owner/clubs', true), true);
  assert.equal(isPrimaryNavItemActive('/progress', '/progress', true), true);
  assert.equal(isPrimaryNavItemActive('/progress', '/compare', true), true);
  assert.equal(isPrimaryNavItemActive('/progress', '/weekly', true), true);
  assert.equal(isPrimaryNavItemActive('/planning', '/planning/templates', true), true);
  assert.equal(isPrimaryNavItemActive('/planning', '/', true), false);
});

test('coach sections each own their planning pages', () => {
  for (const pathname of ['/', '/dashboard', '/coach', '/planning']) {
    assert.equal(isPrimaryNavItemActive('/planning', pathname, false), true, pathname);
  }
  assert.equal(isPrimaryNavItemActive('/planning', '/planning/athletes', false), false);
  // The training day is reached from the hub, so Today stays highlighted there.
  assert.equal(isPrimaryNavItemActive('/planning', '/planning/day', false), true);
  for (const pathname of ['/planning/athletes', '/planning/athlete-view', '/planning/groups', '/planning/members', '/coach/athletes', '/workout/1']) {
    assert.equal(isPrimaryNavItemActive('/planning/athletes', pathname, false), true, pathname);
  }
  assert.equal(isPrimaryNavItemActive('/planning/athletes', '/workout/1', true), false);
  assert.equal(isPrimaryNavItemActive('/planning/assignments', '/planning/assignments', false), true);
  // The old planned-workouts path redirects to the Library, so it is never the current path itself.
  // The assign flow starts from the Library, so the Library item stays lit on it.
  assert.equal(isPrimaryNavItemActive('/planning/templates', '/planning/assign', false), true);
  assert.equal(isPrimaryNavItemActive('/planning/templates', '/planning/planned-workouts', false), false);
  assert.equal(isPrimaryNavItemActive('/planning/templates', '/settings', false), false);
});
