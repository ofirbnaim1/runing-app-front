import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { activeSideNavPath, buildPrimaryNavItems, buildSideNav, isPrimaryNavItemActive, navBadge, normalizeNavRole, PRIMARY_NAV_LABEL_MAX, buildDockItems, isDockItemActive } from './primaryNavigation.ts';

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

// Desktop redesign 2026-11-23 (option א): the sidebar names every destination; the phone dock is unchanged.
test('the desktop sidebar gives the coach conversations and tools a place of their own', () => {
  const coach = buildSideNav({ isAthlete: false, showCoach: true, showOwner: false });
  assert.deepEqual(coach.main.map((item) => item.key), ['today', 'athletes', 'schedule', 'library', 'conversations']);
  assert.deepEqual(coach.tools.map((item) => item.path), ['/planning/race-calculator', '/planning/race-forecasts', '/planning/proposal-review']);
  assert.equal(coach.you.path, '/me');
  // The phone dock keeps its five items.
  assert.equal(buildPrimaryNavItems({ isAthlete: false, showCoach: true, showOwner: false }).length, 5);

  assert.equal(activeSideNavPath(coach, '/planning/conversations', false), '/planning/conversations');
  assert.equal(activeSideNavPath(coach, '/planning/race-calculator', false), '/planning/race-calculator');
  assert.equal(activeSideNavPath(coach, '/planning/race-forecasts', false), '/planning/race-forecasts');
  assert.equal(activeSideNavPath(coach, '/planning/proposal', false), '/planning'); // old links redirect to the board
  assert.equal(activeSideNavPath(coach, '/planning/proposal-review', false), '/planning/proposal-review');
  assert.equal(activeSideNavPath(coach, '/planning/athlete-view', false), '/planning/athletes');
  assert.equal(activeSideNavPath(coach, '/me', false), '/me');

  // The unread count moves from Today to the Conversations row; on the phone it stays on Today.
  assert.equal(navBadge('conversations', { conversations: 3, conversationsOnOwnItem: true }), 3);
  assert.equal(navBadge('today', { conversations: 3, conversationsOnOwnItem: true }), 0);
  assert.equal(navBadge('today', { conversations: 3 }), 3);
});

test('the desktop sidebar of an athlete is the dock without "You", which is the account row', () => {
  const athlete = buildSideNav({ isAthlete: true, showCoach: false, showOwner: false });
  assert.deepEqual(athlete.main.map((item) => item.key), ['home', 'workouts', 'progress', 'messages']);
  assert.deepEqual(athlete.tools, []);
  assert.equal(activeSideNavPath(athlete, '/workout/12', true), '/workouts');
  // An athlete who also coaches keeps the single Coach entry.
  const both = buildSideNav({ isAthlete: true, showCoach: true, showOwner: false });
  assert.deepEqual(both.main.map((item) => item.key), ['home', 'workouts', 'progress', 'coach', 'messages']);
  assert.deepEqual(both.tools, []);
});

// 2026-12-14 (owner, after checking the leading apps): the extras get one last tab, "עוד", and the account
// becomes its first row. For now the tips audience only; every other athlete keeps the dock as it was.
test('with the "עוד" tab the phone dock ends with it and "You" leaves the dock', () => {
  const plain = { isAthlete: true, showCoach: false, showOwner: false };
  assert.deepEqual(buildDockItems(plain).map((item) => item.key), ['home', 'workouts', 'progress', 'messages', 'you']);
  assert.deepEqual(buildDockItems({ ...plain, showMore: true }).map((item) => item.key), ['home', 'workouts', 'progress', 'messages', 'more']);
  // The owner is an athlete who also coaches: still six, never seven.
  assert.deepEqual(buildDockItems({ ...plain, showCoach: true, showMore: true }).map((item) => item.key), ['home', 'workouts', 'progress', 'coach', 'messages', 'more']);
  // A coach never gets it.
  assert.equal(buildDockItems({ isAthlete: false, showCoach: true, showOwner: false, showMore: true }).some((item) => item.key === 'more'), false);

  const more = buildDockItems({ ...plain, showMore: true }).at(-1)!;
  for (const pathname of ['/more', '/tips', '/strength', '/strength/core-1', '/me', '/settings', '/profile']) {
    assert.equal(isDockItemActive(more, pathname, true), true, pathname);
  }
  assert.equal(isDockItemActive(more, '/', true), false);
  assert.equal(isDockItemActive(more, '/messages', true), false);
});

// 2026-12-22 (owner): "עוד" opens to every athlete with "אני" and the strength workouts; the tips stay his own
// account's until they are released.
test('every athlete has "עוד"; the tips are behind it only for the tips audience', () => {
  const read = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');
  for (const file of ['src/app/components/shell/usePrimaryNav.ts', 'src/app/components/shell/SideRail.tsx']) {
    const source = read(file);
    assert.match(source, /showMore: isStrengthAudience\(athleteEmail\)/, file);
    assert.match(source, /showTips: isTipsAudience\(athleteEmail\)/, file);
  }
  const more = read('src/app/screens/More.tsx');
  assert.match(more, /if \(!isStrengthAudience\(athleteEmail\)\) return <Navigate/);
  assert.match(more, /\{showTips \? \(\s*<div className="tp-acc-item">\s*<Link to="\/tips"/);
  // The strength card leaves Home for every athlete: it lives behind "עוד" now.
  assert.match(read('src/app/screens/Home.tsx'), /!isAthlete && isStrengthAudience\(athleteEmail\) \? <StrengthHomeCard/);

  const withoutTips = buildSideNav({ isAthlete: true, showCoach: false, showOwner: false, showMore: true });
  assert.deepEqual(withoutTips.tools.map((item) => item.path), ['/strength']);
  assert.equal(withoutTips.toolsLabel, 'עוד');
  const tab = buildDockItems({ isAthlete: true, showCoach: false, showOwner: false, showMore: true }).at(-1)!;
  assert.equal(tab.key, 'more');
  assert.doesNotMatch(tab.title, /טיפים/);
});

test('the desktop sidebar lists what is behind "עוד" by name, under that heading', () => {
  const nav = buildSideNav({ isAthlete: true, showCoach: false, showOwner: false, showMore: true, showTips: true });
  assert.deepEqual(nav.main.map((item) => item.key), ['home', 'workouts', 'progress', 'messages']);
  assert.deepEqual(nav.tools.map((item) => item.path), ['/tips', '/strength']);
  assert.equal(nav.toolsLabel, 'עוד');
  assert.equal(nav.you.path, '/me');
  assert.equal(activeSideNavPath(nav, '/tips', true), '/tips');
  assert.equal(activeSideNavPath(nav, '/strength/core-1', true), '/strength');
  assert.equal(activeSideNavPath(nav, '/me', true), '/me');
  // Without the tab nothing changes.
  const plain = buildSideNav({ isAthlete: true, showCoach: false, showOwner: false });
  assert.deepEqual(plain.tools, []);
  assert.equal(plain.toolsLabel, undefined);
});
