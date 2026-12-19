import { t, tn } from '../../i18n/i18n.ts';
import type {
  AssignmentRangeOperationResponse,
  AssignmentRangeScope,
  DeleteAssignmentRangeRequest,
  ShiftAssignmentRangeRequest,
  UndoAssignmentRangeRequest,
  UndoAssignmentRangeResponse,
} from '../../api/range-events-contracts.ts';
import type { PlanningOwnershipInput } from '../../api/planning-contracts.ts';
import { describeBoardDay } from './assignment-board.ts';
import { formatDayLabel } from './schedule-weeks.ts';
import { resolveCopyWeekFilterScope, type CopyWeekFilter } from './copy-week.ts';

// "Select range" on Scheduled workouts: pick days, then move them by N days or delete them. The rules
// (selection, limits, request bodies, the preview and result lines) live here, free of React, so they
// are unit-tested. Completed or matched workouts never move or disappear; the server enforces that and
// the preview says how many stay.

export const MAX_RANGE_DAYS = 56;
export const MAX_SHIFT_DAYS = 56;

export type RangeOperation = 'shift' | 'delete';
export type RangeScopeKind = 'filter' | 'club';

export type RangeFilter = CopyWeekFilter;

/** Days picked by tapping day headers: the first tap starts a range, the second ends it, a third starts again. */
export type RangeSelection = { start: string; end: string } | null;

function dayDiff(from: string, to: string): number {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return Number.NaN;
  return Math.round((b - a) / 86_400_000);
}

export function toggleRangeDay(selection: RangeSelection, date: string): RangeSelection {
  if (!selection || selection.start !== selection.end) return { start: date, end: date };
  if (date === selection.start) return null;
  return date < selection.start ? { start: date, end: selection.start } : { start: selection.start, end: date };
}

export function isDayInSelection(selection: RangeSelection, date: string): boolean {
  return Boolean(selection && date >= selection.start && date <= selection.end);
}

/** Number of days the selection covers (inclusive). */
export function rangeLength(from: string, to: string): number {
  const diff = dayDiff(from, to);
  return Number.isNaN(diff) ? 0 : diff + 1;
}

/** '' when the range can be sent. */
export function validateRange(from: string, to: string): string {
  if (!from || !to) return t('Pick the first and the last day.');
  if (Number.isNaN(dayDiff(from, to))) return t('Pick the first and the last day.');
  if (to < from) return t('The last day cannot be before the first day.');
  if (rangeLength(from, to) > MAX_RANGE_DAYS) return t('A range can cover at most 8 weeks.');
  return '';
}

export function clampShiftDays(days: number): number {
  if (!Number.isFinite(days)) return 0;
  return Math.max(-MAX_SHIFT_DAYS, Math.min(MAX_SHIFT_DAYS, Math.trunc(days)));
}

/** "2 days later", "3 days earlier", "1 day later"; '' for no move. */
export function describeShiftDays(days: number): string {
  if (days === 0) return '';
  const count = Math.abs(days);
  return days > 0
    ? tn(count, '{count} day later', '{count} days later')
    : tn(count, '{count} day earlier', '{count} days earlier');
}

/** "Thu, Oct 12" for one day, "Oct 12 – 18" for a range within a month, "Oct 28 – Nov 3" across months. */
export function describeRangeSpan(from: string, to: string): string {
  const start = describeBoardDay(from);
  const end = describeBoardDay(to);
  if (!start || !end) return '';
  if (from === to) return formatDayLabel(from);
  return start.month === end.month
    ? t('{month} {start} – {end}', { month: start.month, start: start.day, end: end.day })
    : t('{startMonth} {startDay} – {endMonth} {endDay}', { startMonth: start.month, startDay: start.day, endMonth: end.month, endDay: end.day });
}

/** Same rule as copy week: athlete filter, then the athletes the name search leaves, then the group. */
export function resolveRangeScope(scope: RangeScopeKind, filter: RangeFilter): Pick<AssignmentRangeScope, 'athleteIds' | 'groupId'> {
  if (scope !== 'filter') return {};
  const resolved = resolveCopyWeekFilterScope(filter);
  if (resolved?.kind === 'athlete') return { athleteIds: [resolved.id] };
  if (resolved?.kind === 'athletes') return { athleteIds: resolved.ids };
  if (resolved?.kind === 'group') return { groupId: resolved.id };
  return {};
}

type RequestInput = {
  owner: PlanningOwnershipInput;
  from: string;
  to: string;
  scope: RangeScopeKind;
  filter: RangeFilter;
};

