import assert from 'node:assert/strict';
import test from 'node:test';
import type { AuthMeDto } from '../api/contracts';
import { isOnForcedScreen, resolveGateRedirect } from './healthDeclaration.ts';
import { ONBOARDING_PATH, buildOnboardingRequest, isOlderThanSixMonths, onboardingNextStep, onboardingStepOf } from './onboarding.ts';

const athlete = (extra: Partial<AuthMeDto> = {}) => ({ isAuthenticated: true, mustChangePassword: false, role: 'athlete', ...extra } as AuthMeDto);
const pending = athlete({ onboarding: { required: true } });

test('gate: a new athlete goes to the onboarding after the password and the declaration', () => {
  assert.equal(resolveGateRedirect(pending, '/'), ONBOARDING_PATH);
  assert.equal(resolveGateRedirect(pending, ONBOARDING_PATH), null);
  assert.equal(resolveGateRedirect({ ...pending, mustChangePassword: true }, ONBOARDING_PATH), '/change-password');
  const declaration = { required: true, reason: 'missing', currentVersion: '1', status: 'missing' } as AuthMeDto['healthDeclaration'];
  assert.equal(resolveGateRedirect({ ...pending, healthDeclaration: declaration }, ONBOARDING_PATH), '/health-declaration');
  // Athletes who were already registered never see it.
  assert.equal(resolveGateRedirect(athlete(), '/'), null);
  assert.equal(resolveGateRedirect(athlete({ onboarding: { required: false } }), '/'), null);
});

test('the onboarding is a forced screen only while required', () => {
  assert.equal(isOnForcedScreen(pending, ONBOARDING_PATH), true);
  assert.equal(isOnForcedScreen(athlete({ onboarding: { required: false } }), ONBOARDING_PATH), false);
});

test('steps continue after the password and the declaration', () => {
  assert.deepEqual(['garmin', 'result', 'notifications', 'done'].map((stage) => onboardingStepOf(stage as never)), [3, 4, 5, 6]);
});

test('a result older than six months, same rule as the server', () => {
  assert.equal(isOlderThanSixMonths('2026-04-27', '2026-10-28'), true);
  assert.equal(isOlderThanSixMonths('2026-04-28', '2026-10-28'), false);
  assert.equal(isOlderThanSixMonths('2026-02-27', '2026-08-31'), true);
  assert.equal(isOlderThanSixMonths('2026-02-28', '2026-08-31'), false);
  assert.equal(isOlderThanSixMonths('', '2026-10-28'), false);
});

test('the request is built only when everything required is there', () => {
  const today = '2026-10-28';
  assert.deepEqual(
    buildOnboardingRequest({ kind: 'result', distance: '10k', timeSeconds: 2700, date: '2026-09-01' }, today),
    { result: { distance: '10k', timeSeconds: 2700, date: '2026-09-01' } });
  assert.equal(buildOnboardingRequest({ kind: 'result', distance: '', timeSeconds: 2700, date: '2026-09-01' }, today), null);
  assert.equal(buildOnboardingRequest({ kind: 'result', distance: '5k', timeSeconds: null, date: '2026-09-01' }, today), null);
  assert.equal(buildOnboardingRequest({ kind: 'result', distance: '5k', timeSeconds: 1200, date: '2026-11-01' }, today), null);
  assert.deepEqual(buildOnboardingRequest({ kind: 'none', choice: 'garmin', thresholdPaceSeconds: null }, today), { noResultChoice: 'garmin' });
  assert.equal(buildOnboardingRequest({ kind: 'none', choice: 'threshold', thresholdPaceSeconds: null }, today), null);
  assert.deepEqual(
    buildOnboardingRequest({ kind: 'none', choice: 'threshold', thresholdPaceSeconds: 290 }, today),
    { noResultChoice: 'threshold', thresholdPaceSeconds: 290 });
  assert.equal(buildOnboardingRequest({ kind: 'none', choice: '', thresholdPaceSeconds: null }, today), null);
});

test('the last screen never shows paces, only what the coach does next', () => {
  for (const source of ['recent_result', 'old_result', 'garmin', 'threshold', 'test_run', ''] as const) {
    assert.doesNotMatch(onboardingNextStep(source), /\d:\d/);
  }
  assert.match(onboardingNextStep('old_result'), /test run/);
});
