import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ATTENTION_REASON_ORDER,
  compareAttention,
  formatAttentionReason,
  getAttentionLink,
  getAttentionShortAction,
  parseThreadKey,
  getAttentionReasonInfo,
  getMostUrgentReason,
  getReasonUrgency,
  sortByAttention,
  sortReasonsByUrgency,
  summarizeAttention,
} from './needsAttention.ts';
import { setLang } from '../i18n/i18n.ts';

test('every backend reason has a human label and a short action', () => {
  assert.deepEqual([...ATTENTION_REASON_ORDER], [
    'delivery_failed',
    'unsent_workouts',
    'pain_reported',
    'health_review',
    'feedback_note',
    'new_comment',
    'workout_to_review',
    'race_to_approve',
    'goal_removed',
    'intake_submitted',
    'missed_key_session',
    'away_conflict',
    'race_soon',
    'missed_workouts',
    'no_upcoming_plan',
    'load_spike',
    'low_adherence',
    'low_compliance',
    'garmin_reconnect',
    'garmin_move_pending',
    'app_not_moved',
    'app_not_installed',
    'push_off',
    'history_file_pending',
    'history_missing',
    'no_recent_run',
    'garmin_moved',
    'app_moved',
    'app_installed',
    'history_imported',
  ]);
  // Past-runs import: waiting for the file is a to-do, an import the athlete finished is information.
  assert.deepEqual(getAttentionReasonInfo('history_file_pending'), { reason: 'history_file_pending', label: 'Waiting for the past runs file', action: 'Ask them whether the file arrived by email', tone: 'partial' });
  assert.deepEqual(getAttentionReasonInfo('history_imported'), { reason: 'history_imported', label: 'Past runs imported', action: 'The imported runs', tone: 'neutral' });
  // Reported 2026-12-15: "open" landed on the athlete page with no way to tell which runs were added.
  assert.deepEqual(getAttentionLink('history_imported', 'ath 1'), { to: '/planning/athlete-view?athleteId=ath%201&focus=imported', label: 'The imported runs' });
  // 2026-12-17: a new athlete without past runs; the row opens the past-runs window, where the coach sends the request.
  assert.deepEqual(getAttentionReasonInfo('history_missing'), { reason: 'history_missing', label: 'No past runs', action: 'Ask for past runs', tone: 'partial' });
  assert.deepEqual(getAttentionLink('history_missing', 'ath 1'), { to: '/planning/athlete-view?athleteId=ath%201&focus=history', label: 'Ask for past runs' });
  // Reported 2026-12-11: the row is named by what is missing, and a new athlete "installed", never "moved".
  assert.deepEqual(getAttentionReasonInfo('app_not_installed'), { reason: 'app_not_installed', label: 'App not installed', action: 'Ask them to add the app to the home screen', tone: 'partial' });
  assert.deepEqual(getAttentionReasonInfo('push_off'), { reason: 'push_off', label: 'Notifications off', action: 'Ask them to turn on notifications', tone: 'partial' });
  assert.deepEqual(getAttentionReasonInfo('app_installed'), { reason: 'app_installed', label: 'Installed the app', action: 'Nothing to do', tone: 'neutral' });
  // The move to the club's own Garmin app: waiting is a to-do, moved is information.
  // Not on coachofir.com yet: a standing to-do until the installed app reports from there.
  assert.deepEqual(getAttentionReasonInfo('app_not_moved'), { reason: 'app_not_moved', label: 'Not on the new address yet', action: 'Ask them to install the app from coachofir.com', tone: 'partial' });
  assert.deepEqual(getAttentionReasonInfo('garmin_move_pending'), { reason: 'garmin_move_pending', label: 'Not on the new Garmin connection yet', action: 'Ask them to approve the new Garmin connection', tone: 'partial' });
  assert.deepEqual(getAttentionReasonInfo('garmin_moved'), { reason: 'garmin_moved', label: 'Moved to the new Garmin connection', action: 'Nothing to do', tone: 'neutral' });
  assert.deepEqual(getAttentionReasonInfo('delivery_failed'), { reason: 'delivery_failed', label: "Workout didn't reach Garmin", action: 'Resend the workout', tone: 'missed' });
  assert.equal(getAttentionReasonInfo('low_adherence').label, 'Skipping sessions');
  assert.deepEqual(getAttentionReasonInfo('new_comment'), { reason: 'new_comment', label: 'New message from the athlete', action: 'Reply to the athlete', tone: 'planned' });
  assert.equal(getAttentionReasonInfo('low_compliance').label, 'Runs off target');
  assert.equal(getAttentionReasonInfo('missed_workouts').label, 'Missed workouts');
  assert.equal(getAttentionReasonInfo('garmin_reconnect').action, 'Ask them to reconnect Garmin');
  for (const reason of ATTENTION_REASON_ORDER) {
    const info = getAttentionReasonInfo(reason);
    assert.ok(info.label && info.action, reason);
  }
});

