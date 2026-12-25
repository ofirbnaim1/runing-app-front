import assert from 'node:assert/strict';
import test from 'node:test';
import type { MetricProposalDto } from '../api/athlete-metrics';
import {
  buildMetricHistoryLines,
  describeDecision,
  describeMetricChange,
  describeProposalReason,
  newRecordTag,
  recordDistanceLabel,
  personalRecordApprovalLabel,
  personalRecordStatuses,
  formatMetricValue,
  formatPaceSeconds,
  metricInputValue,
  metricRangeError,
  parseMetricInput,
  pendingByMetric,
  sortPendingProposals,
  splitCoreMetricChanges,
} from './athleteMetrics.ts';
import { isGarminHealthExportBlocked } from './garminConnectionUi.ts';

function proposal(overrides: Partial<MetricProposalDto> = {}): MetricProposalDto {
  return {
    proposalId: 'p1',
    athleteId: 'a1',
    athleteName: 'Dana Levi',
    metric: 'restingHr',
    unit: 'bpm',
    proposedValue: 52,
    currentValue: 55,
    source: 'garmin',
    reason: 'garmin_resting_hr',
    evidence: { date: '2026-10-15', restingHr7d: 52, days: 7 },
    status: 'pending',
    createdAt: '2026-10-15T06:00:00Z',
    decidedAt: null,
    appliedValue: null,
    rejectReason: null,
    ...overrides,
  };
}

test('values read as bpm or as a pace without a leading zero', () => {
  assert.equal(formatMetricValue('maxHr', 187), '187 bpm');
  assert.equal(formatMetricValue('thresholdPaceSeconds', 275), '4:35 /km');
  assert.equal(formatMetricValue('lthr', null), '—');
  assert.equal(formatPaceSeconds(600), '10:00');
  assert.equal(metricInputValue('thresholdPaceSeconds', 275), '4:35');
  assert.equal(metricInputValue('restingHr', 52), '52');
  assert.equal(metricInputValue('restingHr', null), '');
});

test('a change is signed the way a runner reads it', () => {
  assert.deepEqual(describeMetricChange('thresholdPaceSeconds', 280, 275), { text: '0:05 faster per km', tone: 'good' });
  assert.deepEqual(describeMetricChange('thresholdPaceSeconds', 275, 290), { text: '0:15 slower per km', tone: 'partial' });
  assert.deepEqual(describeMetricChange('restingHr', 55, 52), { text: '−3', tone: 'neutral' });
  assert.deepEqual(describeMetricChange('maxHr', 185, 190), { text: '+5', tone: 'neutral' });
  assert.deepEqual(describeMetricChange('maxHr', 185, 185), { text: 'No change', tone: 'neutral' });
  assert.equal(describeMetricChange('maxHr', null, 185), null);
});

