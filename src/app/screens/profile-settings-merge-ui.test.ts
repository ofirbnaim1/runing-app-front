import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const read = (relativePath: string) => readFileSync(resolve(process.cwd(), relativePath), 'utf8');

// Profile and Settings were merged once and are split again: Profile is who you are, Settings is
// how the app behaves. The nav "You" item still opens /settings, which leads with a Profile row.

test('/settings and /profile are separate screens, and Settings leads with a Profile row', () => {
  const routes = read('src/app/routes.tsx');
  const settings = read('src/app/screens/Settings.tsx');
  const profile = read('src/app/screens/Profile.tsx');

  assert.ok(routes.includes('path: "/settings"'));
  assert.ok(routes.includes('path: "/profile"'));
  assert.doesNotMatch(settings, /<Navigate/);
  assert.match(settings, /<PageHeader title=\{t\('Settings'\)\}/);
  assert.ok(settings.indexOf('to="/profile"') < settings.indexOf('cardId="settings-garmin"'), 'the Profile row comes first');
  assert.match(profile, /title=\{t\('Profile'\)\}/);
  assert.doesNotMatch(profile, /SettingsPanel|Profile &amp; Settings|Profile & Settings/);
  assert.match(profile, /PageBackNavigation fallback=\{\{ to: '\/settings', label: t\('Settings'\) \}\}/);
});

test('the nav "You" item still opens Settings and stays active on Profile', () => {
  const nav = read('src/app/navigation/primaryNavigation.ts');
  assert.match(nav, /key: 'you', label: t\('You'\).*path: '\/settings'/);
  assert.match(nav, /pathname === '\/profile'/);
});

test('every account action stays reachable from Settings', () => {
  const settings = read('src/app/screens/Settings.tsx');

  assert.ok(settings.includes('to="/change-password"'));
  assert.ok(settings.includes('await logout();'));
  assert.ok(settings.includes("navigate('/login', { replace: true });"));
  assert.ok(settings.includes('navigateToGarminConnection(navigate)'));
  assert.ok(settings.includes('to="/terms"'));
  assert.ok(settings.includes('to="/privacy"'));
  assert.match(settings, /Units/);
  assert.match(settings, /<LanguageToggle/);
});

test('Profile holds name, photo, running profile and goals', () => {
  const profile = read('src/app/screens/Profile.tsx');

  assert.match(profile, /Change photo/);
  assert.match(profile, /<TrainingProfileSection/);
  assert.match(profile, /showGoalFields=\{athleteMode\}/);
});

test('the training section only loads for athletes and hides on 403 / 404 / 501', () => {
  const profile = read('src/app/screens/Profile.tsx');

  assert.match(profile, /if \(isAthleteRole\(current\.role \|\| ''\)\) \{\s*void loadTraining\(\);\s*void loadMetrics\(\);\s*\}/);
  assert.ok(profile.includes('isTrainingProfileUnavailable(err)'));
  assert.ok(profile.includes('{athleteMode && training ? <TrainingProfileSection'));
});

test('resting HR / LTHR are validated before any upload or save', () => {
  const profile = read('src/app/screens/Profile.tsx');
  const validate = profile.indexOf('validateHeartRateInputs(');
  const upload = profile.indexOf('const profileImageUrl = await uploadImageIfNeeded();');
  assert.ok(validate > 0 && validate < upload);
});

test('Profile shows the sticky save bar while dirty and asks before leaving', () => {
  const profile = read('src/app/screens/Profile.tsx');

  assert.match(profile, /const dirty = isFormDirty\(baselineForm, form, selectedImageFile != null\);/);
  assert.match(profile, /<UnsavedChangesBar dirty=\{dirty\} saving=\{saving\} formId="profile-form" onDiscard=\{discardChanges\} \/>/);
  assert.match(profile, /id="profile-form"/);
  assert.match(profile, /useUnsavedChangesGuard\(dirty && !saving\)/);
  assert.match(profile, /setBaselineForm\(loadedForm\);/);
});
