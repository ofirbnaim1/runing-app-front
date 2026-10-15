import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ATTENTION_REASON_ORDER,
  compareAttention,
  formatAttentionReason,
  getAttentionLink,
  getAttentionReasonInfo,
  getMostUrgentReason,
  getReasonUrgency,
  sortByAttention,
  sortReasonsByUrgency,
  summarizeAttention,
} from './needsAttention.ts';

test('every backend reason has a human label and a short action', () => {
  assert.deepEqual([...ATTENTION_REASON_ORDER], ['delivery_failed', 'missed_workouts', 'low_adherence', 'low_compliance', 'garmin_reconnect', 'no_recent_run']);
  assert.deepEqual(getAttentionReasonInfo('delivery_failed'), { reason: 'delivery_failed', label: "Workout didn't reach Garmin", action: 'Resend the workout', tone: 'missed' });
  assert.equal(getAttentionReasonInfo('low_adherence').label, 'Skipping sessions');
  assert.equal(getAttentionReasonInfo('low_compliance').label, 'Runs off target');
  assert.equal(getAttentionReasonInfo('missed_workouts').label, 'Missed workouts');
  assert.equal(getAttentionReasonInfo('garmin_reconnect').action, 'Ask them to reconnect Garmin');
  for (const reason of ATTENTION_REASON_ORDER) {
    const info = getAttentionReasonInfo(reason);
    assert.ok(info.label && info.action, reason);
  }
});

test('an unknown reason keeps its words and sorts after the known ones', () => {
  assert.equal(getAttentionReasonInfo('something_new').label, 'something new');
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
  assert.equal(formatAttentionReason('low_compliance', { complianceScore: 0.52 }), 'Runs off target (52% on target)');
  assert.equal(formatAttentionReason('low_compliance', { complianceScore: null }), 'Runs off target');
  assert.equal(
    summarizeAttention(['low_compliance', 'delivery_failed', 'missed_workouts'], { missedCount: 2, complianceScore: 0.5 }),
    "Workout didn't reach Garmin · 2 missed workouts · Runs off target (50% on target)",
  );
});

test('a failed delivery links to the athlete scheduled workouts so the coach can resend', () => {
  assert.deepEqual(getAttentionLink('delivery_failed', 'a 1'), { to: '/planning/assignments?athleteId=a%201&view=list', label: 'Resend' });
  assert.deepEqual(getAttentionLink('missed_workouts', 'a1'), { to: '/planning/athlete-view?athleteId=a1', label: 'Open' });
  assert.deepEqual(getAttentionLink(null, 'a1'), { to: '/planning/athlete-view?athleteId=a1', label: 'Open' });
});
