import type { ProposalReviewResponse, ProposalReviewRow, WeekProposalContext } from '../../../api/proposal-review.ts';
import { isKeyRow, rowVerdict, weekStartOf } from './proposal-review.ts';

// The coach's debrief of the week proposal, one entry per quality session or long run: what the system proposed,
// what the coach did with it, a score for the proposal and the conclusion drawn from the difference. Pure.

/**
 * kept: scheduled as proposed. edited: the same session, another day / content / length. replaced: another session.
 * added: the coach scheduled a session the proposal did not have. dropped: proposed, its day passed, nothing
 * scheduled. rejected: the coach rejected that day's proposal. pending: proposed, its day is still ahead.
 * unmeasured: no saved proposal for that week.
 */
export type DebriefStatus = 'kept' | 'edited' | 'replaced' | 'added' | 'dropped' | 'rejected' | 'pending' | 'unmeasured';
export const DEBRIEF_STATUSES: readonly DebriefStatus[] = ['kept', 'edited', 'replaced', 'added', 'dropped', 'rejected', 'pending', 'unmeasured'];

/** Why the score is what it is: the screen turns it into the conclusion sentence. */
export type DebriefFinding =
  | 'fit'
  | 'day'
  | 'dose'
  | 'length'
  | 'day_and_dose'
  | 'same_type'
  | 'other_type'
  | 'long_length'
  | 'missing'
  | 'not_needed'
  | 'rejected'
  | 'pending'
  | 'unmeasured';

export type DebriefSide = { date: string; code?: string | null; name?: string | null; distanceKm?: number | null };

export type DebriefItem = {
  key: string;
  athleteId: string;
  weekStart: string;
  /** The day the entry is listed under: the scheduled day, else the proposed one. */
  date: string;
  status: DebriefStatus;
  finding: DebriefFinding;
  /** 0-100, how well the proposal fit what the coach wanted; null when it does not count (pending, unmeasured). */
  score: number | null;
  proposed: DebriefSide | null;
  scheduled: DebriefSide | null;
  why: string | null;
  /** day / kind / workout / code / distance */
  changes: string[];
};

const day = (value: string) => value.slice(0, 10);

/** The workout family of a code: its Latin prefix ("TMPO·20m@T" → "TMPO"). */
export function familyOf(code?: string | null): string {
  return ((code ?? '').trim().match(/^[A-Za-z]+/)?.[0] ?? '').toUpperCase();
}

/**
 * The key the coach's note on an entry is saved under: the proposed session (its day and family) when there is one, so
 * a note written while it was still pending stays with it once it is scheduled; else the scheduled run itself.
 */
export function noteKeyOf(item: Pick<DebriefItem, 'key' | 'proposed'>): string {
  return item.proposed ? `p:${item.proposed.date}:${familyOf(item.proposed.code) || '-'}` : `a:${item.key}`;
}

/** "athlete|week|itemKey" → text. */
export function notesMap(notes: readonly { athleteId: string; weekStart: string; itemKey: string; text: string }[] = []): Map<string, string> {
  return new Map(notes.map((note) => [`${note.athleteId}|${note.weekStart}|${note.itemKey}`, note.text]));
}

function fromRow(row: ProposalReviewRow, measuredWeeks: ReadonlySet<string>): DebriefItem {
  const verdict = rowVerdict(row);
  const proposal = row.proposal ?? null;
  const weekStart = weekStartOf(row.scheduledDate);
  const scheduled: DebriefSide = { date: day(row.scheduledDate), code: row.code, name: row.name, distanceKm: row.distanceKm };
  const proposed: DebriefSide | null = proposal && proposal.kind !== 'none'
    ? { date: day(proposal.date), code: proposal.code, name: proposal.name, distanceKm: proposal.distanceKm }
    : null;
  const changes = proposal?.changes ?? (proposed && proposed.date !== scheduled.date ? ['day'] : []);
  const base = { key: row.assignedWorkoutId, athleteId: row.athleteId, weekStart, date: scheduled.date, proposed, scheduled, why: proposal?.why ?? null, changes };

  if (verdict === 'unchanged') return { ...base, status: 'kept', finding: 'fit', score: 100 };
  if (verdict === 'minor') {
    const movedDay = changes.includes('day');
    const content = changes.includes('code');
    const length = changes.includes('distance');
    if (movedDay && (content || length)) return { ...base, status: 'edited', finding: 'day_and_dose', score: 70 };
    if (content) return { ...base, status: 'edited', finding: 'dose', score: 75 };
    if (length) return { ...base, status: 'edited', finding: 'length', score: 80 };
    return { ...base, status: 'edited', finding: 'day', score: 90 };
  }
  if (verdict === 'replaced') {
    const sameWorkout = !changes.includes('workout') && !changes.includes('kind');
    if (sameWorkout && changes.includes('distance')) return { ...base, status: 'replaced', finding: 'long_length', score: 50 };
    const same = familyOf(proposed?.code) !== '' && familyOf(proposed?.code) === familyOf(scheduled.code) && !changes.includes('kind');
    return same ? { ...base, status: 'replaced', finding: 'same_type', score: 50 } : { ...base, status: 'replaced', finding: 'other_type', score: 25 };
  }
  if (verdict === 'added') return { ...base, status: 'added', finding: 'missing', score: 0 };
  // No comparison: a week with a saved proposal would have paired it, so this one has none.
  return measuredWeeks.has(`${row.athleteId}|${weekStart}`)
    ? { ...base, status: 'added', finding: 'missing', score: 0 }
    : { ...base, status: 'unmeasured', finding: 'unmeasured', score: null };
}