test('the reason line comes from the evidence', () => {
  assert.equal(describeProposalReason(proposal()), 'Garmin 7-day resting HR average');
  assert.equal(
    describeProposalReason(proposal({ metric: 'thresholdPaceSeconds', reason: 'garmin_vo2max', evidence: { vo2Max: 54, previousVo2Max: 52, vdot: 51.26 } })),
    'Garmin VO2max 52 → 54, about VDOT 51.3',
  );
  assert.equal(describeProposalReason(proposal({ reason: 'garmin_vo2max', evidence: {} })), 'Garmin VO2max changed');
  // DynamoDB doubles and stray strings still read cleanly.
  assert.equal(
    describeProposalReason(proposal({ reason: 'garmin_vo2max', evidence: { vo2Max: 54.000001, vdot: '50.96' as never } })),
    'Garmin VO2max 54, about VDOT 51',
  );
  assert.equal(describeProposalReason(proposal({ evidence: { days: 'x' as never } })), 'Garmin resting HR average');
  assert.equal(describeProposalReason(proposal({ metric: 'maxHr', reason: 'activity_max_hr', evidence: { date: '2026-10-12', maxHr: 191 } })), 'Measured in a run on 12/10/2026');
  // A max HR that waits for the coach (a jump of more than 5 bpm, or an imported past run) says where it was measured.
  assert.equal(describeProposalReason(proposal({ metric: 'maxHr', reason: 'activity_max_hr_review', evidence: { date: '2026-10-23', maxHr: 204 } })), 'Measured in a run on 23/10/2026');
  assert.equal(describeProposalReason(proposal({ metric: 'maxHr', reason: 'activity_max_hr_review', evidence: { date: '2026-10-23', maxHr: 204, imported: true } })), 'Measured in an imported run on 23/10/2026');
  // 2026-12-25 owner: the line says the athlete typed the value, not just "updated the profile".
  assert.equal(describeProposalReason(proposal({ metric: 'thresholdPaceSeconds', source: 'athlete', reason: 'athlete_edit', evidence: null })), 'Dana Levi entered the pace in the profile themselves ·\u00A015/10/2026');
  assert.equal(describeProposalReason(proposal({ metric: 'maxHr', source: 'athlete', reason: 'athlete_edit', evidence: null })), 'Dana Levi entered the heart rate in the profile themselves ·\u00A015/10/2026');
  assert.equal(describeProposalReason(proposal({ metric: 'thresholdPaceSeconds', athleteName: null, createdAt: '', source: 'athlete', reason: 'athlete_edit', evidence: null })), 'The athlete entered the pace in the profile themselves');
});

test('a sign-up result says who entered it, when, the result itself and why the pace is provisional', () => {
  const signUp = proposal({
    metric: 'thresholdPaceSeconds',
    source: 'athlete',
    reason: 'onboarding_result',
    createdAt: '2026-11-21T09:00:00Z',
    evidence: { origin: 'onboarding', date: '2026-02-27', distanceKm: 42.195, timeSeconds: 12070, vdot: 46, testRunRequested: true },
  });
  assert.equal(
    describeProposalReason(signUp),
    'Dana Levi entered a result when signing up to the app on 21/11/2026: Marathon in 3:21:10, run on 27/02/2026. The pace is worked out from this result (VDOT 46). The result is more than six months old, so the pace is provisional.',
  );
  const easy = proposal({ source: 'athlete', reason: 'athlete_edit', createdAt: '2026-11-21T09:00:00Z', evidence: { origin: 'onboarding', easyPaceSeconds: 360, vdot: 38 } });
  assert.equal(describeProposalReason(easy), 'Dana Levi entered this when signing up to the app on 21/11/2026: easy pace 6:00 (VDOT 38).');
});

test('entries are parsed within the server ranges', () => {
  assert.deepEqual(parseMetricInput('restingHr', ' 48 '), { value: 48 });
  assert.equal(parseMetricInput('restingHr', '24').error, 'Resting HR must be between 25 and 120 bpm.');
  assert.equal(parseMetricInput('maxHr', '18.5').error, 'Enter a whole number.');
  assert.deepEqual(parseMetricInput('thresholdPaceSeconds', '4:35'), { value: 275 });
  assert.equal(parseMetricInput('thresholdPaceSeconds', 'fast').error, 'Use mm:ss per km, for example 05:30.');
  assert.equal(parseMetricInput('thresholdPaceSeconds', '2:00').error, 'Pace must be between 2:30 and 10:00 per km.');
  assert.equal(metricRangeError('lthr', 170), null);
  assert.equal(metricRangeError('lthr', 240), 'LTHR must be between 80 and 230 bpm.');
});

