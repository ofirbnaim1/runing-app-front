import assert from 'node:assert/strict';
import test from 'node:test';
import { loginRedirectState, resolvePostLoginTarget, safeReturnPath } from './postLoginRedirect.ts';

test('returns to the saved page with its search and hash', () => {
  assert.equal(resolvePostLoginTarget({ from: '/workouts?status=done#recent' }, '/'), '/workouts?status=done#recent');
  assert.equal(resolvePostLoginTarget({ from: '/planning/athlete-view?athleteId=a%40b.com' }, '/'), '/planning/athlete-view?athleteId=a%40b.com');
});

test('falls back to the role default without a usable saved page', () => {
  for (const state of [null, undefined, 'x', {}, { from: '' }, { from: 42 }, { other: '/workouts' }]) {
    assert.equal(resolvePostLoginTarget(state, '/planning'), '/planning');
  }
});

test('never leaves the app: external, protocol-relative and backslash paths are rejected', () => {
  for (const from of [
    'https://evil.example/',
    '//evil.example/path',
    '/\\evil.example',
    '\\\\evil.example',
    '/\t/evil.example',
    'javascript:alert(1)',
    'workouts',
  ]) {
    assert.equal(resolvePostLoginTarget({ from }, '/'), '/', from);
  }
});

test('never returns to the sign-in pages', () => {
  for (const from of ['/login', '/login?x=1', '/LOGIN', '/login/', '/welcome', '/welcome#top']) {
    assert.equal(safeReturnPath(from), null, from);
  }
  assert.equal(safeReturnPath('/login-help'), '/login-help');
});

test('signing out from You and back in opens the role default, not You', () => {
  for (const from of ['/me', '/me/', '/ME', '/me#settings-notifications']) {
    assert.equal(resolvePostLoginTarget({ from }, '/'), '/', from);
  }
  assert.equal(resolvePostLoginTarget({ from: '/menu' }, '/'), '/menu');
});

test('route guards save the full location, search and hash included', () => {
  assert.deepEqual(loginRedirectState({ pathname: '/compare', search: '?a=1', hash: '#b' }), { from: '/compare?a=1#b' });
  assert.deepEqual(loginRedirectState({ pathname: '/owner' }), { from: '/owner' });
  assert.equal(resolvePostLoginTarget(loginRedirectState({ pathname: '/calendar', search: '?week=2026-10-12', hash: '' }), '/'), '/calendar?week=2026-10-12');
});

test('a signed-out reconnect link keeps ?reconnect=1 through sign-in', () => {
  const state = loginRedirectState({ pathname: '/connect-garmin', search: '?reconnect=1', hash: '' });
  assert.equal(resolvePostLoginTarget(state, '/'), '/connect-garmin?reconnect=1');
});
