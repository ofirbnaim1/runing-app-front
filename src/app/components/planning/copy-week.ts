import type { CopyAssignmentWeekRequest, PlanningOwnershipInput } from '../../api/planning-contracts.ts';
import { formatWeekLabel, isWeekStart, shiftWeeks, startOfWeek, weeksBetween } from './schedule-weeks.ts';

// "Copy this week to…" on Scheduled Workouts: the target week, the scope (the board's current
// filter or the whole club), the request and the result line with Undo. Weeks start on Sunday,
// as the copy-week endpoint requires. Pure (no React) so the rules are unit-tested.

export type CopyWeekScope = 'filter' | 'club';

export type CopyWeekFilter = {
  athleteId?: string;
  groupId?: string;
};

export type CopyWeekFilterScope =
  | { kind: 'athlete'; id: string }
  | { kind: 'group'; id: string };

/** The board's filter as a copy scope: one athlete wins over a group; null means no filter. */
export function resolveCopyWeekFilterScope(filter: CopyWeekFilter): CopyWeekFilterScope | null {
  const athleteId = filter.athleteId?.trim();
  if (athleteId) return { kind: 'athlete', id: athleteId };
  const groupId = filter.groupId?.trim();
  if (groupId) return { kind: 'group', id: groupId };
  return null;
}

/** Next week: the default target. */
export function defaultCopyTarget(sourceWeekStart: string): string {
  return shiftWeeks(sourceWeekStart, 1);
}

/** '' when the copy can be sent. */
export function validateCopyWeek(sourceWeekStart: string, targetWeekStart: string): string {
  if (!isWeekStart(sourceWeekStart) || !isWeekStart(targetWeekStart)) return 'Weeks start on Sunday. Pick the week again.';
  if (sourceWeekStart === targetWeekStart) return 'Pick a different week to copy to.';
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
  if (filterScope?.kind === 'group') request.groupId = filterScope.id;
  return request;
}

/** "Next week · Oct 18 – 24", "In 3 weeks · Nov 1 – 7", "Last week · Oct 4 – 10". */
export function describeCopyTarget(sourceWeekStart: string, targetWeekStart: string): string {
  const weeks = weeksBetween(sourceWeekStart, targetWeekStart);
  const range = formatWeekLabel(targetWeekStart);
  let relative = '';
  if (weeks === 1) relative = 'Next week';
  else if (weeks === -1) relative = 'Last week';
  else if (weeks !== null && weeks > 1) relative = `In ${weeks} weeks`;
  else if (weeks !== null && weeks < -1) relative = `${-weeks} weeks earlier`;
  else if (weeks === 0) relative = 'Same week';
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
  const already = skipped > 0 ? ` · ${skipped} already there` : '';
  if (created === 0) return skipped > 0 ? `Nothing new to copy${already}` : 'Nothing to copy from this week';
  return `Copied ${created} ${created === 1 ? 'workout' : 'workouts'}${already}`;
}

/** Undo cancels the new copies' batch, so it needs a batch with something in it. */
export function canUndoCopyWeek(result: CopyWeekOutcome): boolean {
  return Boolean(result.assignmentBatchId) && result.createdCount > 0;
}

/** After Undo (batch cancel): "Removed the 12 copies." */
export function describeCopyUndo(response: { cancelledCount: number; failedCount: number }): string {
  const removed = Math.max(0, response.cancelledCount);
  const noun = removed === 1 ? 'copy' : 'copies';
  if (response.failedCount > 0) return `Removed ${removed} ${noun}; ${response.failedCount} could not be removed.`;
  return removed === 1 ? 'Removed the copy.' : `Removed the ${removed} copies.`;
}