test('pending proposals sort oldest first and the newest wins per metric', () => {
  const older = proposal({ proposalId: 'old', createdAt: '2026-10-10T06:00:00Z', proposedValue: 53 });
  const newer = proposal({ proposalId: 'new', createdAt: '2026-10-14T06:00:00Z', proposedValue: 51 });
  const done = proposal({ proposalId: 'done', status: 'approved', createdAt: '2026-10-01T06:00:00Z' });
  assert.deepEqual(sortPendingProposals([newer, done, older]).map((item) => item.proposalId), ['old', 'new']);
  assert.equal(pendingByMetric([older, newer, done]).restingHr?.proposalId, 'new');
  assert.equal(pendingByMetric([done]).restingHr, undefined);
});

test('history lines show approved changes with their source and rejections without values', () => {
  const lines = buildMetricHistoryLines([
    { at: '2026-10-15T08:00:00Z', metric: 'restingHr', oldValue: 55, newValue: 52, source: 'garmin', actor: 'coach@x', proposalId: 'p1' },
    { at: '2026-10-14T08:00:00Z', metric: 'maxHr', oldValue: 185, newValue: null, source: 'derived', actor: 'coach@x', proposalId: 'p2' },
    { at: '2026-10-13T08:00:00Z', metric: 'thresholdPaceSeconds', oldValue: 280, newValue: 275, source: 'coach', actor: 'coach@x', proposalId: null },
  ]);
  assert.deepEqual(lines.map(({ from, to, source, rejected }) => ({ from, to, source, rejected })), [
    { from: '55 bpm', to: '52 bpm', source: 'Garmin, approved by the coach', rejected: false },
    { from: null, to: null, source: 'Calculated', rejected: true },
    { from: '4:40 /km', to: '4:35 /km', source: 'Coach', rejected: false },
  ]);
  assert.equal(lines[0].date, '15/10/2026');
});

test('a max HR the server applied from a run does not say the coach approved it', () => {
  const [line] = buildMetricHistoryLines([
    { at: '2026-12-03T08:00:00Z', metric: 'maxHr', oldValue: 185, newValue: 189, source: 'garmin', actor: 'auto', proposalId: 'p1' },
  ]);
  assert.equal(line.source, 'Garmin');
  assert.equal(line.to, '189 bpm');
});

test('profile changes split into proposals for the anchors and a direct save for the rest', () => {
  const split = splitCoreMetricChanges({ phone: '050', lthr: 171, base10kPaceSeconds: 275, restingHr: null });
  assert.deepEqual(split.rest, { phone: '050' });
  assert.deepEqual(split.edits, [{ metric: 'thresholdPaceSeconds', value: 275 }, { metric: 'lthr', value: 171 }]);
  assert.deepEqual(split.cleared, ['restingHr']);
  assert.deepEqual(splitCoreMetricChanges({ goalName: 'Tel Aviv' }), { rest: { goalName: 'Tel Aviv' }, edits: [], cleared: [] });
});

test('the decision line names the athlete on the coach home and says workouts follow', () => {
  const approved = {
    kind: 'approved' as const,
    proposal: proposal(),
    result: { proposal: proposal({ status: 'approved' }), applied: { metric: 'restingHr' as const, value: 50, previousValue: 55 }, recomputeQueued: true },
  };
  assert.equal(describeDecision(approved, { withAthlete: true }), 'Approved. Dana Levi: Resting HR is now 50 bpm. Future workouts will be updated to match.');
  assert.equal(
    describeDecision({ ...approved, result: { ...approved.result, recomputeQueued: false } }),
    'Approved. Resting HR is now 50 bpm.',
  );
  assert.equal(describeDecision({ kind: 'rejected', proposal: proposal() }), 'Rejected. Resting HR stays 55 bpm.');
});

test('the health warning shows only for a linked athlete whose health export is off', () => {
  assert.equal(isGarminHealthExportBlocked({ connected: true, status: 'connected', healthExportAllowed: false }), true);
  assert.equal(isGarminHealthExportBlocked({ connected: false, status: 'syncing', healthExportAllowed: false }), true);
  assert.equal(isGarminHealthExportBlocked({ connected: true, status: 'connected', healthExportAllowed: true }), false);
  assert.equal(isGarminHealthExportBlocked({ connected: true, status: 'connected', healthExportAllowed: null }), false);
  assert.equal(isGarminHealthExportBlocked({ connected: true, status: 'connected' }), false);
  assert.equal(isGarminHealthExportBlocked({ connected: false, status: 'disconnected', healthExportAllowed: false }), false);
  assert.equal(isGarminHealthExportBlocked(null), false);
});

