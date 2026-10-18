import assert from 'node:assert/strict';
import test from 'node:test';
import { cardStorageKey, readCardOpen, writeCardOpen } from './collapsibleState.ts';

function memoryStorage() {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); } };
}

test('card state defaults, then remembers what the person chose', () => {
  const storage = memoryStorage();
  assert.equal(readCardOpen('profile.goal', false, storage), false);
  assert.equal(readCardOpen('profile.identity', true, storage), true);
  writeCardOpen('profile.goal', true, storage);
  writeCardOpen('profile.identity', false, storage);
  assert.equal(readCardOpen('profile.goal', false, storage), true);
  assert.equal(readCardOpen('profile.identity', true, storage), false);
  assert.equal(cardStorageKey('x'), 'runningapp.card.x');
});

test('card state survives storage that throws or is missing', () => {
  const broken = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } };
  assert.equal(readCardOpen('a', true, broken), true);
  assert.equal(readCardOpen('a', false, null), false);
  assert.doesNotThrow(() => writeCardOpen('a', true, broken));
  assert.doesNotThrow(() => writeCardOpen('a', true, null));
});
