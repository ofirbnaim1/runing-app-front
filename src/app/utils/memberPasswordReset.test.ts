import assert from 'node:assert/strict';
import test from 'node:test';
import { canResetMemberPassword, COPY_DONE_MESSAGE, COPY_FAILED_MESSAGE, copyText } from './memberPasswordReset.ts';

test('a member can reset only members whose role is below theirs', () => {
  assert.equal(canResetMemberPassword('coach', 'athlete', false), true);
  assert.equal(canResetMemberPassword('coach', 'coach', false), false);
  assert.equal(canResetMemberPassword('coach', 'admin', false), false);
  assert.equal(canResetMemberPassword('admin', 'coach', false), true);
  assert.equal(canResetMemberPassword('admin', 'owner', false), false);
  assert.equal(canResetMemberPassword('owner', 'admin', false), true);
  assert.equal(canResetMemberPassword(' Owner ', 'Athlete', false), true);
});

test('nobody resets their own password, athletes reset nobody, and unknown roles are refused', () => {
  assert.equal(canResetMemberPassword('owner', 'coach', true), false);
  assert.equal(canResetMemberPassword('athlete', 'athlete', false), false);
  assert.equal(canResetMemberPassword('owner', 'guest', false), false);
  assert.equal(canResetMemberPassword(undefined, 'athlete', false), false);
});

test('copyText reports success and failure without throwing', async () => {
  const copied: string[] = [];
  assert.equal(await copyText('ABCD2345', async (value) => { copied.push(value); }), COPY_DONE_MESSAGE);
  assert.deepEqual(copied, ['ABCD2345']);
  assert.equal(await copyText('ABCD2345', async () => { throw new Error('denied'); }), COPY_FAILED_MESSAGE);
  assert.equal(await copyText('ABCD2345', () => { throw new TypeError('no clipboard'); }), COPY_FAILED_MESSAGE);
});
