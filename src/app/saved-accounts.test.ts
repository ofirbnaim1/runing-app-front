import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dropSavedToken, findSavedAccount, forgetAccount, listSavedAccounts, rememberAccount, savedAccountRole } from './saved-accounts.ts';

function memoryStore() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
    removeItem: (key: string) => { data.delete(key); },
  };
}

test('remembers both accounts, most recent first, one entry per email', () => {
  const store = memoryStore();
  rememberAccount({ email: 'Runner@Example.com', name: 'Ofir', role: 'athlete', token: 't-athlete' }, 1, store);
  rememberAccount({ email: 'coach@example.com', name: 'Ofir', role: 'coach', token: 't-coach' }, 2, store);
  rememberAccount({ email: 'runner@example.com', name: 'Ofir B', role: 'athlete', token: 't-athlete-2' }, 3, store);

  const accounts = listSavedAccounts(store);
  assert.deepEqual(accounts.map((a) => [a.email, a.token]), [['runner@example.com', 't-athlete-2'], ['coach@example.com', 't-coach']]);
});

test('a rejected token keeps the account listed without a token; sign-out removes it', () => {
  const store = memoryStore();
  rememberAccount({ email: 'a@example.com', role: 'athlete', token: 't-a' }, 1, store);
  rememberAccount({ email: 'c@example.com', role: 'coach', token: 't-c' }, 2, store);

  dropSavedToken('t-a', store);
  assert.equal(findSavedAccount('a@example.com', store)?.token, '');

  forgetAccount('C@example.com', store);
  assert.deepEqual(listSavedAccounts(store).map((a) => a.email), ['a@example.com']);
});

test('ignores broken storage and empty tokens', () => {
  const store = memoryStore();
  store.setItem('runcompare_saved_accounts', '{oops');
  assert.deepEqual(listSavedAccounts(store), []);
  rememberAccount({ email: 'a@example.com', role: 'athlete', token: '  ' }, 1, store);
  assert.deepEqual(listSavedAccounts(store), []);
});

test('maps the session role to the saved role', () => {
  assert.equal(savedAccountRole('Athlete'), 'athlete');
  assert.equal(savedAccountRole('admin'), 'coach');
  assert.equal(savedAccountRole('coach', true), 'owner');
});
