import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import type { MetricProposalDto } from '../api/athlete-metrics';
import { describeProposalReason, formatMetricValue, isPaceMetric, readEasyPaceProposal } from './athleteMetrics.ts';
import { getProposalKind } from './todayList.ts';

const read = (relativePath: string) => readFileSync(resolve(process.cwd(), relativePath), 'utf8');

function easy(overrides: Partial<MetricProposalDto> = {}): MetricProposalDto {
  return {
    proposalId: 'p-easy',
    athleteId: 'a1',
    metric: 'easyPaceSeconds',
    unit: 'sec_per_km',
    proposedValue: 345,
    currentValue: 360,
    source: 'derived',
    reason: 'easy_runs',
    evidence: { runCount: 12, medianPaceSeconds: 346, rangeFastSeconds: 320, rangeSlowSeconds: 360, vdot: 45, vdotLow: false },
    status: 'pending',
    createdAt: '2026-11-05T04:00:00Z',
    decidedAt: null,
    appliedValue: null,
    rejectReason: null,
    history: [],
    ...overrides,
  } as MetricProposalDto;
}

test('an easy_runs proposal is its own inbox kind and reads as a pace', () => {
  assert.equal(getProposalKind(easy()), 'easy');
  assert.equal(isPaceMetric('easyPaceSeconds'), true);
  assert.equal(formatMetricValue('easyPaceSeconds', 345), '5:45 /km');
  assert.equal(describeProposalReason(easy()), '12 easy runs in the last 8 weeks · median 5:46');
  assert.equal(describeProposalReason(easy({ evidence: {} })), 'From the easy runs of the last 8 weeks');
});

test('the paces card reads the suggestion, the range fast–slow and the VDOT-low signal', () => {
  assert.deepEqual(readEasyPaceProposal(easy()), { paceSeconds: 345, currentSeconds: 360, runCount: 12, medianSeconds: 346, range: '5:20–6:00', vdotLow: false });
  const low = readEasyPaceProposal(easy({ proposedValue: 320, evidence: { runCount: 9, medianPaceSeconds: 305, rangeFastSeconds: 320, rangeSlowSeconds: 360, vdotLow: true } }));
  assert.equal(low.vdotLow, true);
  assert.equal(low.medianSeconds, 305);
});

// Regression 2026-11-03: the inbox values sat in dir="ltr", so "5:45 דק'/ק"מ" put the Hebrew unit on the wrong side.
test('inbox proposal values follow their own direction', () => {
  const inbox = read('src/app/components/coach/CoachTodayInbox.tsx');
  assert.match(inbox, /<span className="g-num" dir="auto">\{formatMetricValue\(proposal\.metric, proposal\.currentValue\)\}/);
  assert.match(inbox, /<span className="g-num text-g-text" dir="auto">\{formatMetricValue\(proposal\.metric, proposal\.proposedValue\)\}/);
});

test('the coach paces card approves the easy pace in place and the metrics card leaves it there', () => {
  const card = read('src/app/components/coach/athlete-view/AthletePacesCard.tsx');
  assert.match(card, /reason === 'easy_runs'/);
  assert.match(card, /approveMetricProposal\(proposal\.proposalId\)/);
  assert.match(card, /rejectMetricProposal\(proposal\.proposalId\)/);
  assert.match(card, /row\.fromRuns/);
  assert.match(read('src/app/components/metrics/AthleteMetricsCard.tsx'), /item\.reason !== 'easy_runs'/);
});
