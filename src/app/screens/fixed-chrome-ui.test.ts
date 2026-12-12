import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { dockShift, isKeyboardField, isKeyboardOpen } from '../components/shell/keyboard-field.ts';
import { wantsShellScroll } from '../navigation/pageScroll.ts';

const read = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');

test('the desktop main panel is not a containing block for fixed descendants', () => {
  const css = read('src/styles/glass.css');
  const panel = css.match(/\n\s+\.g-shell-main \{[^}]*\}/g)?.find((rule) => rule.includes('isolation')) ?? '';
  assert.match(panel, /isolation: isolate/);
  assert.doesNotMatch(panel, /backdrop-filter/);
  // 2026-11-23: the page sits on the scene, with no glass panel around it: the only ::before rule left turns it off
  // (the calm computer look's robot reads that it paints nothing).
  assert.deepEqual(css.match(/\.g-shell-main::before \{[^}]*\}/g), ['.g-shell-main::before { display: none; }']);
});

test('page overflow is clipped rather than hidden so sticky and fixed chrome keep their place', () => {
  const css = read('src/styles/index.css');
  assert.match(css, /@supports \(overflow: clip\)/);
  assert.match(css, /html \{[^}]*overscroll-behavior-y: none/);
  assert.doesNotMatch(read('src/styles/glass.css').match(/\nbody \{[^}]*\}/)?.[0] ?? '', /overflow-x/);
  assert.match(read('index.html'), /viewport-fit=cover/);
});

test('floating docks, toasts and bars render in a portal to <body>', () => {
  for (const file of [
    'src/app/components/glass/ChipDock.tsx',
    'src/app/components/profile/UnsavedChanges.tsx',
    'src/app/components/coach-board/BoardToast.tsx',
    'src/app/screens/PlanningAthletes.tsx',
  ]) {
    assert.match(read(file), /<FixedLayer>/, file);
  }
  assert.match(read('src/app/components/shell/FixedLayer.tsx'), /createPortal\(children, document\.body\)/);
});

test('the bottom nav steps aside while a text field has focus', () => {
  const nav = read('src/app/components/BottomNav.tsx');
  assert.match(nav, /focusin/);
  assert.match(nav, /data-keyboard-open/);
  const field = (tagName: string, extra: Record<string, unknown> = {}) => ({ tagName, ...extra }) as unknown as Element;
  assert.equal(isKeyboardField(field('INPUT', { type: 'text' })), true);
  assert.equal(isKeyboardField(field('INPUT', { type: 'tel' })), true);
  assert.equal(isKeyboardField(field('INPUT', { type: 'checkbox' })), false);
  assert.equal(isKeyboardField(field('TEXTAREA')), true);
  assert.equal(isKeyboardField(field('BUTTON')), false);
  assert.equal(isKeyboardField(null), false);
});

test('the bottom nav comes back once the keyboard closes, even if the field keeps focus', () => {
  const nav = read('src/app/components/BottomNav.tsx');
  assert.match(nav, /visualViewport/);
  assert.match(nav, /isConnected/);
  assert.match(nav, /\[pathname\]/);
  assert.equal(isKeyboardOpen(true, 400, 800), true);
  assert.equal(isKeyboardOpen(true, 760, 800), false); // keyboard dismissed, field still focused / browser bar only
  assert.equal(isKeyboardOpen(false, 400, 800), false);
  assert.equal(isKeyboardOpen(true, null, 0), true);
});