test('B5 reasons read as plain words with an action', () => {
  assert.deepEqual(getAttentionReasonInfo('pain_reported'), { reason: 'pain_reported', label: 'Reported pain', action: 'Check in about the pain', tone: 'missed' });
  assert.deepEqual(getAttentionReasonInfo('missed_key_session'), { reason: 'missed_key_session', label: 'Missed a key session', action: 'Check in', tone: 'missed' });
  assert.deepEqual(getAttentionReasonInfo('no_upcoming_plan'), { reason: 'no_upcoming_plan', label: 'Nothing planned next week', action: 'Schedule workouts', tone: 'planned' });
  assert.deepEqual(getAttentionReasonInfo('load_spike'), { reason: 'load_spike', label: 'Big jump in volume', action: 'Review their load', tone: 'partial' });
  // The labels of the older reasons do not change.
  assert.equal(getAttentionReasonInfo('no_recent_run').label, 'No run in 7 days');
  assert.equal(formatAttentionReason('pain_reported', { missedCount: 3 }), 'Reported pain');
});

test('pain and a missed key session outrank missed workouts; nothing planned and a load spike outrank low scores', () => {
  assert.deepEqual(
    sortReasonsByUrgency(['no_recent_run', 'low_adherence', 'load_spike', 'missed_workouts', 'no_upcoming_plan', 'missed_key_session', 'pain_reported', 'delivery_failed']),
    ['delivery_failed', 'pain_reported', 'missed_key_session', 'missed_workouts', 'no_upcoming_plan', 'load_spike', 'low_adherence', 'no_recent_run'],
  );
  assert.ok(compareAttention(['pain_reported'], ['missed_workouts', 'low_adherence', 'low_compliance']) < 0);
  assert.ok(compareAttention(['load_spike'], ['low_adherence']) < 0);
});

test('an unknown reason reads "Needs attention" (never its raw code) and sorts after the known ones', () => {
  assert.equal(getAttentionReasonInfo('something_new').label, 'Needs attention');
  setLang('he');
  try {
    assert.equal(getAttentionReasonInfo('something_new').label, 'דרושה תשומת לב');
    // The intake tag on the coach's Home is Hebrew.
    assert.equal(getAttentionReasonInfo('intake_submitted').label, 'מילא/ה שאלון היכרות');
    assert.equal(getAttentionShortAction('intake_submitted'), 'היכרות');
    for (const reason of ATTENTION_REASON_ORDER) {
      // Brand names stay in English ("Garmin"); nothing else does.
      assert.doesNotMatch(getAttentionReasonInfo(reason).label.replace(/Garmin/g, ''), /[a-z]{3}/, reason);
    }
  } finally {
    setLang('en');
  }
  assert.equal(getAttentionReasonInfo('something_new').tone, 'neutral');
  assert.equal(getReasonUrgency('something_new'), ATTENTION_REASON_ORDER.length);
  assert.equal(getReasonUrgency('delivery_failed'), 0);
});

test('reasons sort by urgency, without duplicates', () => {
  assert.deepEqual(
    sortReasonsByUrgency(['no_recent_run', 'low_compliance', 'mystery', 'delivery_failed', 'low_compliance', 'low_adherence']),
    ['delivery_failed', 'low_adherence', 'low_compliance', 'no_recent_run', 'mystery'],
  );
  assert.equal(getMostUrgentReason(['garmin_reconnect', 'missed_workouts']), 'missed_workouts');
  assert.equal(getMostUrgentReason([]), null);
  assert.equal(getMostUrgentReason(null), null);
});

