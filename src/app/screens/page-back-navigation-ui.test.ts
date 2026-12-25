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
  assert.match(calendar, /withBackNavigation\(/);
  assert.match(calendar, /to: '\/workouts', label: t\('Workouts'\)/);
});

test('workout details use a Workouts direct-entry fallback and no longer list the legacy Calendar origin', () => {
  const details = read('src/app/screens/WorkoutDetails.tsx');

  assert.match(details, /isAthlete[\s\S]*?to: '\/workouts', label: t\('Workouts'\)/);
  assert.doesNotMatch(details, /to: '\/calendar'/);
});

test('coach detail origins retain the selected athlete and overview restores it', () => {
  const athleteView = read('src/app/screens/PlanningAthleteView.tsx');
  const details = read('src/app/screens/WorkoutDetails.tsx');

  assert.match(athleteView, /readAthleteViewParams\(searchParams\.toString\(\)\)/);
  assert.match(athleteView, /athleteOverviewRoute = `\/planning\/athlete-view\?athleteId=\$\{encodeURIComponent\(selectedAthleteId\)\}`/);
  assert.match(athleteView, /label: t\('Athlete'\)/);
  assert.match(details, /to: '\/planning\/athlete-view', label: t\('Athlete'\)/);
});

test('the athlete page never picks an athlete itself, and coach workouts never fall back to it without one', () => {
  const athleteView = read('src/app/screens/PlanningAthleteView.tsx');
  const details = read('src/app/screens/WorkoutDetails.tsx');
  const scheduled = read('src/app/screens/ScheduledWorkoutDetails.tsx');

  assert.doesNotMatch(athleteView, /items\[0\]\.athleteId/);
  assert.doesNotMatch(athleteView, /setSelectedAthleteId/);
  assert.match(athleteView, /athleteId\) return <Navigate to="\/planning\/athletes" replace \/>/);
  for (const screen of [details, scheduled]) {
    assert.match(screen, /coachWorkoutBackFallback\(/);
    assert.match(screen, /COACH_ROSTER_ORIGIN/);
    assert.match(screen, /COACH_CONVERSATIONS_ORIGIN/);
  }
});

test('Back returns to the screen that sent the user: the workout, the athlete page, You and Messages', () => {
  const details = read('src/app/screens/WorkoutDetails.tsx');
  const scheduled = read('src/app/screens/ScheduledWorkoutDetails.tsx');
  const calculator = read('src/app/screens/PlanningRaceCalculator.tsx');
  const forecasts = read('src/app/screens/RaceForecastAccuracy.tsx');

  assert.ok(forecasts.includes("allowedOrigins={[{ to: '/me', label: t('You') }]}"));

  assert.ok(details.includes("state={withBackNavigation({}, { to: `${location.pathname}${location.search}`, label: t('Workout') })} className={cls} data-testid=\"coach-athlete-identity\""));
  assert.ok(details.includes("{ to: '/messages', label: t('Messages') }"));
  assert.ok(scheduled.includes("{ to: '/messages', label: tk('Messages') }"));
  assert.ok(calculator.includes("allowedOrigins={[{ to: '/planning/athlete-view', label: t('Athlete') }, { to: '/me', label: t('You') }]}"));
});

test('planning hub origin is retained for the coach athlete overview', () => {
  const dashboard = read('src/app/screens/PlanningDashboard.tsx');
  const athleteView = read('src/app/screens/PlanningAthleteView.tsx');

  assert.match(dashboard, /back=\{hubBack\(\)\}/);
  assert.match(dashboard, /const hubBack = \(\) => \(\{ to: '\/planning', label: t\('Today'\) \}\);/);
  // The board (2026-12-25: its athlete names open this page) is an origin too.
  assert.ok(athleteView.includes("allowedOrigins={[{ to: '/planning', label: t('Today') }, { to: '/planning/assignments', label: t('Calendar') }, ...workoutBackOrigin(location.state)]}"));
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
  assert.match(changePassword, /PageBackNavigation fallback=\{\{ to: '\/me', label: t\('You'\) \}\}/);
  // You is a root screen: it has no Back control of its own.
  assert.doesNotMatch(read('src/app/screens/Me.tsx'), /PageBackNavigation/);
});

