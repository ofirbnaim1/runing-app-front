import assert from 'node:assert/strict';
import test from 'node:test';
import { createClientId } from './clientId.ts';

test('uses crypto.randomUUID when available', () => {
  const id = createClientId({
    randomUUID: () => 'native-random-uuid',
  });

  assert.equal(id, 'native-random-uuid');
});

test('uses crypto.getRandomValues when randomUUID is unavailable', () => {
  const id = createClientId({
    getRandomValues: (values) => {
      values.set(Array.from({ length: 16 }, (_, index) => index));
      return values;
    },
  });

  assert.equal(id, '00010203-0405-4607-8809-0a0b0c0d0e0f');
});

test('does not throw when browser crypto is unavailable', () => {
  const first = createClientId(null);
  const second = createClientId(null);

  assert.match(first, /^[a-z0-9]+-[a-z0-9]+-[a-z0-9]+$/);
  assert.notEqual(first, second);
});
