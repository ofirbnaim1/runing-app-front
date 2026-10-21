import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const repoRoot = process.cwd();

function read(relativePath: string) {
  return readFileSync(resolve(repoRoot, relativePath), 'utf8');
}

test('Login opens an inline forgot-password form prefilled with the sign-in email', () => {
  const login = read('src/app/screens/Login.tsx');

  assert.doesNotMatch(login, /temporaryPassword|Temporary Password|clipboard|PASSWORD_RESET_HELP_MESSAGE/);
  assert.match(login, /aria-expanded=\{showForgotPassword\}/);
  assert.match(login, /aria-controls="login-forgot-password"/);
  assert.match(login, /\{showForgotPassword \? <ForgotPasswordPanel id="login-forgot-password" initialEmail=\{email\} \/> : null\}/);
  // The panel is its own form, so it must sit outside the sign-in form.
  assert.ok(login.indexOf('<ForgotPasswordPanel') > login.indexOf('</form>'));
});

test('the forgot-password panel shows one generic answer and the throttle message', () => {
  const panel = read('src/app/components/auth/ForgotPasswordPanel.tsx');

  assert.match(panel, /await requestPasswordReset\(trimmed\);/);
  assert.match(panel, /role="status"[^>]*>\s*\{t\(FORGOT_PASSWORD_SENT_MESSAGE\)\}/);
  assert.match(panel, /setError\(passwordLinkThrottledMessage\(err\) \?\? toApiError\(err\)\.message\);/);
  assert.match(panel, /role="alert"/);
  assert.match(panel, /t\('Send reset link'\)/);
  // The answer never echoes the server body, so it cannot reveal whether the account exists.
  assert.doesNotMatch(panel, /response\.message|\.data\.message/);
});

test('the API layer calls the forgot and reset password endpoints', () => {
  const api = read('src/app/api/runcompare.ts');
  assert.match(api, /export async function requestPasswordReset\(email: string\)/);
  assert.match(api, /apiClient\.post<PasswordLinkResponseDto>\('\/api\/auth\/forgot-password', payload\)/);
  assert.match(api, /export async function resetPasswordWithLink\(payload: ResetPasswordWithLinkRequestDto\)/);
  assert.match(api, /apiClient\.post<PasswordLinkResponseDto>\('\/api\/auth\/reset-password', payload\)/);

  const contracts = read('src/app/api/contracts.ts');
  assert.match(contracts, /export interface ForgotPasswordRequestDto \{\s*email: string;\s*\}/);
  assert.match(contracts, /export interface ResetPasswordWithLinkRequestDto \{\s*userId: string;\s*token: string;\s*newPassword: string;\s*\}/);
});
