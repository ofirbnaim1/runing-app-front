import type { ProposalReviewResponse, ProposalReviewRow } from '../../../api/proposal-review.ts';

// Pure counting for the coach's "proposal review" screen: how much of the week proposal was kept as it was.

/** The first week whose approvals were saved with the proposal next to them (the snapshot went live 2026-11-28). */
export const MEASURE_FROM = '2026-11-29';
export const PROPOSAL_REVIEW_PATH = '/planning/proposal-review';

/** unchanged / minor / replaced: the proposal had a run there. added: approved inside the proposal, not suggested by it.
 * manual: scheduled outside the proposal. */
export type ReviewVerdict = 'unchanged' | 'minor' | 'replaced' | 'added' | 'manual';
export const REVIEW_VERDICTS: readonly ReviewVerdict[] = ['unchanged', 'minor', 'replaced', 'added', 'manual'];

export function rowVerdict(row: Pick<ProposalReviewRow, 'proposal'>): ReviewVerdict {
  const proposal = row.proposal;
  if (!proposal) return 'manual';
  if (proposal.kind === 'none' || proposal.verdict === 'added') return 'added';
  return proposal.verdict === 'unchanged' || proposal.verdict === 'minor' || proposal.verdict === 'replaced' ? proposal.verdict : 'manual';
}

/** Run types that are not measured at this stage (the coach, 2026-11-28): only quality sessions and long runs are. */
const UNMEASURED_TYPES = new Set(['easy', 'recovery', 'warmup', 'race', 'strides', 'rest']);

/**
 * A quality session or a long run: the proposal had one there, or one was scheduled (the weekly autofill's own runs
 * are easy runs, race days and warm-ups).
 */
export function isKeyRow(row: Pick<ProposalReviewRow, 'workoutType' | 'proposal' | 'origin'>): boolean {
  const proposed = row.proposal?.kind ?? '';
  if (proposed === 'quality' || proposed === 'long') return true;
  return !UNMEASURED_TYPES.has((row.workoutType ?? '').trim().toLowerCase()) && row.origin !== 'week_autofill';
}

const DAY_MS = 86_400_000;
const toUtc = (date: string) => Date.parse(`${date.slice(0, 10)}T00:00:00Z`);
const toIso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** The Sunday that starts the week of `date` (yyyy-MM-dd). */
export function weekStartOf(date: string): string {
  const ms = toUtc(date);
  if (Number.isNaN(ms)) return date.slice(0, 10);
  return toIso(ms - new Date(ms).getUTCDay() * DAY_MS);
}

/** "29.11–5.12" */
export function weekRangeText(weekStart: string): string {
  const start = new Date(toUtc(weekStart));
  const end = new Date(toUtc(weekStart) + 6 * DAY_MS);
  return `${start.getUTCDate()}.${start.getUTCMonth() + 1}–${end.getUTCDate()}.${end.getUTCMonth() + 1}`;
}

export type ReviewCounts = Record<ReviewVerdict, number> & {
  total: number;
  /** Runs the proposal suggested and the coach scheduled: unchanged + minor + replaced. */
  proposed: number;
  /** Share of `proposed` kept exactly; null when nothing was proposed. */
  keptPercent: number | null;
  /** Share of `proposed` kept exactly or with a small change. */
  closePercent: number | null;
};

export function countVerdicts(rows: readonly Pick<ProposalReviewRow, 'proposal'>[]): ReviewCounts {
  const counts = { unchanged: 0, minor: 0, replaced: 0, added: 0, manual: 0 };
  for (const row of rows) counts[rowVerdict(row)] += 1;
  const proposed = counts.unchanged + counts.minor + counts.replaced;
  const percent = (part: number) => (proposed ? Math.round((part / proposed) * 100) : null);
  return { ...counts, total: rows.length, proposed, keptPercent: percent(counts.unchanged), closePercent: percent(counts.unchanged + counts.minor) };
}

/** Week starts that have rows, newest first. */
export function weeksOf(rows: readonly Pick<ProposalReviewRow, 'scheduledDate'>[]): string[] {
  return [...new Set(rows.map((row) => weekStartOf(row.scheduledDate)))].sort().reverse();
}

export function rowsOfWeek<T extends Pick<ProposalReviewRow, 'scheduledDate'>>(rows: readonly T[], weekStart: string | null): T[] {
  return weekStart ? rows.filter((row) => weekStartOf(row.scheduledDate) === weekStart) : [...rows];
}

export type AthleteReview = { athleteId: string; name: string; counts: ReviewCounts };

/** One line per athlete, by name. An athlete missing from `names` keeps an empty name (the screen shows a dash). */
export function athletesOf(rows: readonly ProposalReviewRow[], names: ReadonlyMap<string, string>): AthleteReview[] {
  const byAthlete = new Map<string, ProposalReviewRow[]>();
  for (const row of rows) byAthlete.set(row.athleteId, [...(byAthlete.get(row.athleteId) ?? []), row]);
  return [...byAthlete.entries()]
    .map(([athleteId, items]) => ({ athleteId, name: names.get(athleteId) ?? '', counts: countVerdicts(items) }))
    .sort((a, b) => a.name.localeCompare(b.name, 'he'));
}

/**
 * The week proposal's quality sessions and long runs nothing was scheduled for, once their day has passed (a day
 * still ahead may yet be scheduled). `week` null = every week.
 */
export function droppedCount(unscheduled: ProposalReviewResponse['unscheduled'], week: string | null, today: string): number {
  return (unscheduled ?? []).filter((item) => (!week || item.weekStart === week) && item.pick.date.slice(0, 10) < today).length;
}
