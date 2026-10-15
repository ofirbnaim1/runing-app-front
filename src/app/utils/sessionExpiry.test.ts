import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { endsSession, isUnauthorizedResponse } from './sessionExpiry.ts';

const httpError = (status: number, url: string) => ({ isAxiosError: true, response: { status }, config: { url } });

test('a 401 on a data call ends the session', () => {
  for (const url of ['/api/athlete/workouts', '/api/dashboard/home?athleteEmail=a%40b.c', '/api/auth/me', '/api/coach/roster']) {
    assert.equal(endsSession(httpError(401, url)), true, url);
  }
});

test('a 401 on login, change-password or logout does not end the session', () => {
  for (const url of ['/api/auth/login', '/api/auth/change-password', '/api/session/logout']) {
    assert.equal(endsSession(httpError(401, url)), false, url);
  }
});

test('other failures never end the session', () => {
  assert.equal(endsSession(httpError(403, '/api/coach/roster')), false);
  assert.equal(endsSession(httpError(500, '/api/auth/me')), false);
  assert.equal(endsSession({ isAxiosError: true, config: { url: '/api/auth/me' } }), false);
  assert.equal(endsSession(new Error('Network Error')), false);
  assert.equal(endsSession(null), false);
  assert.equal(isUnauthorizedResponse(httpError(401, '/api/auth/me')), true);
});

const client = readFileSync(resolve(process.cwd(), 'src/app/api/client.ts'), 'utf8');
const provider = readFileSync(resolve(process.cwd(), 'src/app/session-provider.tsx'), 'utf8');

test('the API client reports rejected tokens to the session', () => {
  assert.match(client, /interceptors\.response\.use/);
  assert.match(client, /endsSession\(error\)/);
  assert.match(provider, /setSessionEndedHandler\(/);
});

test('a failed session refresh keeps the token unless the server rejected it', () => {
  const refreshCatch = provider.slice(provider.indexOf('} catch (err) {'), provider.indexOf('} finally {'));
  assert.match(refreshCatch, /isUnauthorizedResponse\(err\)/);
});
