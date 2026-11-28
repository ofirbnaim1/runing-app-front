import assert from 'node:assert/strict';
import test from 'node:test';
import { setLang } from '../i18n/i18n.ts';
import {
  buildInboxRows,
  compareInboxRows,
  countAthletesWithOpenRows,
  describeHandledToast,
  formatRelativeTime,
  getHandledReasons,
  getNextSessions,
  inboxKey,
  readAttentionEntries,
  splitInbox,
  type InboxAthlete,
} from './coachInbox.ts';

const dana: InboxAthlete = {
  athleteId: 'a-dana',
  displayName: 'Dana',
  reasons: ['missed_workouts', 'pain_reported'],
  handledReasons: ['no_recent_run'],
  missedCount: 2,
  attentionItems: [
    { reason: 'pain_reported', occurredAt: '2026-10-14T06:30:00Z', detail: 'Left knee sore after the tempo', handled: false },
    { reason: 'missed_workouts', occurredAt: '2026-10-13', detail: 'Tempo 6 km', handled: false },
    { reason: 'no_recent_run', occurredAt: null, detail: null, handled: true },
  ],
};

const ben: InboxAthlete = {
  athleteId: 'a-ben',
  displayName: 'Ben',
  reasons: ['pain_reported', 'no_upcoming_plan'],
  attentionItems: [
    { reason: 'pain_reported', occurredAt: '2026-10-15T05:00:00Z', detail: 'Shin pain', handled: false },
    { reason: 'no_upcoming_plan', occurredAt: null, detail: null, handled: false },
  ],
};

test('attention entries come from attentionItems, one per reason, most urgent first', () => {
  const entries = readAttentionEntries({
    reasons: ['low_compliance'],
    attentionItems: [
      { reason: 'no_recent_run', occurredAt: null, detail: null, handled: true },
      { reason: ' Pain_Reported ', occurredAt: ' 2026-10-14 ', detail: '  Calf  ', handled: false },
      { reason: 'pain_reported', occurredAt: '2026-10-01', detail: 'older duplicate', handled: true },
      { reason: '', occurredAt: null, detail: null, handled: false },
    ],
    handledReasons: ['no_recent_run'],
  });
  assert.deepEqual(entries, [
    { reason: 'pain_reported', occurredAt: '2026-10-14', detail: 'Calf', handled: false },
    // Listed only in `reasons` (an item the backend left out): still an open row.
    { reason: 'low_compliance', occurredAt: null, detail: null, handled: false },
    { reason: 'no_recent_run', occurredAt: null, detail: null, handled: true },
  ]);
});

test('an older backend without attentionItems still gives open and handled entries', () => {
  assert.deepEqual(readAttentionEntries({ reasons: ['no_recent_run', 'delivery_failed'], handledReasons: ['missed_workouts'] }), [
    { reason: 'delivery_failed', occurredAt: null, detail: null, handled: false },
    { reason: 'missed_workouts', occurredAt: null, detail: null, handled: true },
    { reason: 'no_recent_run', occurredAt: null, detail: null, handled: false },
  ]);
  assert.deepEqual(readAttentionEntries(null), []);
  assert.deepEqual(readAttentionEntries({ reasons: null, attentionItems: null }), []);
  assert.deepEqual(getHandledReasons(dana), ['no_recent_run']);
});

test('one row per athlete and reason: urgency first, then the newest event, then the name', () => {
  const rows = buildInboxRows([dana, ben]);
  assert.deepEqual(rows.map((row) => `${row.name}:${row.reason}`), [
    'Ben:pain_reported', // pain on Oct 15 is newer than Dana's on Oct 14
    'Dana:pain_reported',
    'Dana:missed_workouts',
    'Ben:no_upcoming_plan',
    'Dana:no_recent_run',
  ]);
  const pain = rows[1];
  assert.equal(pain.key, 'a-dana::pain_reported');
  assert.equal(pain.label, 'Reported pain');
  assert.equal(pain.detail, 'Left knee sore after the tempo');
  assert.equal(pain.info.action, 'Check in about the pain');
  assert.equal(pain.info.tone, 'missed');
  assert.deepEqual(pain.link, { to: '/planning/athlete-view?athleteId=a-dana&focus=pain', label: 'See the pain report' });
  // The number behind the reason when the dashboard has it.
  assert.equal(rows[2].label, '2 missed workouts');
  assert.equal(rows[3].info.action, 'Schedule workouts');
  assert.equal(rows[3].link.label, 'Schedule');
});

