// Coach "Today" list: attention rows (from the dashboard) and metric / race proposals (from the
// proposals endpoint) shown as one ranked list. Pure, no React, so it runs under `node --test`.

import type { MetricProposalDto } from '../api/athlete-metrics.ts';
import { getReasonUrgency } from './needsAttention.ts';
import type { InboxRow } from './coachInbox.ts';

export type ProposalKind = 'metric' | 'race' | 'easy';

export type TodayEntry =
  | { kind: 'attention'; key: string; row: InboxRow }
  | { kind: 'proposal'; key: string; proposal: MetricProposalDto; proposalKind: ProposalKind };

/** A race result waits as "race to approve"; every other proposal is a "metric to approve". */
export function getProposalKind(proposal: Pick<MetricProposalDto, 'reason'>): ProposalKind {
  return proposal.reason === 'race_result' ? 'race' : proposal.reason === 'easy_runs' ? 'easy' : 'metric';
}

/**
 * Open attention rows keep their urgency order. Metric proposals, then race proposals, slot in
 * after the Garmin reminder; standing reasons ("no run in 7 days") and unknown ones come last.
 */
export function mergeTodayEntries(
  openRows: ReadonlyArray<InboxRow>,
  proposals: ReadonlyArray<MetricProposalDto>,
): TodayEntry[] {
  const cut = getReasonUrgency('garmin_reconnect');
  const before = openRows.filter((row) => getReasonUrgency(row.reason) <= cut);
  const after = openRows.filter((row) => getReasonUrgency(row.reason) > cut);
  const asAttention = (row: InboxRow): TodayEntry => ({ kind: 'attention', key: row.key, row });
  const asProposal = (proposal: MetricProposalDto): TodayEntry => ({
    kind: 'proposal',
    key: `proposal::${proposal.proposalId}`,
    proposal,
    proposalKind: getProposalKind(proposal),
  });
  const pending = proposals.filter((proposal) => proposal.status === 'pending').map(asProposal);
  const metric = pending.filter((entry) => entry.kind === 'proposal' && entry.proposalKind === 'metric');
  const race = pending.filter((entry) => entry.kind === 'proposal' && entry.proposalKind === 'race');
  return [...before.map(asAttention), ...metric, ...race, ...after.map(asAttention)];
}

/** Number of athletes that need the coach: distinct athletes across open rows and proposals. */
export function countTodayAthletes(entries: ReadonlyArray<TodayEntry>): number {
  return new Set(entries.map((entry) => (entry.kind === 'attention' ? entry.row.athleteId : entry.proposal.athleteId))).size;
}
