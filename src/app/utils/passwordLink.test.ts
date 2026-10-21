import assert from 'node:assert/strict';
import test from 'node:test';
import {
  INVITE_EMAIL_FAILED_MESSAGE,
  inviteResult,
  isInvalidLinkMessage,
  memberResetResult,
  passwordLinkThrottledMessage,
  readResetLinkParams,
  RESET_EMAIL_FAILED_MESSAGE,
  RESET_LINK_INVALID_MESSAGE,
} from './passwordLink.ts';

test('the emailed link needs both uid and token', () => {
  assert.deepEqual(readResetLinkParams('?uid=u-1&token=abc%2Bdef'), { userId: 'u-1', token: 'abc+def' });
  assert.equal(readResetLinkParams('?uid=u-1'), null);
  assert.equal(readResetLinkParams('?token=abc'), null);
  assert.equal(readResetLinkParams('?uid=%20&token=abc'), null);
  assert.equal(readResetLinkParams(''), null);
});

test('only the server link-expired wording counts as an invalid link', () => {
  assert.equal(isInvalidLinkMessage(RESET_LINK_INVALID_MESSAGE), true);
  assert.equal(isInvalidLinkMessage('New password must be at least 8 characters.'), false);
});

test('a throttled request says how long to wait', () => {
  const throttled = (retryAfter?: string) => ({
    isAxiosError: true,
    response: { status: 429, headers: retryAfter === undefined ? {} : { 'retry-after': retryAfter } },
  });
  assert.equal(passwordLinkThrottledMessage(throttled('60')), 'Too many attempts. Try again in 1 minute.');
  assert.equal(passwordLinkThrottledMessage(throttled('600')), 'Too many attempts. Try again in 10 minutes.');
  assert.equal(passwordLinkThrottledMessage(throttled()), 'Too many attempts. Try again in a few minutes.');
  assert.equal(passwordLinkThrottledMessage({ isAxiosError: true, response: { status: 400 } }), null);
  assert.equal(passwordLinkThrottledMessage(null), null);
});

test('an invite result tells sent, failed and existing-account apart', () => {
  assert.deepEqual(inviteResult({ email: 'a@b.c', inviteEmailSent: true, userCreated: true }), {
    tone: 'success',
    message: 'Invite email sent to a@b.c. The link is valid for 72 hours.',
  });
  assert.deepEqual(inviteResult({ email: 'a@b.c', inviteEmailSent: false, userCreated: true }), {
    tone: 'warning',
    message: INVITE_EMAIL_FAILED_MESSAGE,
  });
  for (const userCreated of [false, undefined]) {
    const existing = inviteResult({ email: 'a@b.c', inviteEmailSent: false, userCreated });
    assert.equal(existing.tone, 'success');
    assert.match(existing.message, /existing password, or use Forgot password/);
  }
});

test('a member reset result reports the email or a warning', () => {
  assert.deepEqual(memberResetResult({ email: 'a@b.c', emailSent: true }), {
    tone: 'success',
    message: 'Password reset. We emailed a@b.c a link to choose a new password (valid for 72 hours). Their old password no longer works.',
  });
  assert.deepEqual(memberResetResult({ email: 'a@b.c', emailSent: false }), { tone: 'warning', message: RESET_EMAIL_FAILED_MESSAGE });
});
