import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const repoRoot = process.cwd();

function read(relativePath: string) {
  return readFileSync(resolve(repoRoot, relativePath), 'utf8');
}

test('athlete workout entry points retain Workouts and Calendar origins', () => {
  const workouts = read('src/app/screens/Workouts.tsx');
  const calendar = read('src/app/screens/TrainingCalendar.tsx');

  assert.match(workouts, /withBackNavigation\([\s\S]*?to: '\/workouts', label: t\('Workouts'\)/);
  assert.match(calendar, /withBackNavigation\([\s\S]*?to: '\/calendar', label: t\('Calendar'\)/);
});

test('workout details use a Workouts direct-entry fallback and allow Calendar origin', () => {
  const details = read('src/app/screens/WorkoutDetails.tsx');

  assert.match(details, /isAthlete[\s\S]*?to: '\/workouts', label: t\('Workouts'\)/);
  assert.match(details, /allowedOrigins=[\s\S]*?to: '\/calendar', label: t\('Calendar'\)/);
});

test('coach detail origins retain the selected athlete and overview restores it', () => {
  const athleteView = read('src/app/screens/PlanningAthleteView.tsx');
  const details = read('src/app/screens/WorkoutDetails.tsx');

  assert.match(athleteView, /readAthleteViewParams\(searchParams\.toString\(\)\)/);
  assert.match(athleteView, /athleteOverviewRoute = `\/planning\/athlete-view\?athleteId=\$\{encodeURIComponent\(selectedAthleteId\)\}`/);
<<<<<<< HEAD
  assert.match(athleteView, /label: 'Athlete Workouts'/);
  assert.match(details, /to: '\/planning\/athlete-view', label: t\('Athlete'\)/);
=======
  assert.match(athleteView, /label: t\('Athlete'\)/);
  assert.match(details, /to: '\/planning\/athlete-view', label: 'Athlete Workouts'/);
>>>>>>> feat/i18n-c
});

test('planning hub origin is retained for the coach athlete overview', () => {
  const dashboard = read('src/app/screens/PlanningDashboard.tsx');
  const athleteView = read('src/app/screens/PlanningAthleteView.tsx');

  assert.match(dashboard, /card\.key === 'athleteView'[\s\S]*?withBackNavigation\(\{\}, hubBack\(\)\)/);
  assert.match(athleteView, /allowedOrigins=\{\[\{ to: '\/planning', label: t\('Planning'\) \}\]\}/);
});

test('coach workout detail failure states retain deterministic Back navigation', () => {
  const details = read('src/app/screens/WorkoutDetails.tsx');
  const scheduledDetails = read('src/app/screens/ScheduledWorkoutDetails.tsx');

  assert.match(details, /const backNavigation = <PageBackNavigation fallback=\{backFallback\}/);
  assert.match(details, /if \(!athleteEmail\) return[\s\S]*?\{backNavigation\}/);
  assert.match(details, /if \(error \|\| !workout\) return[\s\S]*?\{backNavigation\}/);

  for (const source of [scheduledDetails]) {
    const missingContextBranch = source.match(/if \(!athleteEmail\) \{([\s\S]*?)\n  \}/)?.[1] || '';
    const errorBranch = source.match(/if \(error \|\| !workout\) \{([\s\S]*?)\n  \}/)?.[1] || '';

    assert.match(missingContextBranch, /PageBackNavigation/);
    assert.match(errorBranch, /PageBackNavigation/);
    assert.match(missingContextBranch, /fallback=\{backFallback\}/);
    assert.match(errorBranch, /fallback=\{backFallback\}/);
  }
});

test('athlete overview direct entry returns to Athletes and settings child returns to Settings', () => {
  const athleteView = read('src/app/screens/PlanningAthleteView.tsx');
  const changePassword = read('src/app/screens/ChangePassword.tsx');

  assert.match(athleteView, /fallback=\{\{ to: '\/planning\/athletes', label: t\('Athletes'\) \}\}/);
  assert.match(changePassword, /!mustChangePassword/);
  assert.match(changePassword, /PageBackNavigation fallback=\{\{ to: '\/settings', label: t\('Settings'\) \}\}/);
  // Profile opens from Settings now, so it leads back there.
  assert.match(read('src/app/screens/Profile.tsx'), /PageBackNavigation fallback=\{\{ to: '\/settings', label: t\('Settings'\) \}\}/);
});

test('root screens do not render a page Back control', () => {
  const rootScreens = [
    'Workouts.tsx',
    'TrainingCalendar.tsx',
    'Settings.tsx',
    'PlanningAthletes.tsx',
    'PlanningTemplates.tsx',
    'PlanningDashboard.tsx',
  ];

  rootScreens.forEach((screen) => {
    assert.doesNotMatch(read(`src/app/screens/${screen}`), /PageBackNavigation/);
  });
});

test('shared Back control is mobile-safe and steps back through history only when it knows the way', () => {
  const component = read('src/app/components/PageBackNavigation.tsx');

  assert.match(component, /min-h-11/);
  assert.match(component, /sm:hidden/);
  assert.match(component, /hidden sm:inline/);
  assert.match(component, /rtl:rotate-180/);
  assert.match(component, /resolveBackAction\(target, previousEntryFor\(readTrail\(\), location\.key\)\)/);
  assert.match(component, /navigate\(-1\)/);
  assert.match(component, /navigate\(action\.to\)/);
  assert.doesNotMatch(component, /history\.back|window\.history/);
});

test('existing primary navigation remains route-based', () => {
  const bottomNav = read('src/app/components/BottomNav.tsx');

  assert.match(bottomNav, /<Link/);
  assert.match(bottomNav, /to=\{path\}/);
});

test('template editing remains a dialog flow instead of page Back navigation', () => {
  const templates = read('src/app/screens/PlanningTemplates.tsx');

  assert.match(templates, /<DialogTitle>\{editing \? t\('Edit library workout'\) : t\('Create library workout'\)\}<\/DialogTitle>/);
  assert.doesNotMatch(templates, /PageBackNavigation/);
});

test('a root layout route restores scroll per history entry and records the Back trail', () => {
  const routes = read('src/app/routes.tsx');

  assert.match(routes, /<ScrollRestoration getKey=\{scrollKeyByEntry\} \/>/);
  assert.match(routes, /\(location\) => location\.key/);
  assert.match(routes, /<NavigationMemory \/>/);
  assert.match(routes, /element: <RootLayout \/>,\s*children: \[/);
});

test('the coach athlete overview writes the athlete, group and view back to the URL', () => {
  const view = read('src/app/screens/PlanningAthleteView.tsx');

  assert.match(view, /readAthleteViewParams\(searchParams\.toString\(\)\)/);
  assert.match(view, /athleteViewSearch\(\s*\{ view: overviewMode, athleteId: selectedAthleteId, groupId: selectedGroupId \}/);
  assert.match(view, /setSearchParams\(new URLSearchParams\(nextSearch\), \{ replace: true \}\)/);
});

test('the dock and the rail show a visible label under each icon', () => {
  const css = read('src/styles/glass.css');
  for (const file of ['src/app/components/BottomNav.tsx', 'src/app/components/shell/SideRail.tsx']) {
    const nav = read(file);
    assert.match(nav, /<span className="g-nav-label">\{label\}<\/span>/, file);
    assert.doesNotMatch(nav, /sr-only/, file);
  }
  assert.match(read('src/app/components/BottomNav.tsx'), /'--g-dock-count': navItems\.length/);
  assert.match(css, /\.g-nav-label \{[\s\S]*?font: 600 11px/);
  assert.match(css, /var\(--g-dock-count, 5\)/);
  // The floating filter dock and the content padding follow the dock height.
  assert.match(css, /bottom: calc\(var\(--g-dock-bottom\) \+ var\(--g-dock-item\) \+ 2 \* var\(--g-dock-pad\) \+ 12px\)/);
  assert.match(css, /\.g-shell\.app-shell-with-bottom-nav \{\s*padding-bottom: calc\(var\(--g-dock-bottom\) \+ var\(--g-dock-item\)/);
});

test('the old coach athletes list redirects into Planning and its session provider is gone', () => {
  const routes = read('src/app/routes.tsx');
  const app = read('src/app/App.tsx');

  assert.match(routes, /path: "\/coach\/athletes",[\s\S]*?element: <Navigate to="\/planning\/athletes" replace \/>/);
  assert.doesNotMatch(routes, /CoachAthletes|PlanningPlaceholder/);
  assert.doesNotMatch(app, /CoachSessionProvider|coach-session/);
  assert.doesNotMatch(read('src/app/api/coach.ts'), /\b(fetchCoachAthletes?|createCoachAthlete|updateCoachAthlete|deleteCoachAthlete|requestCoachAthleteProfileImageUploadUrl)\(/);
});

test('touch screens get 44px small and icon buttons, and table text is at least 12px', () => {
  const css = read('src/styles/glass.css');
  const details = read('src/app/screens/WorkoutDetails.tsx');

  const coarse = css.slice(css.lastIndexOf('@media (pointer: coarse)'));
  assert.match(coarse, /\.g-btn-sm \{\s*min-height: 44px;/);
  assert.match(coarse, /\.g-icon-btn \{\s*min-width: 44px;\s*min-height: 44px;/);
  assert.match(css, /\.g-table th \{\s*text-align: start;\s*font-size: 12px;/);

  // The split row is the expand control; the chevron button is 44px tall for keyboard and touch.
  assert.match(details, /onClick=\{expandable \? \(\) => toggleExpandedStep\(group\.stepIndex\) : undefined\}/);
  assert.match(details, /event\.stopPropagation\(\); toggleExpandedStep\(group\.stepIndex\);/);
  assert.match(details, /-my-2\.5 inline-flex h-11 w-5/);
  assert.doesNotMatch(details, /h-6 w-4/);
  assert.doesNotMatch(details, /text-\[(9|10|11)px\][^"]*"[^>]*>\{?(formatWorkoutSplit|getActualPaceLabel|getPlannedRestLabel)/);
  assert.doesNotMatch(details, /py-3 text-\[11px\]|text-\[9px\]/);
});

test('the coach access fallback is a Glass state with human copy and a way out', () => {
  const routes = read('src/app/routes.tsx');

  assert.match(routes, /describeCoachAccessProblem\(\{ canReadPlanning, clubId: context\.clubId \|\| '' \}\)/);
  assert.match(routes, /<GlassEmptyState/);
  assert.doesNotMatch(routes, /club context|Contact support|bg-zinc-900\/50/);
});
