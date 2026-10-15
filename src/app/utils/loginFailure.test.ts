import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { isRejectedLogin, LOGIN_FAILED_MESSAGE, loginThrottledMessage } from './loginFailure.ts';

const loginError = (status: number, url = '/api/auth/login') => ({ isAxiosError: true, response: { status }, config: { url } });

test('every rejected login is reported with the same message', () => {
  for (const status of [400, 401, 403, 404, 409, 423]) {
    assert.equal(isRejectedLogin(loginError(status)), true, `status ${status}`);
  }
  assert.equal(LOGIN_FAILED_MESSAGE, 'Invalid email or password.');
});

test('rate limits, server and network errors keep their own message', () => {
  assert.equal(isRejectedLogin(loginError(429)), false);
  assert.equal(isRejectedLogin(loginError(500)), false);
  assert.equal(isRejectedLogin({ isAxiosError: true, config: { url: '/api/auth/login' } }), false);
  assert.equal(isRejectedLogin(new Error('boom')), false);
  assert.equal(isRejectedLogin(null), false);
});

test('only the login request itself is masked', () => {
  assert.equal(isRejectedLogin(loginError(401, '/api/auth/me')), false);
  assert.equal(isRejectedLogin(loginError(403, '/api/garmin/connection-status')), false);
});

test('a locked sign-in says how long to wait', () => {
  const throttled = (retryAfter?: string, url = '/api/auth/login') => ({
    isAxiosError: true,
    response: { status: 429, headers: retryAfter === undefined ? {} : { 'retry-after': retryAfter } },
    config: { url },
  });
  assert.equal(loginThrottledMessage(throttled('840')), 'Too many sign-in attempts. Try again in 14 minutes.');
  assert.equal(loginThrottledMessage(throttled('30')), 'Too many sign-in attempts. Try again in 1 minute.');
  assert.equal(loginThrottledMessage(throttled()), 'Too many sign-in attempts. Try again in a few minutes.');
  assert.equal(loginThrottledMessage(throttled('840', '/api/auth/me')), null);
  assert.equal(loginThrottledMessage(loginError(401)), null);
  assert.equal(loginThrottledMessage(null), null);
});

test('the Login screen shows the lock message first, then the uniform message for rejected logins', () => {
  const login = readFileSync(resolve(process.cwd(), 'src/app/screens/Login.tsx'), 'utf8');
  assert.match(login, /setError\(loginThrottledMessage\(err\) \?\? \(isRejectedLogin\(err\) \? t\(LOGIN_FAILED_MESSAGE\) : toApiError\(err\)\.message\)\);/);
});
