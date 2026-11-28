import type { WeekProposalPick } from '../../api/proposal-review';
import { isKeyByDefault } from '../planning/key-session.ts';
import { isLongAssignment, weekDates, type AutofillAssignment, type AutofillSuggestion } from './week-autofill.ts';

// The week proposal's own quality sessions and long runs, as the system makes them before the coach schedules any of
// them. Saved for every athlete whenever the proposal is computed (board, Home card, proposal screen), so every key
// session the coach schedules that week, from any screen, is measured against it (backend proposal review). Pure.

const day = (value: string) => value.slice(0, 10);

/** A quality session or long run already on the athlete's week (scheduled by the coach or approved). */
export function isKeyAssignment(item: AutofillAssignment): boolean {
  if ((item.status ?? '').toLowerCase() === 'cancelled') return false;
  // A race stays on the week: the proposal plans around it, it is not measured.
  if ((item.workoutType ?? '').toLowerCase() === 'race') return false;
  return isLongAssignment(item) || isKeyByDefault(item.workoutType, item.code);
}

/** The week without its key sessions: the engine then proposes as if the coach had not scheduled any yet. */
export function withoutWeekKeySessions<T extends AutofillAssignment>(assignments: readonly T[], weekStart: string): T[] {
  const days = new Set(weekDates(weekStart));
  return assignments.filter((item) => !(days.has(day(item.scheduledDate)) && isKeyAssignment(item)));
}

/** The coach already has a key session on that week: the snapshot saved now is the last one. */
export function weekHasKeySession(assignments: readonly AutofillAssignment[], weekStart: string): boolean {
  const days = new Set(weekDates(weekStart));
  return assignments.some((item) => days.has(day(item.scheduledDate)) && isKeyAssignment(item));
}

export function snapshotPicks(suggestions: readonly AutofillSuggestion[]): WeekProposalPick[] {
  return suggestions
    .filter((item) => item.kind === 'quality' || item.kind === 'long')
    .map((item) => ({
      date: item.date,
      kind: item.kind,
      templateId: item.templateId ?? null,
      code: item.custom?.code ?? item.code ?? null,
      name: item.custom?.name ?? item.name ?? null,
      distanceKm: item.km > 0 ? Math.round(item.km * 10) / 10 : null,
    }));
}

/** What was already sent this session (club, week, athlete, picks, frozen): the same snapshot is not posted twice. */
const sent = new Set<string>();

export function snapshotKey(clubId: string, weekStart: string, athleteId: string, frozen: boolean, picks: readonly WeekProposalPick[]): string {
  return [clubId, weekStart, athleteId, frozen ? 1 : 0, ...picks.map((pick) => `${pick.date}:${pick.kind}:${pick.templateId ?? pick.code ?? ''}:${pick.distanceKm ?? ''}`)].join('|');
}

/** Marks the keys as sent; returns only the new ones. */
export function takeUnsent(keys: readonly string[]): string[] {
  const fresh = keys.filter((key) => !sent.has(key));
  fresh.forEach((key) => sent.add(key));
  return fresh;
}

export function forgetSent(keys: readonly string[]): void {
  keys.forEach((key) => sent.delete(key));
}
