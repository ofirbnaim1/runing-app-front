import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_ROSTER_COLUMNS,
  buildInviteMessage,
  describePaymentDot,
  formatNearestGoal,
  formatWeekKm,
  paymentStatusByAthlete,
  parseRosterColumns,
  pickReasonChip,
  reasonChipText,
  resolveAthletesTab,
  toggleRosterColumn,
  formatNextWorkout,
} from './athletesScreen.ts';

test('the tab comes from ?tab= and falls back to the roster', () => {
  assert.equal(resolveAthletesTab(''), 'roster');
  assert.equal(resolveAthletesTab('?tab=groups'), 'groups');
  assert.equal(resolveAthletesTab('?month=2026-10&tab=payments'), 'payments');
  assert.equal(resolveAthletesTab('?tab=health'), 'health');
  assert.equal(resolveAthletesTab('?tab=other'), 'roster');
});

test('payment dot has a tone per status and none for unknown ones', () => {
  assert.equal(describePaymentDot('paid')?.tone, 'good');
  assert.equal(describePaymentDot('unpaid')?.tone, 'bad');
  assert.equal(describePaymentDot('partial')?.tone, 'partial');
  assert.equal(describePaymentDot('exempt')?.tone, 'neutral');
  assert.equal(describePaymentDot('not_applicable'), null);
  assert.equal(describePaymentDot(undefined), null);
  assert.ok(!/\d/.test(describePaymentDot('paid')?.label ?? ''), 'a dot label never carries an amount');
});

test('payment statuses are keyed by athlete', () => {
  const map = paymentStatusByAthlete([{ athleteId: 'a', status: 'paid' }, { athleteId: 'b', status: 'unpaid' }]);
  assert.equal(map.get('b'), 'unpaid');
  assert.equal(paymentStatusByAthlete(null).size, 0);
});

test('column choice parses safely, keeps canonical order and toggles', () => {
  assert.deepEqual(parseRosterColumns(null), [...DEFAULT_ROSTER_COLUMNS]);
  assert.deepEqual(parseRosterColumns('not json'), [...DEFAULT_ROSTER_COLUMNS]);
  assert.deepEqual(parseRosterColumns('["group","bogus","days","week"]'), ['week', 'group']);
  assert.deepEqual(toggleRosterColumn(['week', 'group'], 'next', true), ['week', 'next', 'group']);
  assert.deepEqual(toggleRosterColumn(['week', 'group'], 'group', false), ['week']);
});

test('the default columns: this week, trend, next, to handle, nearest goal', () => {
  assert.deepEqual([...DEFAULT_ROSTER_COLUMNS], ['week', 'trend', 'next', 'reason', 'goal']);
});

test('the next workout reads its code (else name) and today, tomorrow or DD.MM; nothing planned is null', () => {
  assert.deepEqual(formatNextWorkout({ name: 'Intervals', code: 'INT · 5×1K', date: '2026-11-01' }, '2026-11-01'), { label: 'INT · 5×1K', when: 'Today' });
  assert.deepEqual(formatNextWorkout({ name: 'Long run', code: '', date: '2026-11-02' }, '2026-11-01'), { label: 'Long run', when: 'Tomorrow' });
  assert.deepEqual(formatNextWorkout({ name: 'Easy', date: '2026-11-06' }, '2026-11-01'), { label: 'Easy', when: '06.11' });
  assert.equal(formatNextWorkout({ name: 'Old', date: '2026-10-30' }, '2026-11-01'), null);
  assert.equal(formatNextWorkout(null, '2026-11-01'), null);
});

test('week kilometres show done/target, or only done without a target', () => {
  assert.match(formatWeekKm(32.4, 48), /32\/48/);
  assert.match(formatWeekKm(4.26, null), /4\.3/);
  assert.match(formatWeekKm(null, 0), /^0/);
});

test('the nearest goal needs a name and a date that is not past', () => {
  assert.equal(formatNearestGoal({ name: '10K', date: '2026-12-12' }, '2026-10-18'), '10K · 12.12');
  assert.equal(formatNearestGoal({ name: '10K', date: '2026-10-18' }, '2026-10-18'), '10K · 18.10');
  assert.equal(formatNearestGoal({ name: '10K', date: '2026-10-01' }, '2026-10-18'), '');
  assert.equal(formatNearestGoal({ name: '', date: '2026-12-12' }, '2026-10-18'), '');
  assert.equal(formatNearestGoal({ name: '10K', date: '' }, '2026-10-18'), '');
  assert.equal(formatNearestGoal(null, '2026-10-18'), '');
});

test('one reason chip: the most urgent, the rest counted', () => {
  assert.equal(pickReasonChip([]), null);
  const chip = pickReasonChip(['no_recent_run', 'pain_reported', 'garmin_reconnect']);
  assert.equal(chip?.reason, 'pain_reported');
  assert.equal(chip?.extra, 2);
  assert.match(reasonChipText(chip!), /\+2$/);
  assert.doesNotMatch(reasonChipText(pickReasonChip(['pain_reported'])!), /\+/);
});

test('invite message carries link and email, and the password only when there is one', () => {
  const withPassword = buildInviteMessage({ link: 'https://x.test/login', email: 'a@b.c', temporaryPassword: 'Pw1', name: 'Dana' });
  assert.ok(withPassword.includes('https://x.test/login') && withPassword.includes('a@b.c') && withPassword.includes('Pw1'));
  const without = buildInviteMessage({ link: 'https://x.test/login', email: 'a@b.c', temporaryPassword: '' });
  assert.ok(!without.includes('Pw1'));
  assert.equal(without.split('\n').length, 3);
});