export function buildShiftRequest(input: RequestInput & { days: number }): ShiftAssignmentRangeRequest {
  return {
    clubId: input.owner.clubId,
    coachEmail: input.owner.coachEmail,
    from: input.from,
    to: input.to,
    days: clampShiftDays(input.days),
    ...resolveRangeScope(input.scope, input.filter),
  };
}

export function buildDeleteRequest(input: RequestInput): DeleteAssignmentRangeRequest {
  return {
    clubId: input.owner.clubId,
    coachEmail: input.owner.coachEmail,
    from: input.from,
    to: input.to,
    ...resolveRangeScope(input.scope, input.filter),
  };
}

export function buildUndoRequest(
  owner: PlanningOwnershipInput,
  response: Pick<AssignmentRangeOperationResponse, 'undo'>,
): UndoAssignmentRangeRequest | null {
  if (!response.undo || response.undo.items.length === 0) return null;
  return { clubId: owner.clubId, coachEmail: owner.coachEmail, operation: response.undo.operation, items: response.undo.items };
}

type PreviewCounts = Pick<AssignmentRangeOperationResponse, 'affectedCount' | 'skippedCompletedCount' | 'skippedConflictCount'>;

/** The preview line: "3 workouts will move · 1 completed stays in place". */
export function describePreview(operation: RangeOperation, counts: PreviewCounts): string {
  const parts: string[] = [];
  const affected = Math.max(0, counts.affectedCount);
  const completed = Math.max(0, counts.skippedCompletedCount);
  const conflicts = Math.max(0, counts.skippedConflictCount);
  if (affected === 0) {
    parts.push(operation === 'shift' ? t('No workouts to move in these days') : t('No workouts to delete in these days'));
  } else {
    parts.push(operation === 'shift'
      ? tn(affected, '{count} workout will move', '{count} workouts will move')
      : tn(affected, '{count} workout will be deleted', '{count} workouts will be deleted'));
  }
  if (completed > 0) parts.push(tn(completed, '{count} completed stays in place', '{count} completed stay in place'));
  if (conflicts > 0) parts.push(tn(conflicts, '{count} stays because that day already has it', '{count} stay because that day already has them'));
  return parts.join(' · ');
}

/** Whether the confirm button should be enabled for this preview. */
export function canConfirmRange(preview: Pick<AssignmentRangeOperationResponse, 'affectedCount'> | null, days: number, operation: RangeOperation): boolean {
  if (!preview || preview.affectedCount <= 0) return false;
  return operation === 'delete' || days !== 0;
}

type ResultCounts = Pick<AssignmentRangeOperationResponse, 'affectedCount' | 'failedCount' | 'skippedCompletedCount'>;

/** After the change: "Moved 3 workouts 2 days later · 1 could not be moved". */
export function describeRangeResult(operation: RangeOperation, days: number, result: ResultCounts): string {
  const done = Math.max(0, result.affectedCount);
  const failed = Math.max(0, result.failedCount);
  let main: string;
  if (operation === 'shift') {
    main = tn(done, 'Moved {count} workout', 'Moved {count} workouts');
    const how = describeShiftDays(days);
    if (how && done > 0) main = `${main} ${how}`;
  } else {
    main = tn(done, 'Deleted {count} workout', 'Deleted {count} workouts');
  }
  if (failed === 0) return main;
  return t('{done} · {failed} could not be changed', { done: main, failed });
}

/** After Undo. */
export function describeRangeUndo(response: Pick<UndoAssignmentRangeResponse, 'operation' | 'restoredCount' | 'failedCount'>): string {
  const restored = Math.max(0, response.restoredCount);
  const main = response.operation === 'shift'
    ? tn(restored, 'Moved {count} workout back', 'Moved {count} workouts back')
    : tn(restored, 'Restored {count} workout', 'Restored {count} workouts');
  return response.failedCount > 0 ? t('{done} · {failed} could not be changed', { done: main, failed: response.failedCount }) : main;
}

/** Garmin note for the delete confirmation: how many of the workouts are on a watch. */
export function describeGarminNote(preview: Pick<AssignmentRangeOperationResponse, 'items'>): string {
  const onWatch = preview.items.filter((item) => item.wasOnGarmin).length;
  if (onWatch === 0) return '';
  return tn(onWatch, '{count} is on the athlete’s Garmin and will be updated there', '{count} are on athletes’ Garmin and will be updated there');
}
