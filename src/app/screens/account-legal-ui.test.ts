import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const read = (relativePath: string) => readFileSync(resolve(process.cwd(), relativePath), 'utf8');

test('Garmin disconnect is the coach action: You only connects, the athlete menu disconnects after a confirmation', () => {
  const settings = read('src/app/components/me/GarminSettingsCard.tsx');
  assert.doesNotMatch(settings, /disconnectGarmin|Disconnect Garmin/);

  const menu = read('src/app/components/coach/athlete-view/AthleteActionsMenu.tsx');
  assert.doesNotMatch(menu, /window\.confirm|confirm\(/);
  assert.match(menu, /t\('Disconnect Garmin'\)/);
  assert.match(menu, /\{hasGarmin \? \(/);
  assert.match(menu, /await disconnectGarmin\(athlete\.email\);/);
  assert.match(menu, /onGarminDisconnected\?\.\(\)/);
});

test('/terms and /privacy are public routes outside the protected shell', () => {
  const routes = read('src/app/routes.tsx');

  assert.match(routes, /path: "\/terms",\s*Component: Terms,/);
  assert.match(routes, /path: "\/privacy",\s*Component: Privacy,/);
});

test('the legal pages switch only their own language, by reloading the page with ?lang=', () => {
  const frame = read('src/app/screens/legal/LegalPage.tsx');
  assert.match(frame, /<LegalLanguageSwitch pathname=\{location\.pathname\} \/>/);
  assert.match(frame, /href=\{`\$\{pathname\}\?lang=\$\{other\}`\}/);
  assert.doesNotMatch(frame, /LanguageToggle|setLang/);
});

test('the legal pages are marked as a dated draft and show the contact address as selectable text', () => {
  const frame = read('src/app/screens/legal/LegalPage.tsx');
  const privacy = read('src/app/screens/legal/Privacy.tsx');
  const terms = read('src/app/screens/legal/Terms.tsx');

  assert.match(frame, /export const LEGAL_LAST_UPDATED = '2026-10-26';/);
  // The date reads in the page's language ("26 באוקטובר 2026"), not a fixed English string.
  assert.match(frame, /toLocaleDateString\(lang === 'he' \? 'he-IL' : 'en-GB'/);
  assert.match(frame, /t\('Last updated \{date\}', \{ date \}\)/);
  assert.doesNotMatch(frame, /Draft/);
  assert.match(frame, /export const LEGAL_CONTACT_EMAIL = 'privacy@coachofir\.com';/);
  assert.match(frame, /className="select-all/);
  for (const page of [privacy, terms]) assert.match(page, /<LegalContactEmail \/>/);

  for (const topic of [/Garmin activities/, /Heart rate/, /Workouts:/, /Feedback:/, /Frankfurt/, /delete it within 30 days/, /Your Garmin data/, /VO2max/, /Cloudflare/, /OpenFreeMap/, /train AI models/, /disconnect at any time yourself/]) {
    assert.match(privacy, topic);
  }
});

test('the legal pages clear the iPhone status bar and use the app-wide page header: one nav row, then the title', () => {
  const frame = read('src/app/screens/legal/LegalPage.tsx');

  assert.match(frame, /pt-\[calc\(16px\+env\(safe-area-inset-top\)\)\]/);
  // Back and the language switch share one row (PageHeader leading); no separate brand row above it.
  assert.match(frame, /<PageHeader\s+leading=\{\([\s\S]*?<PageBackNavigation[\s\S]*?onBack=[\s\S]*?<LegalLanguageSwitch/);
  assert.doesNotMatch(frame, /<AuthBrand/);
  assert.match(frame, /eyebrow=\{<bdi>\{clubName\}<\/bdi>\}/);
  // No second, old-style back button (the language switch link is the only g-btn here).
  assert.doesNotMatch(frame, /<button[^>]*className="g-btn/);
});

test('You and the shared auth footer link to Terms and Privacy; Login, Welcome and the Garmin frame use the footer', () => {
  for (const file of ['src/app/components/auth/AuthFooterLinks.tsx', 'src/app/components/me/MeSections.tsx']) {
    const source = read(file);
    assert.ok(source.includes('to="/terms"'), `${file} links Terms`);
    assert.ok(source.includes('to="/privacy"'), `${file} links Privacy`);
  }
  for (const file of ['src/app/screens/Login.tsx', 'src/app/screens/Welcome.tsx', 'src/app/components/auth/GarminScreenFrame.tsx']) {
    assert.match(read(file), /<AuthFooterLinks\s/, `${file} renders the shared footer`);
  }
});

test('Connect Garmin buttons are at least 44px tall', () => {
  const connect = read('src/app/screens/ConnectGarmin.tsx');

  assert.doesNotMatch(connect, /g-btn-sm|h-\[34px\]|h-9\b/);
  assert.match(connect, /className="g-btn min-h-11 shrink-0"/);
});