test('a race proposal names its source, distance and date', () => {
  const race = proposal({
    metric: 'thresholdPaceSeconds',
    source: 'derived',
    reason: 'race_result',
    evidence: { origin: 'activity', date: '2026-10-12', distanceKm: 10, timeSeconds: 2700, vdot: 52 },
  });
  assert.equal(describeProposalReason(race), 'From a race · 10 km · 12.10');
  const record = proposal({ reason: 'race_result', evidence: { origin: 'personal_record', date: '2026-09-01', distanceKm: 21.0975 } });
  assert.equal(describeProposalReason(record), 'From a race · 21.1 km · 01.09 · Personal record');
});

test('an athlete-entered personal record names the athlete, distance, time and date', () => {
  const entered = proposal({
    reason: 'race_result',
    source: 'athlete',
    evidence: { origin: 'personal_record', athleteEntered: true, date: '2026-10-12', distanceKm: 10, timeSeconds: 2480, vdot: 50 },
  });
  assert.equal(describeProposalReason(entered), 'Dana Levi entered a personal record in the profile on 15/10/2026: 10 km in 41:20, run on 12/10/2026.');
  const half = proposal({ reason: 'race_result', evidence: { origin: 'personal_record', athleteEntered: true, date: '2026-09-01', distanceKm: 21.0975, timeSeconds: 5400 } });
  assert.equal(describeProposalReason(half), 'Dana Levi entered a personal record in the profile on 15/10/2026: Half marathon in 1:30:00, run on 01/09/2026.');
});

test('personal record approval status: pending and rejected get a label, confirmed or missing do not', () => {
  assert.equal(personalRecordApprovalLabel('pending'), 'Waiting for coach approval');
  assert.equal(personalRecordApprovalLabel('rejected'), 'Not approved by the coach');
  assert.equal(personalRecordApprovalLabel(''), null);
  assert.equal(personalRecordApprovalLabel(undefined), null);
  assert.deepEqual(personalRecordStatuses({ fiveKm: { approvalStatus: 'pending' }, tenKm: {} }), { pb5k: 'pending', pb10k: '', pb15k: '', pbHalf: '', pbMarathon: '' });
  assert.deepEqual(personalRecordStatuses(null), { pb5k: '', pb10k: '', pb15k: '', pbHalf: '', pbMarathon: '' });
});

test('a race that beats the record gets the personal-record tag with its distance; other proposals do not', () => {
  const race = proposal({ reason: 'race_result', evidence: { origin: 'activity', activityId: 'r1', distanceKm: 10, timeSeconds: 2480, newPersonalRecord: true } });
  assert.equal(newRecordTag(race), 'Personal record · 10 km');
  const half = proposal({ reason: 'race_result', evidence: { origin: 'activity', distanceKm: 21.0975, newPersonalRecord: true } });
  assert.equal(newRecordTag(half), 'Personal record · Half marathon');
  assert.equal(newRecordTag(proposal({ reason: 'race_result', evidence: { origin: 'activity', distanceKm: 10, newPersonalRecord: false } })), null);
  assert.equal(newRecordTag(proposal({ reason: 'race_result', evidence: { origin: 'activity', distanceKm: 10 } })), null);
  assert.equal(newRecordTag(proposal({ reason: 'garmin_resting_hr', evidence: { newPersonalRecord: true, distanceKm: 10 } })), null);
  assert.equal(recordDistanceLabel(42.195), 'Marathon');
  assert.equal(recordDistanceLabel(5), '5 km');
});
