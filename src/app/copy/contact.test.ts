import assert from 'node:assert/strict';
import test from 'node:test';
import { buildCoachJoinMailto, CONTACT_EMAIL } from './contact.ts';

test('the coach join mailto carries a subject', () => {
  assert.equal(buildCoachJoinMailto(' club@example.com '), 'mailto:club@example.com?subject=Coach%20account%20for%20my%20club');
});

test('no address means no mailto', () => {
  assert.equal(buildCoachJoinMailto(''), '');
  assert.equal(buildCoachJoinMailto('   '), '');
  // Outside Vite there is no env, so nothing is configured.
  assert.equal(CONTACT_EMAIL, '');
});
