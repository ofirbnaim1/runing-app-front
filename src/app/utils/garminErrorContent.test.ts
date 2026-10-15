import assert from 'node:assert/strict';
import test from 'node:test';
import { GARMIN_CONNECT_TIMEOUT_CODE } from './garminConnectWait.ts';
import {
  GARMIN_ACCOUNT_ALREADY_CONNECTED,
  GARMIN_CALLBACK_FAILED,
  GARMIN_ERROR_FALLBACK,
  REFERENCE_CODE_COPIED,
  REFERENCE_CODE_COPY_FAILED,
  copyReferenceCode,
  resolveGarminErrorContent,
  resolveGarminReferenceCode,
  shouldOpenSuccessWhenConnected,
} from './garminErrorContent.ts';

const ALL_CODES = [GARMIN_ACCOUNT_ALREADY_CONNECTED, GARMIN_CALLBACK_FAILED, GARMIN_CONNECT_TIMEOUT_CODE];
const ALL_STATUSES = ['reconnect_required', 'disconnected', 'never_connected', 'error'];

test('the callback failure gets its own message, not "Garmin is not connected"', () => {
  const content = resolveGarminErrorContent({ errorCode: GARMIN_CALLBACK_FAILED, status: 'never_connected' });

  assert.equal(content.title, "Garmin didn't finish connecting");
  assert.notEqual(content.title, 'Garmin is not connected');
  assert.equal(content.actionLabel, 'Connect again');
  assert.equal(content.actionPath, '/connect-garmin');
});

test('each code has a distinct title, one reason, one fix and a primary action', () => {
  const titles = new Set<string>();
  for (const errorCode of ALL_CODES) {
    const content = resolveGarminErrorContent({ errorCode });
    assert.notEqual(content, GARMIN_ERROR_FALLBACK, errorCode);
    titles.add(content.title);
    for (const field of [content.title, content.reason, content.fix, content.actionLabel, content.actionPath]) {
      assert.equal(typeof field, 'string');
      assert.ok(field.trim().length > 0, `${errorCode} has every field`);
    }
  }
  assert.equal(titles.size, ALL_CODES.length);

  assert.equal(resolveGarminErrorContent({ errorCode: GARMIN_ACCOUNT_ALREADY_CONNECTED }).title, 'This Garmin account is already in use');
  assert.equal(resolveGarminErrorContent({ errorCode: GARMIN_CONNECT_TIMEOUT_CODE }).title, 'Garmin is taking too long');
});

test('codes match regardless of case and spacing; unknown codes get the generic message', () => {
  assert.equal(resolveGarminErrorContent({ errorCode: ' garmin_callback_failed ' }).title, "Garmin didn't finish connecting");
  assert.equal(resolveGarminErrorContent({ errorCode: 'SOMETHING_NEW' }), GARMIN_ERROR_FALLBACK);
});

test('without a code: a failed check, then the status, then the generic message', () => {
  assert.equal(resolveGarminErrorContent({ checkFailed: true, status: 'error' }).title, 'Could not check your Garmin connection');
  assert.equal(resolveGarminErrorContent({ status: 'reconnect_required' }).actionLabel, 'Reconnect Garmin');
  assert.equal(resolveGarminErrorContent({ status: 'reconnect_required' }).tone, 'partial');
  assert.equal(resolveGarminErrorContent({ status: 'never_connected' }).title, 'Garmin is not connected');
  assert.equal(resolveGarminErrorContent({ status: 'disconnected' }).actionLabel, 'Connect Garmin');
  assert.equal(resolveGarminErrorContent({ status: 'error' }).title, 'Something went wrong with your Garmin connection');
  assert.equal(resolveGarminErrorContent({ status: 'pending' }), GARMIN_ERROR_FALLBACK);
  assert.equal(resolveGarminErrorContent({}), GARMIN_ERROR_FALLBACK);
});

test('only the timeout (or no code) may switch to the success screen when Garmin is connected', () => {
  assert.equal(shouldOpenSuccessWhenConnected(''), true);
  assert.equal(shouldOpenSuccessWhenConnected(null), true);
  assert.equal(shouldOpenSuccessWhenConnected(GARMIN_CONNECT_TIMEOUT_CODE), true);
  assert.equal(shouldOpenSuccessWhenConnected(GARMIN_CALLBACK_FAILED), false);
  assert.equal(shouldOpenSuccessWhenConnected(GARMIN_ACCOUNT_ALREADY_CONNECTED), false);
  assert.equal(shouldOpenSuccessWhenConnected('SOMETHING_NEW'), false);
});

test('the reference code prefers the callback code and never shows free text', () => {
  assert.equal(resolveGarminReferenceCode(GARMIN_CALLBACK_FAILED, 'TOKEN_REFRESH_FAILED'), GARMIN_CALLBACK_FAILED);
  assert.equal(resolveGarminReferenceCode('', 'TOKEN_REFRESH_FAILED'), 'TOKEN_REFRESH_FAILED');
  assert.equal(resolveGarminReferenceCode('<b>Call 555-0100</b>', null), '');
  assert.equal(resolveGarminReferenceCode('two words', 'MISSING_CREDENTIALS'), 'MISSING_CREDENTIALS');
  assert.equal(resolveGarminReferenceCode(null, undefined), '');
});

test('copying the reference code reports success or a manual fallback', async () => {
  let copied = '';
  assert.equal(await copyReferenceCode('GARMIN_CALLBACK_FAILED', async (value) => { copied = value; }), REFERENCE_CODE_COPIED);
  assert.equal(copied, 'GARMIN_CALLBACK_FAILED');
  assert.equal(await copyReferenceCode('X', async () => { throw new Error('denied'); }), REFERENCE_CODE_COPY_FAILED);
  assert.equal(await copyReferenceCode('X', () => { throw new TypeError('no clipboard'); }), REFERENCE_CODE_COPY_FAILED);
});

test('error copy is plain language', () => {
  const technicalTerms = /backend|endpoint|frontend|\bAPI\b|callback|oauth|token|status code|source of truth/i;
  const contents = [
    ...ALL_CODES.map((errorCode) => resolveGarminErrorContent({ errorCode })),
    ...ALL_STATUSES.map((status) => resolveGarminErrorContent({ status })),
    resolveGarminErrorContent({ checkFailed: true }),
    GARMIN_ERROR_FALLBACK,
  ];
  for (const content of contents) {
    assert.doesNotMatch(`${content.title} ${content.reason} ${content.fix} ${content.actionLabel}`, technicalTerms, content.title);
  }
});
