import assert from 'node:assert/strict';
import { test } from 'node:test';
import { emailHash, isTipsAudience } from './tipsAccess.ts';

test('the tips corner is open to the owner athlete account only, until he opens it', () => {
  assert.equal(isTipsAudience('athlete-1@example.com', false), false);
  assert.equal(isTipsAudience('', false), false);
  assert.equal(isTipsAudience(null, true), false);
  assert.equal(isTipsAudience('athlete-1@example.com', true), true);
});

test('the email hash ignores case and spaces, and matches the backend hash', () => {
  assert.equal(emailHash(' Athlete-1@Example.com '), emailHash('athlete-1@example.com'));
  // FNV-1a 32 bit of "a" is e40c292c: the same function as TipsAudience in the backend.
  assert.equal(emailHash('a'), 'e40c292c');
});
