import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const repoRoot = process.cwd();

function read(relativePath: string) {
  return readFileSync(resolve(repoRoot, relativePath), 'utf8');
}

test('Home exposes the existing Garmin flow through a state-aware CTA', () => {
  const home = read('src/app/screens/Home.tsx');

  assert.equal(home.includes('resolveGarminConnectionUi(garmin, dashboard.sync.connected)'), true);
  assert.equal(home.includes('navigateToGarminConnection(navigate)'), true);
  assert.equal(home.includes('{garminConnectionUi.actionLabel}'), true);
});

test('You keeps Garmin entry points athlete-only', () => {
  const me = read('src/app/screens/Me.tsx');
  const card = read('src/app/components/me/GarminSettingsCard.tsx');

  assert.equal(me.includes("=== 'athlete'"), true);
  // Only the athlete side renders the Account card, and only it turns Garmin on.
  assert.equal(/const side = isAthlete \? \([\s\S]*<MeAccountCard[\s\S]*showGarmin\r?\n[\s\S]*\) : \(/.test(me), true);
  assert.equal(read('src/app/components/me/MeSections.tsx').includes('export function MeCoachSettings'), true);
  assert.equal(/export function MeCoachSettings[\s\S]*GarminSettingsCard/.test(read('src/app/components/me/MeSections.tsx')), false);
  assert.equal(read('src/app/components/me/MeSections.tsx').includes('{showGarmin ? <GarminSettingsCard /> : null}'), true);
  assert.equal(card.includes('navigateToGarminConnection(navigate)'), true);
  assert.equal(card.includes('{garminConnectionUi.actionLabel}'), true);
});

test('existing Garmin route and screen authorization behavior remain registered', () => {
  const routes = read('src/app/routes.tsx');
  const connectGarmin = read('src/app/screens/ConnectGarmin.tsx');

  assert.equal(routes.includes('path: "/connect-garmin"'), true);
  assert.equal(routes.includes('Component: ConnectGarmin'), true);
  assert.equal(connectGarmin.includes("normalizedRole === 'owner' || normalizedRole === 'admin' || normalizedRole === 'coach'"), true);
  assert.equal(connectGarmin.includes("garmin?.status === 'connected' || garmin?.status === 'syncing'"), true);
  assert.equal(connectGarmin.includes('requestGarminAuthorizationUrl(selectedEmail.email)'), true);
});
