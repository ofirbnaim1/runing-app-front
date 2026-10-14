import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const read = (relativePath: string) => readFileSync(resolve(process.cwd(), relativePath), 'utf8');

test('/settings stays routed and lands on the settings section of the merged Profile screen', () => {
  const routes = read('src/app/routes.tsx');
  const settings = read('src/app/screens/Settings.tsx');
  const profile = read('src/app/screens/Profile.tsx');

  assert.ok(routes.includes('path: "/settings"'));
  assert.ok(routes.includes('path: "/profile"'));
  assert.match(settings, /<Navigate to=\{\{ pathname: '\/profile', hash: '#settings' \}\} replace \/>/);
  assert.match(settings, /id="settings"/);
  assert.ok(profile.includes('<SettingsPanel ref={settingsHeadingRef}'));
  assert.ok(profile.includes("location.hash !== '#settings'"));
});

test('every account action stays reachable from the merged screen', () => {
  const settings = read('src/app/screens/Settings.tsx');

  assert.ok(settings.includes('to="/change-password"'));
  assert.ok(settings.includes('await logout();'));
  assert.ok(settings.includes("navigate('/login', { replace: true });"));
  assert.ok(settings.includes('navigateToGarminConnection(navigate)'));
});

test('the training section only loads for athletes and hides on 403 / 404 / 501', () => {
  const profile = read('src/app/screens/Profile.tsx');

  assert.ok(profile.includes("if (isAthleteRole(current.role || '')) void loadTraining();"));
  assert.ok(profile.includes('isTrainingProfileUnavailable(err)'));
  assert.ok(profile.includes('{athleteMode && training ? <TrainingProfileSection'));
});

test('resting HR / LTHR are validated before any upload or save', () => {
  const profile = read('src/app/screens/Profile.tsx');
  const validate = profile.indexOf('validateHeartRateInputs(');
  const upload = profile.indexOf('const profileImageUrl = await uploadImageIfNeeded();');
  assert.ok(validate > 0 && validate < upload);
});
