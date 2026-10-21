import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { endsSession } from '../utils/sessionExpiry.ts';

const read = (relativePath: string) => readFileSync(resolve(process.cwd(), relativePath), 'utf8');

test('/reset-password is a public route without a guard that would redirect signed-in users', () => {
  const routes = read('src/app/routes.tsx');
  assert.match(routes, /path: "\/reset-password",\s*Component: ResetPassword,/);
  assert.doesNotMatch(routes, /<(ProtectedRoute|PublicEntryRoute)><ResetPassword/);
});

test('the reset screen reads the link, applies the shared policy and posts the new password', () => {
  const screen = read('src/app/screens/ResetPassword.tsx');
  assert.match(screen, /readResetLinkParams\(location\.search\)/);
  assert.match(screen, /useState\(!link\)/);
  assert.match(screen, /validateNewPassword\(\{ newPassword, confirmPassword \}\)/);
  assert.match(screen, /await resetPasswordWithLink\(\{ userId: link\.userId, token: link\.token, newPassword \}\);/);
  assert.match(screen, /<GlassPasswordInput/);
  assert.match(screen, /min: PASSWORD_MIN_LENGTH/);
});

test('a successful reset drops the local session before sending the person to sign in', () => {
  const screen = read('src/app/screens/ResetPassword.tsx');
  const reset = screen.indexOf('await resetPasswordWithLink(');
  const logout = screen.indexOf('if (authenticated) await logout();');
  const done = screen.indexOf('setDone(true);');
  assert.ok(reset > 0 && logout > reset && done > logout);
  assert.match(screen, /t\(RESET_PASSWORD_DONE_MESSAGE\)/);
  assert.match(screen, /navigate\('\/login', \{ replace: true \}\)/);
});

test('an invalid link shows the server message and points to Forgot password on the sign-in screen', () => {
  const screen = read('src/app/screens/ResetPassword.tsx');
  assert.match(screen, /if \(isInvalidLinkMessage\(message\)\) setLinkInvalid\(true\);/);
  assert.match(screen, /\{error \|\| t\(RESET_LINK_INVALID_MESSAGE\)\}/);
  assert.match(screen, /<Link to="\/login"/);
  assert.match(screen, /passwordLinkThrottledMessage\(err\)/);
});

test('anonymous password-link calls never end the stored session', () => {
  for (const url of ['/api/auth/forgot-password', '/api/auth/reset-password']) {
    assert.equal(endsSession({ isAxiosError: true, response: { status: 401 }, config: { url } }), false, url);
  }
});