test('rows without a time sort after the dated ones of the same reason', () => {
  const rows = buildInboxRows([
    { athleteId: 'a1', displayName: 'Avi', reasons: ['missed_workouts'] },
    { athleteId: 'a2', displayName: 'Zoe', attentionItems: [{ reason: 'missed_workouts', occurredAt: '2026-10-10', detail: null, handled: false }] },
  ]);
  assert.deepEqual(rows.map((row) => row.name), ['Zoe', 'Avi']);
  assert.ok(compareInboxRows(rows[0], rows[1]) < 0);
});

test('handled rows split off, and local overrides hide or reopen a row', () => {
  const { open, handled } = splitInbox(buildInboxRows([dana, ben]));
  assert.equal(open.length, 4);
  assert.deepEqual(handled.map((row) => row.key), ['a-dana::no_recent_run']);
  assert.equal(countAthletesWithOpenRows(open), 2);

  const overridden = splitInbox(buildInboxRows([dana, ben], {
    [inboxKey('a-ben', 'pain_reported')]: true,
    [inboxKey('a-ben', 'no_upcoming_plan')]: true,
    [inboxKey('a-dana', 'no_recent_run')]: false,
  }));
  assert.deepEqual(overridden.open.map((row) => row.key), ['a-dana::pain_reported', 'a-dana::missed_workouts', 'a-dana::no_recent_run']);
  assert.deepEqual(overridden.handled.map((row) => row.key), ['a-ben::pain_reported', 'a-ben::no_upcoming_plan']);
  assert.equal(countAthletesWithOpenRows(overridden.open), 1);
});

test('an athlete with no name and no reasons', () => {
  assert.deepEqual(buildInboxRows([{ athleteId: 'a1', reasons: [] }]), []);
  assert.equal(buildInboxRows([{ athleteId: 'a1', displayName: '  ', reasons: ['load_spike'] }])[0].name, 'Athlete');
  assert.deepEqual(buildInboxRows(null), []);
});

test('the undo toast names the athlete and the reason', () => {
  assert.equal(describeHandledToast({ name: 'Dana', label: 'Reported pain' }), 'Marked handled: Dana · Reported pain');
});

test('relative time: minutes and hours for events, local days for dates', () => {
  const now = new Date(2026, 9, 15, 12, 0, 0); // Oct 15, 12:00 local
  const at = (day: number, hour: number, minute = 0, second = 0) => new Date(2026, 9, day, hour, minute, second).toISOString();
  assert.equal(formatRelativeTime(at(15, 11, 59, 30), now), 'Just now');
  assert.equal(formatRelativeTime(at(15, 11, 48), now), '12 min ago');
  assert.equal(formatRelativeTime(at(15, 9, 0), now), '3 h ago');
  assert.equal(formatRelativeTime(at(14, 13, 0), now), '23 h ago');
  assert.equal(formatRelativeTime(at(14, 8, 0), now), 'Yesterday');
  assert.equal(formatRelativeTime(at(12, 8, 0), now), '3 days ago');
  assert.equal(formatRelativeTime(at(1, 8, 0), now), 'Oct 1');
  // A clock a little ahead still reads "Just now"; a real future time shows its date.
  assert.equal(formatRelativeTime(at(15, 12, 2), now), 'Just now');
  assert.equal(formatRelativeTime(at(18, 8, 0), now), 'Oct 18');

  assert.equal(formatRelativeTime('2026-10-15', now), 'Today');
  assert.equal(formatRelativeTime('2026-10-14', now), 'Yesterday');
  assert.equal(formatRelativeTime('2026-10-10', now), '5 days ago');
  assert.equal(formatRelativeTime('2026-10-01', now), 'Oct 1');
  assert.equal(formatRelativeTime('2026-10-20', now), 'Oct 20');

  assert.equal(formatRelativeTime(null, now), null);
  assert.equal(formatRelativeTime('', now), null);
  assert.equal(formatRelativeTime('not a date', now), null);
});

