import assert from 'node:assert/strict';
import test from 'node:test';
import type { MetricProposalDto } from '../api/athlete-metrics.ts';
import type { InboxRow } from './coachInbox.ts';
import { countTodayAthletes, getProposalKind, mergeTodayEntries } from './todayList.ts';

const row = (athleteId: string, reason: string): InboxRow => ({
  key: `${athleteId}::${reason}`, athleteId, name: athleteId, reason, label: reason,
  info: { reason, label: reason, action: reason, tone: 'neutral' }, detail: null, occurredAt: null, handled: false,
  link: { to: '/x', label: 'Open' },
});
const proposal = (id: string, reason: MetricProposalDto['reason'], status: MetricProposalDto['status'] = 'pending'): MetricProposalDto => ({
  proposalId: id, athleteId: `a-${id}`, metric: 'maxHr', unit: 'bpm', proposedValue: 190, currentValue: 188,
  source: 'garmin', reason, status, createdAt: '2026-10-18T08:00:00Z', decidedAt: null, appliedValue: null, rejectReason: null,
});

test('a race result is a race proposal, anything else a metric proposal', () => {
  assert.equal(getProposalKind({ reason: 'race_result' }), 'race');
  assert.equal(getProposalKind({ reason: 'garmin_vo2max' }), 'metric');
});

test('proposals slot in after the Garmin reminder, metric before race, standing reasons last', () => {
  const entries = mergeTodayEntries(
    [row('a', 'missed_workouts'), row('b', 'new_comment'), row('c', 'garmin_reconnect'), row('d', 'no_recent_run')],
    [proposal('r', 'race_result'), proposal('m', 'garmin_vo2max'), proposal('x', 'garmin_vo2max', 'approved')],
  );
  assert.deepEqual(entries.map((entry) => entry.key), ['a::missed_workouts', 'b::new_comment', 'c::garmin_reconnect', 'proposal::m', 'proposal::r', 'd::no_recent_run']);
});

test('the athlete count is distinct across rows and proposals', () => {
  const entries = mergeTodayEntries([row('a-m', 'missed_workouts'), row('z', 'new_comment')], [proposal('m', 'garmin_vo2max')]);
  assert.equal(countTodayAthletes(entries), 2);
});
