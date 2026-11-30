import type { WeekAutofillAthleteContext } from '../../api/planning-contracts.ts';
import { t } from '../../i18n/i18n.ts';
import type { GlassTone } from '../glass/glass-utils';
import { normalizeWorkoutType } from '../planning/workout-code.ts';
import { raceDayKm } from './race-plan.ts';
import { addDays, dayIndex, isAutofillOrigin, isLiveAssignment, isLongAssignment, weekDates, type AutofillAssignment, type AutofillResult, type AutofillSuggestion } from './week-autofill.ts';
import { hasApprovable } from './week-autofill-view.ts';

// The week proposal screens (coach only: Home card, "שבוע מוצע" list, athlete week, athletes-tab row).
// Pure helpers, tested in week-proposal-view.test.ts.

export type ProposalStatus = 'review' | 'ready' | 'approved' | 'planned' | 'rejected';

/** Review first, then ready, then the weeks already handled. */
export const STATUS_ORDER: Record<ProposalStatus, number> = { review: 0, ready: 1, approved: 2, planned: 3, rejected: 4 };

const dateOf = (value: string) => (value || '').slice(0, 10);

function inWeek(assignments: readonly AutofillAssignment[], weekStart: string): AutofillAssignment[] {
  const days = new Set(weekDates(weekStart));
  return assignments.filter((item) => isLiveAssignment(item) && days.has(dateOf(item.scheduledDate)));
}

/**
 * Where an athlete's week stands: rejected by the coach, something to look at first, ready to approve, already
 * approved (autofill runs on the board), or nothing left to propose (the coach planned the week).
 */
export function proposalStatus(input: {
  result: AutofillResult | undefined;
  context: Pick<WeekAutofillAthleteContext, 'rejectedAllThisWeek'> | undefined;
  assignments: readonly AutofillAssignment[];
  weekStart: string;
}): ProposalStatus {
  if (input.context?.rejectedAllThisWeek) return 'rejected';
  const result = input.result;
  if (result && hasApprovable(result)) {
    return result.warnings.length > 0 || (result.proposal?.review.length ?? 0) > 0 ? 'review' : 'ready';
  }
  return inWeek(input.assignments, input.weekStart).some(isAutofillOrigin) ? 'approved' : 'planned';
}

export function statusLabel(status: ProposalStatus): string {
  switch (status) {
    case 'review': return t('To review');
    case 'ready': return t('Ready');
    case 'approved': return t('Week approved');
    case 'rejected': return t('Rejected');
    default: return t('Planned by you');
  }
}

export function statusTone(status: ProposalStatus): GlassTone {
  switch (status) {
    case 'review': return 'partial';
    case 'ready': return 'good';
    case 'approved': return 'planned';
    case 'rejected': return 'bad';
    default: return 'neutral';
  }
}

export function countStatuses(statuses: Iterable<ProposalStatus>): Record<ProposalStatus, number> {
  const counts: Record<ProposalStatus, number> = { review: 0, ready: 0, approved: 0, planned: 0, rejected: 0 };
  for (const status of statuses) counts[status] += 1;
  return counts;
}

/** One day of the 7-day strip: its type colour, a short label and km. */
export type StripCell = {
  type: string;
  label: string;
  km: number;
  /** The coach scheduled it: the proposal does not touch it. */
  fixed: boolean;
};

const kmOf = (item: AutofillAssignment) => (item.estimatedDistanceMeters ?? 0) / 1000;
const round = (km: number) => Math.round(km);

function codeHead(code: string | null | undefined): string {
  return (code ?? '').split('·')[0].trim();
}

function assignmentType(item: AutofillAssignment): string {
  if (isLongAssignment(item)) return 'long';
  return normalizeWorkoutType(item.workoutType ?? '') || (isAutofillOrigin(item) ? 'easy' : 'other');
}

function assignmentLabel(item: AutofillAssignment): string {
  const type = assignmentType(item);
  if (type === 'long') return t('Long');
  if (type === 'easy' || type === 'recovery') return t('Easy');
  if (type === 'race') return t('Race');
  return codeHead(item.code) || t('Workout');
}

function suggestionType(item: AutofillSuggestion): string {
  return item.kind === 'quality' ? normalizeWorkoutType(item.workoutType ?? '') || 'other' : item.kind;
}

function suggestionLabel(item: AutofillSuggestion): string {
  if (item.kind === 'long') return t('Long');
  if (item.kind === 'easy') return t('Easy');
  return codeHead(item.code) || t('Workout');
}

