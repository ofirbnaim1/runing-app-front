import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { PASSWORD_MIN_LENGTH, validatePasswordChange } from './passwordPolicy.ts';

const valid = { currentPassword: 'old-password', newPassword: 'Exactly8', confirmPassword: 'Exactly8' };

test('minimum password length is 8', () => {
  assert.equal(PASSWORD_MIN_LENGTH, 8);
});

test('accepts a new password of exactly 8 characters', () => {
  assert.equal(validatePasswordChange(valid), '');
});

test('rejects new passwords shorter than 8 characters, measured after trimming like the server', () => {
  assert.equal(
    validatePasswordChange({ ...valid, newPassword: 'Seven77', confirmPassword: 'Seven77' }),
    'New password must be at least 8 characters.',
  );
  assert.equal(
    validatePasswordChange({ ...valid, newPassword: '  abc   ', confirmPassword: '  abc   ' }),
    'New password must be at least 8 characters.',
  );
});

test('keeps the existing required and confirmation checks', () => {
  assert.equal(validatePasswordChange({ ...valid, currentPassword: ' ' }), 'Current password is required.');
  assert.equal(validatePasswordChange({ ...valid, newPassword: '', confirmPassword: '' }), 'New password is required.');
  assert.equal(validatePasswordChange({ ...valid, confirmPassword: 'Exactly9' }), 'New password and confirmation do not match.');
});

test('a single new-password field skips the confirmation check', () => {
  assert.equal(validatePasswordChange({ currentPassword: 'old-password', newPassword: 'Exactly8' }), '');
});

test('Change Password screen uses the shared policy instead of a local minimum', () => {
  const source = readFileSync(resolve(import.meta.dirname, '../screens/ChangePassword.tsx'), 'utf8');

  assert.equal(/passwordMinLength\s*=\s*\d/.test(source), false);
  assert.ok(source.includes('validatePasswordChange('));
  // One new-password field with a show toggle: no confirmation, no rule line, no temporary-password banner.
  assert.equal(source.includes('confirm-password'), false);
  assert.equal(source.includes('change-password-rule'), false);
  assert.equal(source.includes('You are using a temporary password'), false);
});
