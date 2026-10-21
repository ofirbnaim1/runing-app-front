import assert from 'node:assert/strict';
import test from 'node:test';
import {
  GARMIN_HISTORY_SNOOZE_KEY,
  garminReconnectLink,
  isReminderSentToday,
  readHistorySnoozeUntil,
  resolveHistoryNotice,
  snoozeHistoryNotice,
} from './garminHistoryNotice.ts';

const NOW = Date.UTC(2026, 9, 21, 9, 0, 0);
const idle = { snoozedUntil: 0, dismissed: [] as const, now: NOW };

test('shows the notice the server asks for', () => {
  assert.equal(resolveHistoryNotice({ historyNotice: 'missing' }, idle), 'missing');
  assert.equal(resolveHistoryNotice({ historyNotice: 'syncing' }, idle), 'syncing');
});

test('shows nothing without a notice or a status', () => {
  assert.equal(resolveHistoryNotice({ historyNotice: null }, idle), null);
  assert.equal(resolveHistoryNotice({}, idle), null);
  assert.equal(resolveHistoryNotice(null, idle), null);
});

test('"Not now" hides only the missing card, and only until the snooze ends', () => {
  const snoozed = { ...idle, snoozedUntil: NOW + 1000 };
  assert.equal(resolveHistoryNotice({ historyNotice: 'missing' }, snoozed), null);
  assert.equal(resolveHistoryNotice({ historyNotice: 'syncing' }, snoozed), 'syncing');
  assert.equal(resolveHistoryNotice({ historyNotice: 'missing' }, { ...idle, snoozedUntil: NOW - 1 }), 'missing');
});

test('a dismissed notice stays hidden even if the status still carries it', () => {
  assert.equal(resolveHistoryNotice({ historyNotice: 'missing' }, { ...idle, dismissed: ['missing'] }), null);
  assert.equal(resolveHistoryNotice({ historyNotice: 'syncing' }, { ...idle, dismissed: ['missing'] }), 'syncing');
  assert.equal(resolveHistoryNotice({ historyNotice: 'syncing' }, { ...idle, dismissed: ['syncing'] }), null);
});

test('the snooze lasts 7 days and survives broken storage', () => {
  const store = new Map<string, string>();
  const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
  const until = snoozeHistoryNotice(NOW, storage);
  assert.equal(until, NOW + 7 * 24 * 60 * 60 * 1000);
  assert.equal(store.get(GARMIN_HISTORY_SNOOZE_KEY), String(until));
  assert.equal(readHistorySnoozeUntil(storage), until);

  const broken = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } };
  assert.equal(readHistorySnoozeUntil(broken), 0);
  assert.doesNotThrow(() => snoozeHistoryNotice(NOW, broken));
  assert.equal(readHistorySnoozeUntil(null), 0);
});

test('reminder link and same-day check', () => {
  assert.equal(garminReconnectLink('https://app.example'), 'https://app.example/connect-garmin?reconnect=1');
  const now = new Date(2026, 9, 21, 15, 0, 0);
  assert.equal(isReminderSentToday(new Date(2026, 9, 21, 8, 0, 0).toISOString(), now), true);
  assert.equal(isReminderSentToday(new Date(2026, 9, 20, 23, 0, 0).toISOString(), now), false);
  assert.equal(isReminderSentToday(null, now), false);
  assert.equal(isReminderSentToday('nope', now), false);
});