/**
 * Every measured entry of the range. `rejected`: athlete → week start → the days whose proposal the coach rejected
 * ("all" = the whole week). `today` yyyy-MM-dd: a proposed session whose day has passed with nothing scheduled was dropped.
 */
export function buildDebrief(
  response: Pick<ProposalReviewResponse, 'rows' | 'unscheduled' | 'weeks'>,
  today: string,
  rejected: ReadonlyMap<string, ReadonlySet<string>> = new Map(),
): DebriefItem[] {
  const measuredWeeks = new Set((response.weeks ?? []).map((week) => `${week.athleteId}|${week.weekStart}`));
  const items = (response.rows ?? []).filter(isKeyRow).map((row) => fromRow(row, measuredWeeks));
  for (const item of response.unscheduled ?? []) {
    const date = day(item.pick.date);
    const days = rejected.get(`${item.athleteId}|${item.weekStart}`);
    const wasRejected = Boolean(days && (days.has('all') || days.has(date)));
    const status: DebriefStatus = wasRejected ? 'rejected' : date < today ? 'dropped' : 'pending';
    items.push({
      key: `${item.athleteId}|${date}|${item.pick.kind}|${item.pick.templateId ?? item.pick.code ?? ''}`,
      athleteId: item.athleteId,
      weekStart: item.weekStart,
      date,
      status,
      finding: status === 'rejected' ? 'rejected' : status === 'dropped' ? 'not_needed' : 'pending',
      score: status === 'pending' ? null : 0,
      proposed: { date, code: item.pick.code, name: item.pick.name, distanceKm: item.pick.distanceKm },
      scheduled: null,
      why: item.pick.why ?? null,
      changes: [],
    });
  }
  return items.sort((a, b) => a.date.localeCompare(b.date) || a.key.localeCompare(b.key));
}

/** The average of the scored entries, rounded; null when none is scored. */
export function debriefScore(items: readonly Pick<DebriefItem, 'score'>[]): number | null {
  const scored = items.filter((item) => item.score != null);
  if (scored.length === 0) return null;
  return Math.round(scored.reduce((sum, item) => sum + (item.score ?? 0), 0) / scored.length);
}

export type DebriefCounts = Record<DebriefStatus, number>;

export function debriefCounts(items: readonly Pick<DebriefItem, 'status'>[]): DebriefCounts {
  const counts = { kept: 0, edited: 0, replaced: 0, added: 0, dropped: 0, rejected: 0, pending: 0, unmeasured: 0 };
  for (const item of items) counts[item.status] += 1;
  return counts;
}

/** The finding that came up most among the entries that were not kept (ties: the lower score first); null when all fit. */
export function mainFinding(items: readonly Pick<DebriefItem, 'finding' | 'score'>[]): { finding: DebriefFinding; count: number } | null {
  const tally = new Map<DebriefFinding, { count: number; score: number }>();
  for (const item of items) {
    if (item.score == null || item.finding === 'fit') continue;
    const entry = tally.get(item.finding) ?? { count: 0, score: item.score };
    tally.set(item.finding, { count: entry.count + 1, score: Math.min(entry.score, item.score) });
  }
  const top = [...tally.entries()].sort((a, b) => b[1].count - a[1].count || a[1].score - b[1].score)[0];
  return top ? { finding: top[0], count: top[1].count } : null;
}

export type AthleteWeekDebrief = {
  athleteId: string;
  name: string;
  weekStart: string;
  score: number | null;
  counts: DebriefCounts;
  main: { finding: DebriefFinding; count: number } | null;
  context: WeekProposalContext | null;
  items: DebriefItem[];
};

/** One block per athlete and week, the newest week first, then by name. */
export function athleteWeeks(
  items: readonly DebriefItem[],
  names: ReadonlyMap<string, string>,
  weeks: ProposalReviewResponse['weeks'] = [],
): AthleteWeekDebrief[] {
  const contexts = new Map((weeks ?? []).map((week) => [`${week.athleteId}|${week.weekStart}`, week.context ?? null]));
  const groups = new Map<string, DebriefItem[]>();
  for (const item of items) {
    const key = `${item.athleteId}|${item.weekStart}`;
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  return [...groups.entries()]
    .map(([key, list]) => ({
      athleteId: list[0].athleteId,
      name: names.get(list[0].athleteId) ?? '',
      weekStart: list[0].weekStart,
      score: debriefScore(list),
      counts: debriefCounts(list),
      main: mainFinding(list),
      context: contexts.get(key) ?? null,
      items: list,
    }))
    .sort((a, b) => b.weekStart.localeCompare(a.weekStart) || a.name.localeCompare(b.name, 'he'));
}