test('the empty state lists the next sessions still to run', () => {
  const next = getNextSessions([
    {
      date: '2026-10-15',
      items: [
        { assignedWorkoutId: 'w1', athleteId: 'a1', athleteName: 'Dana', name: 'Easy 5 km', scheduledDate: '2026-10-15', executionStatus: 'completed' },
        { assignedWorkoutId: 'w2', athleteId: 'a2', athleteName: 'Ben', name: 'Intervals', scheduledDate: '2026-10-15', executionStatus: 'planned' },
      ],
    },
    {
      date: '2026-10-16',
      items: [
        { assignedWorkoutId: 'w3', athleteId: 'a1', athleteName: 'Dana', name: 'Tempo', scheduledDate: '', executionStatus: null },
        { assignedWorkoutId: 'w4', athleteId: 'a3', athleteName: 'Avi', name: 'Long run', scheduledDate: '2026-10-16' },
      ],
    },
    { date: '2026-10-17', items: [{ assignedWorkoutId: 'w5', athleteId: 'a2', name: 'Recovery', scheduledDate: '2026-10-17' }] },
  ], 3);
  assert.deepEqual(next.map((item) => `${item.assignedWorkoutId}@${item.scheduledDate}`), ['w2@2026-10-15', 'w3@2026-10-16', 'w4@2026-10-16']);
  assert.deepEqual(getNextSessions(null), []);
  assert.deepEqual(getNextSessions([{ date: '2026-10-15', items: [] }]), []);
});

test('the server\'s English inbox detail lines are shown in Hebrew; run names pass through', async () => {
  const { localizeAttentionDetail } = await import('./coachInbox.ts');
  setLang('he');
  assert.equal(localizeAttentionDetail('Last planned Sat 17 Oct'), 'אימון אחרון תוכנן ליום ש׳ 17.10');
  assert.equal(localizeAttentionDetail('Last run Tue 6 Oct'), 'ריצה אחרונה: יום ג׳ 6.10');
  assert.equal(localizeAttentionDetail('No run in 10 days'), 'אין ריצה ב־10 הימים האחרונים');
  assert.equal(localizeAttentionDetail('2/4 done'), '2 מתוך 4 בוצעו');
  assert.equal(localizeAttentionDetail('Sun ריצה קלה'), 'יום א׳ · ריצה קלה');
  assert.equal(localizeAttentionDetail('Sun Easy, Tue Tempo +1 more'), 'יום א׳ · Easy, יום ג׳ · Tempo +1 נוספים');
  assert.equal(localizeAttentionDetail('הרגשתי כאב בברך'), 'הרגשתי כאב בברך');
  assert.equal(localizeAttentionDetail(null), null);
  // race_soon: the race title, then its day and date.
  assert.equal(localizeAttentionDetail('10K Tel Aviv, Sun 18 Oct'), '10K Tel Aviv · יום א׳ 18.10');
  setLang('en');
});

test('a new message row opens the latest unread thread', () => {
  const rows = buildInboxRows([
    { athleteId: 'a-yuval', displayName: 'Yuval', email: 'y@x.com', attentionItems: [{ reason: 'new_comment', occurredAt: '2026-10-24T07:10:00Z', detail: null, handled: false, threadKey: 'a:987', activityId: '987', count: 1 }] },
  ] as never);
  assert.equal(rows[0].link.to, '/planning/athlete-view?athleteId=a-yuval&focus=conversation&thread=a%3A987');
});

test('a workout to review links to the latest pending workout with the athlete email', () => {
  const rows = buildInboxRows([
    { athleteId: 'a-dana', displayName: 'Dana', email: 'dana@x.com', attentionItems: [{ reason: 'workout_to_review', occurredAt: '2026-10-19T07:10:00Z', detail: null, handled: false, workoutId: 'w-42', count: 2 }] },
  ] as never);
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0].link, { to: '/workouts/scheduled/w-42?athleteEmail=dana%40x.com', label: 'Review the workout' });
});

test('a workout to review with its run links to the run page, the athlete email in the route state', () => {
  const rows = buildInboxRows([
    { athleteId: 'a-dana', displayName: 'Dana', email: 'dana@x.com', attentionItems: [{ reason: 'workout_to_review', occurredAt: '2026-10-19T07:10:00Z', detail: null, handled: false, workoutId: 'w-42', activityId: 'g/77', count: 1 }] },
  ] as never);
  assert.deepEqual(rows[0].link, { to: '/workout/g%2F77', label: 'Review the workout', state: { athleteEmail: 'dana@x.com', source: 'coach-inbox' } });
});