test('structure bars condense and clip so a many-step workout never widens the page', () => {
  const card = read('src/app/components/week/WeekEntryCard.tsx');
  assert.match(card, /condenseStructureSegments\(/);
  assert.match(card, /overflow-hidden/);
  assert.doesNotMatch(card, /min-w-\[6px\]/);
  // The scheduled screen draws the Library's one-row strip (2026-11-03); the old profile still shrinks past 24 blocks.
  assert.match(read('src/app/screens/ScheduledWorkoutDetails.tsx'), /<StructureStrip steps=\{steps\} \/>/);
  const bar = read('src/app/components/planning/WorkoutStructureBar.tsx');
  assert.match(bar, /blockCount > 24/);
  assert.doesNotMatch(bar, /min-w-\[6px\]/);
});

test('the main pace ring shows the clock only, never the localized unit glued to it', () => {
  const screen = read('src/app/screens/ScheduledWorkoutDetails.tsx');
  assert.match(screen, /label=\{formatPaceClock\(mainPace\.paceSecondsPerKm\)\}/);
  assert.match(read('src/app/components/glass/Ring.tsx'), /ringLabelFontSize/);
});

test('the bottom nav is pinned to the visible bottom even when iOS leaves the layout viewport at the keyboard height', () => {
  // Layout viewport stuck at 520px on an 844px screen: the dock moves down by the gap.
  assert.equal(dockShift(520, 0, 844), 324);
  // Already moved: measured with the shift applied, it stays.
  assert.equal(dockShift(844, 324, 844), 324);
  // Normal page, or a 1px rounding gap: no shift.
  assert.equal(dockShift(844, 0, 844), 0);
  assert.equal(dockShift(843.4, 0, 844), 0);
  // The viewport recovered: the shift goes back to 0.
  assert.equal(dockShift(1168, 324, 844), 0);
  // Pinch-zoomed: left to the browser.
  assert.equal(dockShift(520, 0, 844, 2), 0);
  // Back from the background iOS reports a short viewport (520px) for a moment: the dock never lifts to it.
  assert.equal(dockShift(844, 0, 520), 0);
  assert.equal(dockShift(844, 324, 196), 0);
  // Browser toolbar / home-indicator changes while scrolling (smaller than a keyboard): left to the browser.
  assert.equal(dockShift(844, 0, 904), 0);
  assert.equal(dockShift(810, 0, 844), 0);
  assert.equal(dockShift(694, 0, 844), 0);

  const nav = readFileSync(resolve(process.cwd(), 'src/app/components/BottomNav.tsx'), 'utf8');
  assert.match(nav, /useDockPinned\(navRef\)/);
  assert.match(nav, /viewport\.offsetTop \+ viewport\.height/);
  assert.match(nav, /viewport\.addEventListener\('resize', schedule\)/);
  assert.match(nav, /document\.addEventListener\('focusout', settle\)/);
  // A scroll never moves the dock by itself, and never resets the page scroll (that stopped momentum scrolling).
  assert.match(nav, /window\.addEventListener\('scroll', onScroll/);
  assert.match(nav, /const onScroll = \(\) => \{ if \(shift\) schedule\(\); \}/);
  assert.doesNotMatch(nav, /addEventListener\('scroll', schedule/);
  assert.match(nav, /afterFocusOut && viewport\.offsetTop > 0/);
});

test('screen card captures leave the bottom tab bar out', () => {
  const nav = read('src/app/components/BottomNav.tsx');
  assert.match(nav, /data-glass="nav-dock"[\s\S]*data-capture-skip="true"/);
  assert.match(read('src/app/components/share/screenCardsCapture.ts'), /dataset\.captureSkip === 'true'/);
});

// 2026-11-23, iPhone iOS 26.0 installed app: the tab bar and the questionnaire footer jumped while scrolling and
// rode with the content. The document no longer scrolls there; the shell does.
test('in the installed phone app the page scrolls inside the shell, not the document', () => {
  assert.equal(wantsShellScroll(true, 390), true);
  assert.equal(wantsShellScroll(true, 1023), true);
  assert.equal(wantsShellScroll(true, 1024), false); // computer: the rail, no tab bar
  assert.equal(wantsShellScroll(false, 390), false); // Safari folds its toolbar only on a document scroll
  const css = read('src/styles/glass.css');
  assert.match(css, /html\[data-page-scroll='shell'\] \{\s*height: 100%;\s*overflow: hidden;/);
  // iOS 26.0 cut an installed app short by the top inset when the document fit the screen (a black strip under the
  // tab bar, 2026-11-23): the body overflows by that inset, the root stays one screen tall.
  assert.match(css, /html\[data-page-scroll='shell'\] body \{[^}]*height: calc\(100% \+ env\(safe-area-inset-top, 0px\) \+ 1px\);/);
  assert.match(css, /html\[data-page-scroll='shell'\] #root \{\s*height: calc\(100% - env\(safe-area-inset-top, 0px\) - 1px\);/);
  assert.match(css, /html\[data-page-scroll='shell'\] \.g-shell \{[^}]*overflow-y: auto;/);
  assert.match(read('src/app/routes.tsx'), /function AppShell[\s\S]{0,400}useShellScroll\(\);/);
});

// 2026-12-12, owner's iPhone, installed app: the sign-in brand row sat behind the status bar and a black strip
// showed under the legal links.
test('the sign-in screen starts under the status bar and fills the installed phone app', () => {
  const login = read('src/app/screens/Login.tsx');
  // Owner's devices first: the new top and the standalone cure are on only where the club seal is.
  assert.match(login, /\$\{ownerFirst \? ' app-screen--still pt-safe' : ''\}/);
  assert.match(login, /ownerFirst \? 'pb-\[calc\(env\(safe-area-inset-bottom\)\+1\.5rem\)\]' : 'pb-6 pt-6'/);
  assert.match(read('src/app/screens/Welcome.tsx'), /\$\{ownerFirst \? ' app-screen--still pt-safe' : ''\}/);
  const css = read('src/styles/glass.css');
  assert.match(css, /@media \(display-mode: standalone\) and \(max-width: 1023\.98px\) \{\s*html:has\(\.app-screen--still\) \{\s*height: 100%;\s*overflow: hidden;/);
  assert.match(css, /html:has\(\.app-screen--still\) body \{\s*height: calc\(100% \+ env\(safe-area-inset-top, 0px\) \+ 1px\);/);
  assert.match(css, /html:has\(\.app-screen--still\) #root \{\s*height: calc\(100% - env\(safe-area-inset-top, 0px\) - 1px\);\s*overflow-y: auto;/);
});

// 2026-12-12, owner's iPhone: the floating install hint covered the sign-in button.
test('on sign-in and welcome the install hint is part of the page, and the floating one steps aside', () => {
  for (const file of ['src/app/screens/Login.tsx', 'src/app/screens/Welcome.tsx']) {
    assert.match(read(file), /\{ownerFirst \? <InstallAppPrompt inline \/> : null\}\s*<AuthFooterLinks/, file);
  }
  assert.match(read('src/styles/index.css'), /body:has\(\.rc-install-inline\) \.rc-install-float \{ display: none; \}/);
  assert.match(read('src/app/components/InstallAppPrompt.tsx'), /inline \? 'rc-install-inline' : 'rc-install-float pointer-events-none fixed/);
});

test('screens move the page through pageScroll, never the window directly', () => {
  for (const file of [
    'src/app/navigation/NavigationMemory.tsx',
    'src/app/screens/TrainingCalendar.tsx',
    'src/app/components/workouts/ActivityAnchorBar.tsx',
    'src/app/components/intake/IntakeFlow.tsx',
    'src/app/components/coach-board/AssignFlow.tsx',
    'src/app/screens/PlanningAthleteView.tsx',
  ]) {
    const source = read(file);
    assert.doesNotMatch(source, /window\.scroll(To|By)\(|window\.scrollY|window\.addEventListener\('scroll'/, file);
  }
  for (const file of ['src/app/screens/Messages.tsx', 'src/app/components/coach/athlete-view/AthleteConversationsTab.tsx']) {
    assert.match(read(file), /return lockPageScroll\(\);/, file);
  }
});