test('athletes sort by their most urgent reason, then by number of reasons, then by name', () => {
  const athletes = [
    { name: 'Zoe', reasons: ['no_recent_run'] },
    { name: 'Avi', reasons: [] },
    { name: 'Yoni', reasons: ['missed_workouts', 'low_adherence', 'low_compliance'] },
    { name: 'Dana', reasons: ['delivery_failed'] },
    { name: 'Ben', reasons: ['missed_workouts'] },
    { name: 'Carl', reasons: ['missed_workouts', 'garmin_reconnect'] },
  ];
  const sorted = sortByAttention(athletes, (athlete) => athlete.reasons, (athlete) => athlete.name).map((athlete) => athlete.name);
  // A failed delivery beats several lesser reasons; nobody without a reason comes before someone with one.
  assert.deepEqual(sorted, ['Dana', 'Yoni', 'Carl', 'Ben', 'Zoe', 'Avi']);
  assert.ok(compareAttention(['delivery_failed'], ['missed_workouts', 'low_adherence', 'low_compliance']) < 0);
  assert.equal(compareAttention([], []), 0);
});

test('reason lines carry the number behind them when known', () => {
  assert.equal(formatAttentionReason('missed_workouts', { missedCount: 2 }), '2 missed workouts');
  assert.equal(formatAttentionReason('missed_workouts', { missedCount: 1 }), '1 missed workout');
  assert.equal(formatAttentionReason('missed_workouts'), 'Missed workouts');
  assert.equal(formatAttentionReason('low_adherence', { adherenceRate: 0.5 }), 'Skipping sessions (50% done)');
  assert.equal(formatAttentionReason('low_compliance', { complianceScore: 0.52 }), 'Runs off target (average score 52%)');
  assert.equal(formatAttentionReason('low_compliance', { complianceScore: null }), 'Runs off target');
  assert.equal(
    summarizeAttention(['low_compliance', 'delivery_failed', 'missed_workouts'], { missedCount: 2, complianceScore: 0.5 }),
    "Workout didn't reach Garmin · 2 missed workouts · Runs off target (average score 50%)",
  );
});

// 2026-12-25: Aviv's "runs off target (58%)" opened her workouts and the coach could not tell which run to look at.
test('runs off target opens the lowest-scored run of the week', () => {
  assert.deepEqual(getAttentionLink('low_compliance', 'a1', { workoutId: 'w1', activityId: '25459541760', athleteEmail: 'aviv@x.com' }), {
    to: '/workout/25459541760',
    label: 'Session details',
    state: { athleteEmail: 'aviv@x.com', source: 'coach-inbox' },
  });
  assert.deepEqual(getAttentionLink('low_compliance', 'a1'), { to: '/planning/athlete-view?athleteId=a1', label: 'Open' });
});

test('a failed delivery links to the athlete scheduled workouts so the coach can resend', () => {
  assert.deepEqual(getAttentionLink('delivery_failed', 'a 1'), { to: '/planning/assignments?athleteId=a%201&view=list', label: 'Resend' });
  assert.deepEqual(getAttentionLink('missed_workouts', 'a1'), { to: '/planning/athlete-view?athleteId=a1&focus=conversation', label: 'Open the conversation' });
  assert.deepEqual(getAttentionLink(null, 'a1'), { to: '/planning/athlete-view?athleteId=a1', label: 'Open' });
  // race_soon opens the board on the race's day with its race-day plan open; an older backend (no date) on the athlete.
  assert.deepEqual(getAttentionLink('race_soon', 'a1', { raceDate: '2026-10-30' }), { to: '/planning/assignments?athleteId=a1&date=2026-10-30&focus=race', label: 'Open the race plan' });
  assert.deepEqual(getAttentionLink('race_soon', 'a1'), { to: '/planning/assignments?athleteId=a1', label: 'Open the race plan' });
  // Nothing planned: the athlete page, where "Assign workout" schedules for them.
  assert.deepEqual(getAttentionLink('no_upcoming_plan', 'a1'), { to: '/planning/assignments?athleteId=a1', label: 'Schedule' });
  assert.deepEqual(getAttentionLink('pain_reported', 'a1'), { to: '/planning/athlete-view?athleteId=a1&focus=pain', label: 'See the pain report' });
  assert.deepEqual(getAttentionLink('new_comment', 'a1'), { to: '/planning/athlete-view?athleteId=a1&focus=conversation', label: 'Open the conversation' });
  assert.deepEqual(getAttentionLink('feedback_note', 'a 1', { activityId: 'act 1', athleteEmail: 'x@y.com' }), { to: '/workout/act%201', label: 'Session details', state: { athleteEmail: 'x@y.com', source: 'coach-inbox' } });
  assert.equal(getAttentionLink('feedback_note', 'a1').to.startsWith('/planning/athlete-view?athleteId=a1'), true);
  assert.equal(getAttentionShortAction('feedback_note'), 'Session details');
  assert.equal(getAttentionReasonInfo('feedback_note').label, 'Workout feedback from the athlete');
  assert.deepEqual(getAttentionLink('load_spike', 'a1'), { to: '/planning/athlete-view?athleteId=a1', label: 'Open' });
});