/** A week as it is on the board: one cell per day (the biggest session leads, km summed). */
export function weekCells(weekStart: string, assignments: readonly AutofillAssignment[]): Array<StripCell | null> {
  const live = inWeek(assignments, weekStart);
  return weekDates(weekStart).map((date) => {
    const day = live.filter((item) => dateOf(item.scheduledDate) === date);
    if (day.length === 0) return null;
    const lead = [...day].sort((a, b) => kmOf(b) - kmOf(a))[0];
    return { type: assignmentType(lead), label: assignmentLabel(lead), km: round(day.reduce((sum, item) => sum + kmOf(item), 0)), fixed: !isAutofillOrigin(lead) };
  });
}

/** The proposed week: what is planned already plus the suggestions, the coach's own sessions marked fixed. */
export function proposedCells(weekStart: string, assignments: readonly AutofillAssignment[], result: AutofillResult | undefined): Array<StripCell | null> {
  const planned = weekCells(weekStart, assignments);
  return weekDates(weekStart).map((date, index) => {
    const own = planned[index];
    const runs = (result?.suggestions ?? []).filter((item) => item.date === date);
    const race = (result?.racePlans ?? []).find((plan) => plan.date === date);
    if (race) {
      const km = round(raceDayKm(race, true) + runs.reduce((sum, item) => sum + item.km, 0) + (own?.km ?? 0));
      return { type: 'race', label: t('Race'), km, fixed: false };
    }
    if (runs.length === 0) return own;
    const lead = runs.find((item) => item.kind === 'quality') ?? runs.find((item) => item.kind === 'long') ?? runs[0];
    const km = round(runs.reduce((sum, item) => sum + item.km, 0) + (own?.km ?? 0));
    return own?.fixed ? { ...own, km } : { type: suggestionType(lead), label: suggestionLabel(lead), km, fixed: false };
  });
}

export function cellsKm(cells: ReadonlyArray<StripCell | null>): number {
  return cells.reduce((sum, cell) => sum + (cell?.km ?? 0), 0);
}

export function recentAverageKm(context: Pick<WeekAutofillAthleteContext, 'history'> | undefined): number | null {
  const weeks = (context?.history?.recentWeeksKm ?? []).filter((km) => km > 0);
  return weeks.length === 0 ? null : Math.round(weeks.reduce((sum, km) => sum + km, 0) / weeks.length);
}

/** "12% more than the 3-week average", or nothing to compare to. */
export function deltaText(km: number, averageKm: number | null): string {
  if (averageKm == null || averageKm <= 0) return t('No recent weeks to compare');
  const percent = Math.round(((km - averageKm) / averageKm) * 100);
  if (percent === 0) return t('Like the 3-week average');
  return percent > 0
    ? t('{percent}% more than the 3-week average', { percent })
    : t('{percent}% less than the 3-week average', { percent: Math.abs(percent) });
}

export function qualityCount(cells: ReadonlyArray<StripCell | null>): number {
  return cells.filter((cell) => cell && !['easy', 'long', 'recovery', 'race', 'other'].includes(cell.type)).length;
}

export function longKmOf(result: AutofillResult | undefined, cells: ReadonlyArray<StripCell | null>): number | null {
  const suggested = result?.suggestions.find((item) => item.kind === 'long');
  if (suggested) return suggested.km;
  return cells.find((cell) => cell?.type === 'long')?.km ?? null;
}

/**
 * The proposal looks at next week, on every day of the week: the coach who builds a season on a Sunday finds the
 * weekly approval at once. Sending stays one week at a time.
 */
/** "שבוע מוצע" opens on the board: the proposed week with its suggestions open beside it; an athlete focuses the board on them. */
export function boardProposalPath(weekStart: string, athleteId?: string): string {
  const athlete = athleteId ? `&athleteId=${encodeURIComponent(athleteId)}` : '';
  return `/planning/assignments?week=${weekStart}&date=${weekStart}&panel=suggestions${athlete}`;
}

export function proposalWeekStart(today: string): string {
  return addDays(today, 7 - dayIndex(today));
}

/** "At the plan's {km} km", or how far the proposed week is from the season plan's week. */
export function planDeltaText(km: number, plannedKm: number): string {
  const gap = Math.round(km - plannedKm);
  if (Math.abs(gap) <= Math.max(1, Math.round(plannedKm * 0.05))) return t('By the season plan');
  return gap > 0
    ? t('{km} km over the season plan ({plan} km)', { km: gap, plan: plannedKm })
    : t('{km} km under the season plan ({plan} km)', { km: Math.abs(gap), plan: plannedKm });
}

/** "1–7.11", or "29.11–5.12" across months. */
export function weekRangeText(weekStart: string): string {
  const end = addDays(weekStart, 6);
  const [, startMonth, startDay] = weekStart.split('-').map(Number);
  const [, endMonth, endDay] = end.split('-').map(Number);
  return startMonth === endMonth ? `${startDay}–${endDay}.${endMonth}` : `${startDay}.${startMonth}–${endDay}.${endMonth}`;
}

export function shortDate(date: string): string {
  const [, month, day] = date.split('-').map(Number);
  return `${day}.${month}`;
}
