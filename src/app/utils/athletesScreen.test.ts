import assert from 'node:assert/strict';
import test from 'node:test';
import { getLang, setLang, tFor } from '../i18n/i18n.ts';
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
  splitInviteBold,
  resolveAthletesTab,
  toggleRosterColumn,
  formatNextWorkout,
  describeNextWorkout,
  describeNearestGoal,
  rosterReasonFlags,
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

test('the default columns: this week, next, to handle, nearest goal (no trend since 2026-11-08)', () => {
  assert.deepEqual([...DEFAULT_ROSTER_COLUMNS], ['week', 'next', 'reason', 'goal']);
  assert.deepEqual(parseRosterColumns('["week","trend","next"]'), ['week', 'next']);
});

test('the computer\'s next workout: day tag, Library type with km, the code under it', () => {
  assert.deepEqual(
    describeNextWorkout({ name: 'FRTK', code: 'FRTK·(8-14-18m@T+90sW)~11.2KM', date: '2026-11-10' }, '2026-11-08'),
    { when: '10.11', isToday: false, title: 'Fartlek · 11.2 km', code: 'FRTK·(8-14-18m@T+90sW)~11.2KM' },
  );
  assert.deepEqual(
    describeNextWorkout({ name: 'PROG', code: 'PROG·5K@M›3K@T', date: '2026-11-08', plannedDistanceKm: 16.6 }, '2026-11-08'),
    { when: 'Today', isToday: true, title: 'Progression · 16.6 km', code: 'PROG·5K@M›3K@T' },
  );
  assert.deepEqual(
    describeNextWorkout({ name: 'Club meet', date: '2026-11-09' }, '2026-11-08'),
    { when: 'Tomorrow', isToday: false, title: 'Club meet', code: null },
  );
  assert.equal(describeNextWorkout(null, '2026-11-08'), null);
});

test('the computer\'s nearest goal: name over date and countdown; a week or less is soon', () => {
  assert.deepEqual(describeNearestGoal({ name: 'Eilat race', date: '2026-11-14' }, '2026-11-08'), { name: 'Eilat race', date: '14.11', countdown: 'in 6 days', soon: true });
  assert.equal(describeNearestGoal({ name: 'Tiberias', date: '2027-01-08' }, '2026-11-08')?.soon, false);
  assert.equal(describeNearestGoal({ name: 'Today race', date: '2026-11-08' }, '2026-11-08')?.countdown, 'Today');
  assert.equal(describeNearestGoal({ name: 'Old', date: '2026-11-01' }, '2026-11-08'), null);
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
});

test('invite message explains install on iPhone (Safari or Chrome) and Android, and numbers the steps by the password', () => {
  const withPassword = buildInviteMessage({ link: 'https://x.test/login', email: 'a@b.c', temporaryPassword: 'Pw1', name: 'Dana' });
  for (const key of ['iPhone, in Safari or Chrome:', 'Android, in Chrome:', '2. First sign-in', '3. First steps', '4. What next']) {
    assert.ok(withPassword.includes(key), key);
  }
  const without = buildInviteMessage({ link: 'https://x.test/login', email: 'a@b.c', temporaryPassword: '' });
  assert.ok(!without.includes('First sign-in') && without.includes('2. First steps') && without.includes('3. What next'));
});

test('the invite is worded for the gender the coach chose: שלח / שלחי, neutral without one (2026-12-11)', () => {
  const before = getLang();
  setLang('he');
  try {
    const base = { link: 'https://x.test/login', email: 'a@b.c', temporaryPassword: 'Pw1', name: 'Dana' };
    const male = buildInviteMessage({ ...base, gender: 'male' });
    const female = buildInviteMessage({ ...base, gender: 'female' });
    const neutral = buildInviteMessage(base);
    assert.ok(male.includes('שלח לי צילום מסך') && male.includes('עליך,'), male);
    assert.ok(female.includes('שלחי לי צילום מסך') && female.includes('עלייך'), female);
    assert.ok(neutral.includes('אפשר לשלוח לי צילום מסך'), neutral);
    // Neutral never falls back to a male-only command.
    assert.ok(!/שלח לי|עליך/.test(neutral), neutral);
    assert.equal(tFor('female', 'Athlete added'), 'הספורטאית נוספה');
    assert.equal(tFor('male', 'Athlete added'), 'הספורטאי נוסף');
    assert.equal(tFor('', 'Athlete added'), 'הספורטאי/ת נוסף/ה');
  } finally {
    setLang(before);
  }
});

test('invite preview turns WhatsApp *bold* marks into bold parts', () => {
  assert.deepEqual(splitInviteBold('*Your details*'), [{ text: 'Your details', bold: true }]);
  assert.deepEqual(splitInviteBold('approve *all* now'), [{ text: 'approve ', bold: false }, { text: 'all', bold: true }, { text: ' now', bold: false }]);
  assert.deepEqual(splitInviteBold('• no marks'), [{ text: '• no marks', bold: false }]);
});

test('the computer\'s "to handle" never shows a race: it lives under the nearest goal', () => {
  assert.deepEqual(rosterReasonFlags(['race_soon', 'pain_reported']), ['pain_reported']);
  assert.deepEqual(rosterReasonFlags(['race_soon']), []);
  assert.deepEqual(rosterReasonFlags(null), []);
});
