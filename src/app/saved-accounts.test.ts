import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deviceAllowsSwitching, dropSavedToken, findSavedAccount, forgetAccount, listSavedAccounts, rememberAccount, savedAccountRole } from './saved-accounts.ts';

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
  rememberAccount({ email: 'a@example.com', role: 'athlete', token: 't-a', canSwitch: true }, 1, store);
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

test('the switcher is off unless the server turns it on for this user', async () => {
  const { readFileSync } = await import('node:fs');
  const session = readFileSync(new URL('./session-provider.tsx', import.meta.url), 'utf8');
  assert.match(session, /if \(!auth\.canSwitchAccounts && !deviceAllowsSwitching\(\)\) \{\s*forgetAccount\(/);
  const me = readFileSync(new URL('./screens/Me.tsx', import.meta.url), 'utf8');
  assert.match(me, /const showAccounts = Boolean\(authContext\?\.canSwitchAccounts \|\| deviceAllowsSwitching\(\)\);/);
  assert.match(me, /\{showAccounts \? <MeAccountsCard/);
  // Coach too: the always-open accounts card shows only when switching is on.
  assert.match(me, /\{showAccounts \? <MeAccountsCard pinned/);
  const card = readFileSync(new URL('./components/coach/athlete-view/AccountSwitchCard.tsx', import.meta.url), 'utf8');
  assert.match(card, /if \(!state\?\.canManage\) return null;/);
});

test('an account the owner adds on its device switches back and forth; it leaves with the owner', () => {
  const store = memoryStore();
  assert.equal(deviceAllowsSwitching(store), false);
  rememberAccount({ email: 'coach@example.com', role: 'owner', token: 't-coach', canSwitch: true }, 1, store);
  rememberAccount({ email: 'runner@example.com', role: 'athlete', token: 't-runner' }, 2, store);
  assert.equal(deviceAllowsSwitching(store), true);
  assert.deepEqual(listSavedAccounts(store).map((a) => [a.email, a.canSwitch]), [['runner@example.com', false], ['coach@example.com', true]]);

  forgetAccount('runner@example.com', store);
  assert.deepEqual(listSavedAccounts(store).map((a) => a.email), ['coach@example.com']);

  rememberAccount({ email: 'runner@example.com', role: 'athlete', token: 't-runner' }, 3, store);
  forgetAccount('coach@example.com', store);
  assert.deepEqual(listSavedAccounts(store), []);
  assert.equal(deviceAllowsSwitching(store), false);
});
