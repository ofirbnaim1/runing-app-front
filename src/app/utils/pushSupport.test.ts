import assert from 'node:assert/strict';
import test from 'node:test';
import { describeDevice, isIosDevice, resolvePushSupportState, urlBase64ToUint8Array, type PushEnvironment } from './pushSupport.ts';

const base: PushEnvironment = {
  isIos: false,
  isStandalone: false,
  hasServiceWorker: true,
  hasPushManager: true,
  hasNotification: true,
  permission: 'default',
  serverEnabled: true,
  subscribed: false,
};
const state = (patch: Partial<PushEnvironment>) => resolvePushSupportState({ ...base, ...patch });

test('a capable browser with server keys can enable notifications', () => {
  assert.equal(state({}), 'can-enable');
  assert.equal(state({ subscribed: true, permission: 'granted' }), 'enabled');
});

test('iPhone outside the home-screen app is told to install first, even though the Push API is missing there', () => {
  assert.equal(state({ isIos: true, isStandalone: false, hasPushManager: false }), 'ios-install');
  assert.equal(state({ isIos: true, isStandalone: true }), 'can-enable');
  assert.equal(state({ isIos: true, isStandalone: true, hasPushManager: false }), 'unsupported');
});

test('missing browser APIs mean unsupported', () => {
  assert.equal(state({ hasServiceWorker: false }), 'unsupported');
  assert.equal(state({ hasPushManager: false }), 'unsupported');
  assert.equal(state({ hasNotification: false }), 'unsupported');
});

test('server state: loading, and disabled when the backend has no keys', () => {
  assert.equal(state({ serverEnabled: null }), 'checking');
  assert.equal(state({ serverEnabled: false }), 'server-disabled');
  // Unsupported still wins while the config is loading, so the card never shows a spinner on dead devices.
  assert.equal(state({ serverEnabled: null, hasPushManager: false }), 'unsupported');
});

test('a refused permission shows denied; a granted permission without a subscription can enable again', () => {
  assert.equal(state({ permission: 'denied' }), 'denied');
  assert.equal(state({ permission: 'denied', subscribed: true }), 'denied');
  assert.equal(state({ permission: 'granted', subscribed: false }), 'can-enable');
  assert.equal(state({ permission: 'default', subscribed: true }), 'can-enable');
});

test('iOS detection covers iPhone, iPad and iPadOS reporting as a touch Mac', () => {
  assert.equal(isIosDevice('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)'), true);
  assert.equal(isIosDevice('Mozilla/5.0 (iPad; CPU OS 16_4 like Mac OS X)'), true);
  assert.equal(isIosDevice('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'MacIntel', 5), true);
  assert.equal(isIosDevice('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'MacIntel', 0), false);
  assert.equal(isIosDevice('Mozilla/5.0 (Linux; Android 14; Pixel 8)'), false);
});

test('device labels are short and recognisable', () => {
  assert.equal(describeDevice('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)'), 'iPhone');
  assert.equal(describeDevice('Mozilla/5.0 (Linux; Android 14; Pixel 8)'), 'Android');
  assert.equal(describeDevice('Mozilla/5.0 (Windows NT 10.0; Win64; x64)'), 'Windows');
  assert.equal(describeDevice('curl/8'), 'Browser');
});

test('the VAPID public key converts from base64url to bytes', () => {
  const bytes = urlBase64ToUint8Array('BAECAwQ-_w');
  assert.deepEqual(Array.from(bytes), [4, 1, 2, 3, 4, 62, 255]);
});