test('a new message opens its own thread; the short actions never borrow the payments "Check"', () => {
  assert.deepEqual(getAttentionLink('new_comment', 'a1', { threadKey: 'w:aw 1' }), {
    to: '/planning/athlete-view?athleteId=a1&focus=conversation&thread=w%3Aaw%201',
    label: 'Open the conversation',
  });
  assert.deepEqual(getAttentionLink('new_comment', 'a1', { threadKey: 'bogus' }).to, '/planning/athlete-view?athleteId=a1&focus=conversation');
  assert.deepEqual(parseThreadKey('a:123'), { kind: 'activity', id: '123' });
  assert.deepEqual(parseThreadKey('w:aw-1'), { kind: 'assignment', id: 'aw-1' });
  assert.equal(parseThreadKey(''), null);
  for (const reason of ['load_spike', 'low_adherence', 'low_compliance']) assert.equal(getAttentionShortAction(reason), 'Look into');
  assert.equal(getAttentionShortAction('no_recent_run'), 'Message');
  assert.equal(getAttentionLink('no_recent_run', 'a1').to, '/planning/athlete-view?athleteId=a1&focus=conversation');
});

test('away days with workouts and a race within 7 days have their own words and open the board', () => {
  assert.equal(getAttentionReasonInfo('away_conflict').label, 'Away on scheduled days');
  assert.equal(getAttentionReasonInfo('race_soon').label, 'Race soon');
  assert.equal(getAttentionShortAction('away_conflict'), 'Move');
  assert.equal(getAttentionShortAction('race_soon'), 'Race-day plan');
  assert.deepEqual(getAttentionLink('away_conflict', 'a1'), { to: '/planning/assignments?athleteId=a1', label: 'Move the workouts' });
  assert.ok(getReasonUrgency('missed_key_session') < getReasonUrgency('away_conflict'));
  assert.ok(getReasonUrgency('race_soon') < getReasonUrgency('missed_workouts'));
});

test('a workout to review opens its review page, with the athlete email the page needs', () => {
  assert.equal(getAttentionShortAction('workout_to_review'), 'Session details');
  assert.deepEqual(getAttentionLink('workout_to_review', 'a1', { workoutId: 'w 9', athleteEmail: 'dana@x.com' }), {
    to: '/workouts/scheduled/w%209?athleteEmail=dana%40x.com',
    label: 'Review the workout',
  });
  // Without a workout id (an older server) it falls back to the athlete page.
  assert.deepEqual(getAttentionLink('workout_to_review', 'a1'), { to: '/planning/athlete-view?athleteId=a1', label: 'Review the workout' });
});

test('race to approve opens the suggested race on the athlete page', () => {
  assert.deepEqual(getAttentionLink('race_to_approve', 'a1'), { to: '/planning/athlete-view?athleteId=a1&focus=race', label: 'Approve the race' });
  assert.equal(getAttentionShortAction('race_to_approve'), 'To approve');
  assert.deepEqual(getAttentionLink('intake_submitted', 'a1'), { to: '/planning/athlete-view?athleteId=a1&tab=intake', label: 'Intake' });
});

test('unsent_workouts: Garmin drafts the athlete cannot see, right after a failed delivery, opening the board', () => {
  assert.deepEqual(getAttentionReasonInfo('unsent_workouts'), { reason: 'unsent_workouts', label: 'Workouts not sent to the watch', action: 'Send to the watch', tone: 'partial' });
  assert.equal(getReasonUrgency('unsent_workouts'), 1);
  assert.deepEqual(getAttentionLink('unsent_workouts', 'a 1'), { to: '/planning/assignments?athleteId=a%201', label: 'Send to the watch' });
});
