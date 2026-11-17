import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const read = (relativePath: string) => readFileSync(resolve(process.cwd(), relativePath), 'utf8');

test('Connect Garmin offers "Not now" to Home instead of a Back that signs the athlete out', () => {
  const screen = read('src/app/screens/ConnectGarmin.tsx');

  assert.doesNotMatch(screen, /Back to login/);
  assert.doesNotMatch(screen, /handleBackToLogin/);
  assert.match(screen, /topAction=\{\([\s\S]*?onClick=\{\(\) => navigate\('\/'\)\}[\s\S]*?Not now[\s\S]*?\)\}/);
});

test('Connect Garmin has one retry action: the primary button, not a second link in the error', () => {
  const screen = read('src/app/screens/ConnectGarmin.tsx');

  assert.doesNotMatch(screen, /Try Garmin connection again/);
  assert.equal(screen.match(/onClick=\{handleConnect\}|onClick=\{\(\) => void handleConnect\(\)\}/g)?.length, 1);
});

test('Change Password signs out only during a forced password change', () => {
  const screen = read('src/app/screens/ChangePassword.tsx');

  assert.doesNotMatch(screen, /mustChangePassword \|\| error/);
  assert.match(screen, /\{mustChangePassword \? \(\s*<button type="button" onClick=\{\(\) => void handleBackToLogin\(\)\}/);
  assert.equal(screen.match(/handleBackToLogin\(\)/g)?.length, 1);
});

test('Change Password keeps the success message on screen until the person moves on', () => {
  const screen = read('src/app/screens/ChangePassword.tsx');
  const submit = screen.slice(screen.indexOf('const submit = async'), screen.indexOf('  return ('));

  assert.doesNotMatch(submit, /navigate\(|refresh\(/);
  assert.match(submit, /setSuccess\(t\('Your password is updated\.'\)\)/);
  assert.match(screen, /\{success \? \([\s\S]*?role="status"[\s\S]*?\{success\}/);
  // Forced flow: continue into the app after refreshing the session. Otherwise: back to You.
  assert.match(screen, /const handleContinue = async \(\) => \{\s*await refresh\(\);\s*navigate\('\/', \{ replace: true \}\);/);
  assert.match(screen, /onClick=\{\(\) => void handleContinue\(\)\}[\s\S]*?Continue/);
  assert.match(screen, /onClick=\{\(\) => navigate\('\/me'\)\}[\s\S]*?Back to You/);
});

function routeGuard(routes: string, name: string) {
  const start = routes.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `${name} exists`);
  const rest = routes.slice(start);
  const end = rest.search(/\r?\n\}\r?\n/);
  assert.ok(end > 0, `${name} ends`);
  return rest.slice(0, end);
}

test('every guard sends a signed-out visitor to /login with the page they asked for', () => {
  const routes = read('src/app/routes.tsx');

  for (const guard of ['ProtectedRoute', 'CoachRoute', 'OwnerRoute']) {
    const source = routeGuard(routes, guard);
    assert.match(source, /<Navigate to="\/login" replace state=\{loginRedirectState\(location\)\} \/>/, guard);
    assert.doesNotMatch(source, /<Navigate to="\/login" replace \/>/, guard);
  }
});

test('CoachRoute checks sign-in before sending non-coaches home', () => {
  const coachRoute = routeGuard(read('src/app/routes.tsx'), 'CoachRoute');

  const signInCheck = coachRoute.indexOf('if (!signedIn) {');
  const homeRedirect = coachRoute.indexOf('<Navigate to="/" replace />');
  assert.ok(signInCheck > 0 && homeRedirect > signInCheck, 'signed-out check runs before the role check');
});

test('a signed-in visitor on a public page still lands on their role default', () => {
  const publicRoute = routeGuard(read('src/app/routes.tsx'), 'PublicEntryRoute');

  assert.match(publicRoute, /return <Navigate to=\{resolveAuthenticatedRoute\(authContext, garmin\)\} replace \/>;/);
});

test('Login returns to the saved page, falling back to the role default', () => {
  const login = read('src/app/screens/Login.tsx');

  assert.match(login, /const location = useLocation\(\);/);
  assert.match(login, /navigate\(resolvePostLoginTarget\(location\.state, nextTarget\), \{ replace: true \}\);/);
});

test('Garmin loading slows down, then gives up, instead of spinning forever', () => {
  const screen = read('src/app/screens/GarminLoading.tsx');

  assert.match(screen, /const nextPhase = resolveGarminWaitPhase\(Date\.now\(\) - startedAt\);/);
  assert.match(screen, /if \(nextPhase === 'timed_out'\) \{\s*stop\(\);\s*navigate\(garminErrorPath\(GARMIN_CONNECT_TIMEOUT_CODE\), \{ replace: true \}\);/);
  assert.match(screen, /window\.setInterval\(tick, GARMIN_POLL_INTERVAL_MS\)/);
  // Unmount and Try again both stop the current polling.
  assert.match(screen, /return stop;\s*\}, \[athleteEmail, attempt, navigate, sessionLoading, updateGarminStatus\]\);/);
  assert.match(screen, /phase === 'slow' && <p className="g-sub m-0">\{t\('Still waiting for Garmin…'\)\}<\/p>/);
  assert.match(screen, /onClick=\{\(\) => setAttempt\(\(count\) => count \+ 1\)\}[\s\S]*?Try again/);
  assert.match(screen, /onClick=\{\(\) => navigate\('\/'\)\}[\s\S]*?Back to Home/);
});

test('Garmin loading treats any status other than connected or syncing as an error', () => {
  const screen = read('src/app/screens/GarminLoading.tsx');

  assert.match(screen, /navigate\(classifyGarminConnectionStatus\(next\.status\) === 'connected' \? '\/garmin-success' : '\/garmin-error', \{ replace: true \}\);/);
  assert.doesNotMatch(screen, /next\.status === 'never_connected'/);
});

test('Garmin error screen is short: one title, the reason, try once more or later, and a copyable reference code', () => {
  const screen = read('src/app/screens/GarminError.tsx');

  assert.match(screen, /const content = resolveGarminErrorContent\(\{\s*errorCode: callbackErrorCode,/);
  assert.match(screen, /\{expired \? content\.title : t\("We couldn't connect"\)\}/);
  assert.match(screen, /\{content\.reason\}/);
  assert.doesNotMatch(screen, /content\.fix|How to fix it/);
  assert.match(screen, /onClick=\{\(\) => navigate\(content\.actionPath\)\}[\s\S]*?\{expired \? content\.actionLabel : t\('Try once more'\)\}/);
  assert.match(screen, /onClick=\{\(\) => navigate\('\/'\)\}[\s\S]*?\{t\('Maybe later'\)\}/);
  assert.match(screen, /resolveGarminReferenceCode\(callbackErrorCode, status\?\.errorCode\)/);
  assert.match(screen, /aria-label=\{t\('Copy reference code'\)\}/);
  assert.match(screen, /select-all/);
  assert.match(screen, /aria-live="polite">\{copyStatus\}/);
  // A failed Garmin sign-in is not hidden by a status check, and its message shows without waiting.
  assert.match(screen, /if \(!athleteEmail \|\| !openSuccessWhenConnected\) \{/);
  assert.match(screen, /if \(sessionLoading \|\| \(loading && !callbackErrorCode\)\) \{/);
  assert.doesNotMatch(screen, /'\/welcome'/);
});

test('the Garmin status contract carries the optional workout-import permission', () => {
  const contracts = read('src/app/api/contracts.ts');
  const dto = contracts.slice(contracts.indexOf('export interface GarminConnectionStatusDto'), contracts.indexOf('export interface GarminAuthorizationStartResponseDto'));

  assert.match(dto, /workoutImportAllowed\?: boolean \| null;/);
  assert.match(contracts, /garmin: GarminConnectionStatusDto \| null;/);
});

test('Home, You and Connect Garmin show the workout-permission warning when it applies', () => {
  const home = read('src/app/screens/Home.tsx');
  const settings = read('src/app/components/me/GarminSettingsCard.tsx');
  const connect = read('src/app/screens/ConnectGarmin.tsx');
  const withReconnect = /\{isGarminWorkoutImportBlocked\(garmin\) \? \(\s*<GarminWorkoutPermissionWarning onReconnect=\{\(\) => navigateToGarminReconnect\(navigate\)\} \/>\s*\) : null\}/;

  assert.match(home, withReconnect);
  // Home: right under the Garmin connect prompt, above the dashboard content.
  assert.ok(home.indexOf('<GarminWorkoutPermissionWarning') < home.indexOf('Showing cached dashboard data'));
  assert.match(settings, withReconnect);
  assert.match(read('src/app/screens/Me.tsx'), /const side = isAthlete \? \([\s\S]*showGarmin\r?\n/, 'athlete-only Garmin section');
  assert.match(read('src/app/components/me/MeSections.tsx'), /\{showGarmin \? <GarminSettingsCard \/> : null\}/);
  // Connect Garmin: the warning, and the primary button reads "Reconnect Garmin".
  assert.match(connect, /const workoutImportBlocked = isGarminWorkoutImportBlocked\(garmin\);/);
  assert.match(connect, /\{workoutImportBlocked \? \(\s*<GarminWorkoutPermissionWarning \/>/);
  assert.match(connect, /const stayWhileConnected = workoutImportBlocked \|\| explicitReconnect \|\| appMoveNeeded;/);
  assert.match(connect, /const reconnecting = resolveGarminConnectionUi\(garmin\)\.kind === 'reconnect' \|\| stayWhileConnected;/);
});

test('Connect Garmin keeps a connected athlete on the screen to reconnect when Workout import is off or reconnect is explicit', () => {
  const connect = read('src/app/screens/ConnectGarmin.tsx');

  assert.match(connect, /const explicitReconnect = isExplicitGarminReconnect\(location\.search\);/);
  assert.match(connect, /if \(\(garmin\?\.status === 'connected' \|\| garmin\?\.status === 'syncing'\) && !stayWhileConnected\) \{/);
});

test('Connect Garmin lists sending the coach\'s workouts to the watch as a permission to keep on', () => {
  const connect = read('src/app/screens/ConnectGarmin.tsx');

  // The toggles to keep on are listed on the screen itself, Workout import highlighted.
  assert.match(connect, /\{ name: 'Workout import', hint: tk\('Workouts for your watch'\), key: true \}/);
  assert.match(connect, /t\('On the Garmin page, keep all of these checked'\)/);
});

test('/welcome is the signed-out landing page, linked from the Login logo; "/" still goes to sign-in', () => {
  const routes = read('src/app/routes.tsx');

  assert.match(routes, /path: "\/welcome",\s*element: <PublicEntryRoute><Welcome \/><\/PublicEntryRoute>,/);
  assert.match(routes, /const Welcome = lazyScreen\(screenChunks\.welcome, "Welcome"\);/);
  assert.match(read('src/app/navigation/routeChunks.ts'), /welcome: \(\) => import\('\.\.\/screens\/Welcome'\),/);
  assert.equal(existsSync(resolve(process.cwd(), 'src/app/screens/Welcome.tsx')), true);
  assert.match(read('src/app/screens/Login.tsx'), /<AuthBrand to="\/welcome"/);
  assert.match(routes, /path: "\/",\s*element: <ProtectedRoute><Home \/><\/ProtectedRoute>,/);
});