test('root screens do not render a page Back control', () => {
  const rootScreens = [
    'Workouts.tsx',
    'TrainingCalendar.tsx',
    'Me.tsx',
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

  assert.match(templates, /title=\{editing \? t\('Edit library workout'\) : t\('Create library workout'\)\}/);
  assert.doesNotMatch(templates, /PageBackNavigation/);
});

test('a root layout route restores scroll per history entry and records the Back trail', () => {
  const routes = read('src/app/routes.tsx');

  assert.match(routes, /<ScrollRestoration getKey=\{scrollKeyByEntry\} \/>/);
  assert.match(routes, /\(location\) => location\.key/);
  assert.match(routes, /<NavigationMemory \/>/);
  assert.match(routes, /element: <RootLayout \/>,\s*errorElement: <ScreenError \/>,\s*children: \[/);
});

test('the coach athlete overview writes the athlete back to the URL', () => {
  const view = read('src/app/screens/PlanningAthleteView.tsx');

  assert.match(view, /readAthleteViewParams\(searchParams\.toString\(\)\)/);
  assert.match(view, /athleteViewSearch\(\s*\{ athleteId: selectedAthleteId \}/);
  assert.match(view, /setSearchParams\(new URLSearchParams\(nextSearch\), \{ replace: true, state: location\.state \}\)/);
});

test('the dock and the rail show a visible label under each icon', () => {
  const css = read('src/styles/glass.css');
  for (const file of ['src/app/components/BottomNav.tsx', 'src/app/components/shell/SideRail.tsx']) {
    const nav = read(file);
    assert.match(nav, /<span className="g-nav-label">\{label\}<\/span>/, file);
    assert.match(nav, /const badge = navBadge\(key, (badges|railBadges)\);/, file);
    assert.match(nav, /<NavItemIcon icon=\{icon\} badge=\{badge\} \/>/, file);
    assert.doesNotMatch(nav, /sr-only/, file);
  }
  assert.match(css, /\.g-nav-label \{[\s\S]*?font: 600 12px/);
  // A floating, rounded capsule of translucent glass, WhatsApp style (approved 2026-10-26): items share the width,
  // the current tab sits in a darker pill, the bar clears the home indicator by at least 14px.
  const nav = read('src/app/components/BottomNav.tsx');
  assert.match(nav, /className="g-tabbar"/);
  assert.doesNotMatch(nav, /px-3|g-nav-dock/);
  assert.match(css, /\.g-tabbar \{[^}]*border-radius: 999px;[^}]*backdrop-filter: blur\(22px\) saturate\(160%\);/);
  assert.match(css, /\.g-tabbar \.g-nav-link \{\s*flex: 1 1 0;/);
  assert.match(css, /--g-dock-bottom: max\(14px, env\(safe-area-inset-bottom\)\);/);
  assert.match(css, /\.g-tabbar \.g-nav-link\[aria-current='page'\] \{\s*background: rgba\(10, 9, 14, 0\.55\);/);
  assert.doesNotMatch(css, /\.g-tabbar \.g-nav-link\[aria-current='page'\]::before/);
  // The floating filter dock and the content padding follow the dock height.
  assert.match(css, /bottom: calc\(var\(--g-dock-bottom\) \+ var\(--g-dock-item\) \+ 2 \* var\(--g-dock-pad\) \+ 12px\)/);
  assert.match(css, /\.g-shell\.app-shell-with-bottom-nav \{\s*padding-bottom: calc\(var\(--g-dock-bottom\) \+ var\(--g-dock-item\)/);
});

test('the old coach athletes list redirects into Planning and its session provider is gone', () => {
  const routes = read('src/app/routes.tsx');
  const app = read('src/app/App.tsx');

  assert.match(routes, /wiredLegacyRoutes\(\)\.map/);
  assert.doesNotMatch(routes, /path: "\/coach\/athletes"/);
  assert.match(read('src/app/navigation/legacyRoutes.ts'), /from: '\/coach\/athletes', to: '\/planning\/athletes', status: 'wired'/);
  assert.doesNotMatch(routes, /CoachAthletes|PlanningPlaceholder/);
  assert.doesNotMatch(app, /CoachSessionProvider|coach-session/);
  assert.doesNotMatch(read('src/app/api/coach.ts'), /\b(fetchCoachAthletes?|createCoachAthlete|updateCoachAthlete|deleteCoachAthlete|requestCoachAthleteProfileImageUploadUrl)\(/);
});

test('touch screens get 44px small and icon buttons, and table text is at least 12px', () => {
  const css = read('src/styles/glass.css');
  const details = read('src/app/components/workouts/PlannedVsActualCard.tsx');

  const coarse = css.slice(css.lastIndexOf('@media (pointer: coarse)'));
  assert.match(coarse, /\.g-btn-sm \{\s*min-height: 44px;/);
  assert.match(coarse, /\.g-icon-btn \{\s*min-width: 44px;\s*min-height: 44px;/);
  assert.match(css, /\.g-table th \{\s*text-align: start;\s*font-size: var\(--t-caption\);/);

  // The chevron button of a step row and the card toggle are 44px tall for keyboard and touch.
  assert.match(details, /onClick=\{\(\) => toggle\(block\.stepIndex\)\}/);
  assert.match(details, /inline-flex h-11 w-6/);
  assert.match(details, /min-h-11 w-full/);
  assert.doesNotMatch(details, /h-6 w-4/);
  assert.doesNotMatch(details, /text-\[(9|10|11)px\]/);
});

// 2026-12-12 owner bug: every assign flow opened from the board closed onto the top of the board.
test('the assign flow closes one history step back when the screen before it is the one it returns to', () => {
  const board = read('src/app/components/coach-board/CoachBoard.tsx');

  assert.match(board, /resolveBackAction\(\{ to, label: '' \}, previousEntryFor\(readTrail\(\), location\.key\)\)/);
  assert.match(board, /if \(action\?\.kind === 'history'\) navigate\(-1\); else navigate\(to\);/);
  // A flow that moved to another week opens the board on that week instead.
  assert.match(board, /weekStart === openedWeek/);
  // Replace / duplicate come back onto the workout's card: the board's own entry carries it.
  assert.match(board, /if \(action === 'replace' \|\| action === 'duplicate'\) replaceAddressParam\(OPEN_WORKOUT_PARAM, assignment\.assignedWorkoutId\);/);
});

test('the coach access fallback is a Glass state with human copy and a way out', () => {
  const routes = read('src/app/routes.tsx');

  assert.match(routes, /describeCoachAccessProblem\(\{ canReadPlanning, clubId: context\.clubId \|\| '' \}\)/);
  assert.match(routes, /<GlassEmptyState/);
  assert.doesNotMatch(routes, /club context|Contact support|bg-zinc-900\/50/);
});
