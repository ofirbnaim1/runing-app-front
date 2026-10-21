import assert from 'node:assert/strict';
import test from 'node:test';
import { canResetMemberPassword } from './memberPasswordReset.ts';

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
