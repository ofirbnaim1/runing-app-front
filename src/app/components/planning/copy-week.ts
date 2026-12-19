import { t, tn } from '../../i18n/i18n.ts';
import type { CopyAssignmentWeekRequest, PlanningOwnershipInput } from '../../api/planning-contracts.ts';
import { formatWeekLabel, isWeekStart, shiftWeeks, startOfWeek, weeksBetween } from './schedule-weeks.ts';

// "Copy this week to…" on Scheduled Workouts: the target week, the scope (the board's current
// filter or the whole club), the request and the result line with Undo. Weeks start on Sunday,
// as the copy-week endpoint requires. Pure (no React) so the rules are unit-tested.

export type CopyWeekScope = 'filter' | 'club';

export type CopyWeekFilter = {
  athleteId?: string;
  groupId?: string;
  /** The athletes the board's name search leaves (null/undefined = no search typed). */
  searchAthleteIds?: readonly string[] | null;
};

export type CopyWeekFilterScope =
  | { kind: 'athlete'; id: string }
  | { kind: 'athletes'; ids: string[] }
  | { kind: 'group'; id: string };

/**
 * The board's filter as a copy scope: the athlete filter, then the athletes the name search leaves
 * (it narrows inside a group too), then the group; null means everyone in the club.
 */
export function resolveCopyWeekFilterScope(filter: CopyWeekFilter): CopyWeekFilterScope | null {
  const athleteId = filter.athleteId?.trim();
  if (athleteId) return { kind: 'athlete', id: athleteId };
  const searched = [...new Set((filter.searchAthleteIds ?? []).map((id) => id.trim()).filter(Boolean))];
  if (searched.length === 1) return { kind: 'athlete', id: searched[0] };
  if (searched.length > 1) return { kind: 'athletes', ids: searched };
  const groupId = filter.groupId?.trim();
  if (groupId) return { kind: 'group', id: groupId };
  return null;
}

/**
 * The search left several athletes and the coach checked some of them (two with the same name: one of the two):
 * the scope narrows to the checked ones. Fewer than two in the search: nothing to pick, the filter as it is.
 */
export function withSearchPicks(filter: CopyWeekFilter, picked: readonly string[]): CopyWeekFilter {
  const searched = filter.athleteId?.trim() ? [] : (filter.searchAthleteIds ?? []);
  if (searched.length < 2) return filter;
  return { ...filter, searchAthleteIds: searched.filter((id) => picked.includes(id)) };
}

/** Nobody checked: the copy must wait (it never falls back to the group or the whole club). */
export function searchPicksMissing(filter: CopyWeekFilter, scope: CopyWeekScope, picked: readonly string[]): boolean {
  if (scope !== 'filter') return false;
  const narrowed = withSearchPicks(filter, picked);
  return narrowed !== filter && (narrowed.searchAthleteIds ?? []).length === 0;
}

/** Next week: the default target. */
export function defaultCopyTarget(sourceWeekStart: string): string {
  return shiftWeeks(sourceWeekStart, 1);
}

/** '' when the copy can be sent. */
export function validateCopyWeek(sourceWeekStart: string, targetWeekStart: string): string {
  if (!isWeekStart(sourceWeekStart) || !isWeekStart(targetWeekStart)) return t('Weeks start on Sunday. Pick the week again.');
  if (sourceWeekStart === targetWeekStart) return t('Pick a different week to copy to.');
  return '';
}

export function buildCopyWeekRequest(input: {
  owner: PlanningOwnershipInput;
  sourceWeekStart: string;
  targetWeekStart: string;
  scope: CopyWeekScope;
  filter: CopyWeekFilter;
}): CopyAssignmentWeekRequest {
  const request: CopyAssignmentWeekRequest = {
    clubId: input.owner.clubId,
    coachEmail: input.owner.coachEmail,
    sourceWeekStart: startOfWeek(input.sourceWeekStart),
    targetWeekStart: startOfWeek(input.targetWeekStart),
  };
  const filterScope = input.scope === 'filter' ? resolveCopyWeekFilterScope(input.filter) : null;
  if (filterScope?.kind === 'athlete') request.athleteIds = [filterScope.id];
  if (filterScope?.kind === 'athletes') request.athleteIds = filterScope.ids;
  if (filterScope?.kind === 'group') request.groupId = filterScope.id;
  return request;
}

/** "Next week · Oct 18 – 24", "In 3 weeks · Nov 1 – 7", "Last week · Oct 4 – 10". */
export function describeCopyTarget(sourceWeekStart: string, targetWeekStart: string): string {
  const weeks = weeksBetween(sourceWeekStart, targetWeekStart);
  const range = formatWeekLabel(targetWeekStart);
  let relative = '';
  if (weeks === 1) relative = t('Next week');
  else if (weeks === -1) relative = t('Last week');
  else if (weeks !== null && weeks > 1) relative = t('In {count} weeks', { count: weeks });
  else if (weeks !== null && weeks < -1) relative = t('{count} weeks earlier', { count: -weeks });
  else if (weeks === 0) relative = t('Same week');
  return [relative, range].filter(Boolean).join(' · ');
}

export type CopyWeekOutcome = {
  assignmentBatchId: string | null;
  createdCount: number;
  skippedCount: number;
};

/** "Copied 12 workouts · 2 already there". */
export function describeCopyWeekResult(result: CopyWeekOutcome): string {
  const created = Math.max(0, result.createdCount);
  const skipped = Math.max(0, result.skippedCount);
  if (created === 0) {
    return skipped > 0 ? t('Nothing new to copy · {skipped} already there', { skipped }) : t('Nothing to copy from this week');
  }
  const copied = tn(created, 'Copied {count} workout', 'Copied {count} workouts');
  return skipped > 0 ? t('{copied} · {skipped} already there', { copied, skipped }) : copied;
}

/** Undo cancels the new copies' batch, so it needs a batch with something in it. */
export function canUndoCopyWeek(result: CopyWeekOutcome): boolean {
  return Boolean(result.assignmentBatchId) && result.createdCount > 0;
}

/** After Undo (batch cancel): "Removed the 12 copies." */
export function describeCopyUndo(response: { cancelledCount: number; failedCount: number }): string {
  const removed = Math.max(0, response.cancelledCount);
  if (response.failedCount > 0) {
    return t('{removed}; {failed} could not be removed.', {
      removed: tn(removed, 'Removed {count} copy', 'Removed {count} copies'),
      failed: response.failedCount,
    });
  }
  return removed === 1 ? t('Removed the copy.') : t('Removed the {count} copies.', { count: removed });
}
