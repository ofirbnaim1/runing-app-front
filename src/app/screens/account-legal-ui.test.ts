import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const read = (relativePath: string) => readFileSync(resolve(process.cwd(), relativePath), 'utf8');

test('You can disconnect Garmin after an in-page confirmation that says what stops', () => {
  const settings = read('src/app/components/me/GarminSettingsCard.tsx');

  assert.doesNotMatch(settings, /window\.confirm|confirm\(/);
  assert.match(settings, /t\('Disconnect Garmin'\)/);
  assert.match(settings, /setConfirmingDisconnect\(true\)/);
  assert.match(settings, /Workouts from your coach won't reach your watch\./);
  assert.match(settings, /New runs won't sync to the app\./);
  assert.match(settings, /await disconnectGarmin\(garminEmail\);/);
  // Only offered while there is a connection to drop; afterwards the screen shows the connect state.
  assert.match(settings, /\{garminConnectionUi\.kind !== 'connect' \? \(/);
  assert.match(settings, /updateGarminStatus\(next\.connected \? disconnectedStatus\(next, garminEmail\) : next\);/);
  assert.match(settings, /status: 'disconnected',/);
});

test('/terms and /privacy are public routes outside the protected shell', () => {
  const routes = read('src/app/routes.tsx');

  assert.match(routes, /path: "\/terms",\s*Component: Terms,/);
  assert.match(routes, /path: "\/privacy",\s*Component: Privacy,/);
});

test('the legal pages are marked as a dated draft and show the contact address as selectable text', () => {
  const frame = read('src/app/screens/legal/LegalPage.tsx');
  const privacy = read('src/app/screens/legal/Privacy.tsx');
  const terms = read('src/app/screens/legal/Terms.tsx');

  assert.match(frame, /export const LEGAL_LAST_UPDATED = '15 Oct 2026';/);
  assert.match(frame, /t\('Draft, last updated \{date\}', \{ date: LEGAL_LAST_UPDATED \}\)/);
  assert.match(frame, /export const LEGAL_CONTACT_EMAIL = 'ofir@fitsmeworkout\.com';/);
  assert.match(frame, /className="select-all/);
  for (const page of [privacy, terms]) assert.match(page, /<LegalContactEmail \/>/);

  for (const topic of [/Garmin activities/, /Heart rate/, /Workouts:/, /Feedback:/, /Frankfurt/, /delete it within 30 days/, /Your Garmin data/]) {
    assert.match(privacy, topic);
  }
});

test('Login, You and Connect Garmin link to Terms and Privacy', () => {
  for (const file of ['src/app/screens/Login.tsx', 'src/app/components/me/MeSections.tsx', 'src/app/screens/ConnectGarmin.tsx']) {
    const source = read(file);
    assert.ok(source.includes('to="/terms"'), `${file} links Terms`);
    assert.ok(source.includes('to="/privacy"'), `${file} links Privacy`);
  }
});

test('Connect Garmin buttons are at least 44px tall', () => {
  const connect = read('src/app/screens/ConnectGarmin.tsx');

  assert.doesNotMatch(connect, /g-btn-sm|h-\[34px\]|h-9\b/);
  assert.match(connect, /className="g-btn min-h-11 shrink-0"/);
});