test('a workout to review shows the day it was run, not when it was linked', async () => {
  const { formatInboxRowTime } = await import('./coachInbox.ts');
  const now = new Date('2026-11-28T10:00:00Z');
  const rows = buildInboxRows([
    { athleteId: 'a-chen', displayName: 'Chen', attentionItems: [{ reason: 'workout_to_review', occurredAt: '2026-11-28T08:00:00Z', detail: null, handled: false, workoutId: 'w-1', runDate: '2026-11-25' }] },
    { athleteId: 'a-old', displayName: 'Old', attentionItems: [{ reason: 'workout_to_review', occurredAt: '2026-11-28T08:00:00Z', detail: null, handled: false, workoutId: 'w-2', runDate: 'bad' }] },
  ] as never, {}, now);
  setLang('he');
  assert.equal(formatInboxRowTime(rows.find((row) => row.athleteId === 'a-chen')!, now), 'רץ/ה ב־25.11');
  const old = rows.find((row) => row.athleteId === 'a-old')!;
  assert.equal(old.runDate, null);
  assert.equal(formatInboxRowTime(old, now), formatRelativeTime(old.occurredAt, now));
  setLang('en');
});

test('the inbox line is built in Hebrew from the workouts: when + which, never the tag again', async () => {
  const { describeAttentionWorkouts } = await import('./coachInbox.ts');
  const now = new Date(2026, 9, 27, 9, 0); // Tuesday
  setLang('he');
  const line = describeAttentionWorkouts('missed_key_session', { workouts: [{ date: '2026-10-26', name: 'INT·5×(1.5K+90s)@10K·~12.5KM' }] }, now);
  assert.equal(line, 'אתמול · INT·5×(1.5K+90s)@10K');
  assert.equal(describeAttentionWorkouts('pain_reported', { note: 'כואב בברך', workouts: [{ date: '2026-10-26', name: 'EASY·10K' }] }, now), 'כואב בברך');
  assert.match(describeAttentionWorkouts('pain_reported', { workouts: [{ date: '2026-10-26', name: 'EASY·10K' }] }, now) ?? '', /^אחרי הריצה של .* · EASY·10K$/);
  assert.equal(describeAttentionWorkouts('feedback_note', { note: 'היה קשה אבל טוב', workouts: [{ date: '2026-10-26', name: 'EASY·10K' }] }, now), 'אתמול · היה קשה אבל טוב');
  assert.equal(describeAttentionWorkouts('feedback_note', { note: 'היה קשה אבל טוב' }, now), 'היה קשה אבל טוב');
  assert.match(describeAttentionWorkouts('delivery_failed', { workouts: [{ date: '2026-10-30', name: 'TMPO·3×(10m+2m)@T·~11KM' }] }, now) ?? '', /^מתוכנן ל.* · TMPO·3×\(10m\+2m\)@T$/);
  assert.match(describeAttentionWorkouts('delivery_failed', { workouts: [{ date: '2026-10-25', name: 'EASY·8K' }] }, now) ?? '', /^היה מתוכנן ל/);
  const review = describeAttentionWorkouts('workout_to_review', { count: 3, workouts: [{ date: '2026-10-25', name: 'PROG·9KM' }, { date: '2026-10-26', name: 'FRTK·10×(1m/1m)·~9KM' }] }, now) ?? '';
  assert.match(review, /^3 ריצות · האחרונה /);
  assert.ok(review.endsWith('\nFRTK·10×(1m/1m)'));
  const many = describeAttentionWorkouts('away_conflict', { workouts: ['2026-10-28', '2026-10-29', '2026-10-30', '2026-10-31'].map((date) => ({ date, name: 'EASY·8K' })) }, now) ?? '';
  assert.equal(many.split('\n').length, 4);
  assert.match(many, /\+1/);
  assert.equal(describeAttentionWorkouts('missed_workouts', { workouts: [] }, now), null);
  assert.equal(describeAttentionWorkouts('missed_workouts', {}, now), null);
  setLang('en');
});
