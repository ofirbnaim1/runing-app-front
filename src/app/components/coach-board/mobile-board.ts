import { t } from '../../i18n/i18n.ts';
import type { WorkoutTypeValue } from '../planning/workout-code.ts';
import { BALANCE_TOLERANCE_KM, type AutofillResult } from './week-autofill.ts';

// The phone's coach board (board spec option B): the week as a grid, one focused day expanded to full cells and the
// other six days as slim stripes in the workout type's colour. Pure helpers only; MobileWeekBoard renders them.

/** One soft colour per workout type, the same on the stripes, the cells and the legend. */
export const TYPE_COLORS: Readonly<Record<WorkoutTypeValue, string>> = {
  intervals: '#e3a0ff',
  repetitions: '#b98cff',
  tempo: '#ff8fab',
  progression: '#ffb870',
  fartlek: '#78c8ff',
  hills: '#c4aa8c',
  long: '#4fd1c5',
  easy: '#5fd49a',
  recovery: '#8fc7a8',
  runwalk: '#8fc7a8',
  strides: '#a8e07a',
  test: '#ffd36b',
  race: '#ff7a5c',
  other: '#93a4ff',
};

export function typeColor(type: WorkoutTypeValue | string | null | undefined): string {
  return (type && TYPE_COLORS[type as WorkoutTypeValue]) || TYPE_COLORS.other;
}

/** Widths of the name column and of a slim (not focused) day; the focused day takes the rest. */
export const NAME_COLUMN = '6.25rem';
export const SLIM_DAY = '1.25rem';

/** The CSS grid columns: the name column, then the 7 days with only the focused one wide. */
export function gridColumns(focusIndex: number): string {
  const days = Array.from({ length: 7 }, (_, index) => (index === focusIndex ? 'minmax(0,1fr)' : SLIM_DAY));
  return [NAME_COLUMN, ...days].join(' ');
}

/** Km on the board this week right now (quality + approved easy runs + unplanned runs), to one decimal. */
export function scheduledKm(result: Pick<AutofillResult, 'plannedQualityKm' | 'plannedAutofillKm' | 'unplannedKm'>): number {
  return Math.round((result.plannedQualityKm + result.plannedAutofillKm + result.unplannedKm) * 10) / 10;
}

/**
 * How far the week passes the coach's target once the suggestions are approved: scheduled + suggested + race
 * against the target, over the balance tolerance; 0 when under it, with no target, or with a proposed one.
 */
export function weekOverTargetKm(
  result: Pick<AutofillResult, 'targetKm' | 'targetIsProposal' | 'plannedQualityKm' | 'plannedAutofillKm' | 'unplannedKm' | 'suggestedKm' | 'raceKm'>,
  active: boolean,
): number {
  if (result.targetKm == null || result.targetKm <= 0 || result.targetIsProposal) return 0;
  const planned = scheduledKm(result) + (active ? result.suggestedKm : 0) + (result.raceKm ?? 0);
  const over = Math.round((planned - result.targetKm) * 10) / 10;
  return over > BALANCE_TOLERANCE_KM ? over : 0;
}

/** The week's planned km against the target: "15/45 km", or "15 km" with no target, or '' with no week. */
export function weekKmText(result: Pick<AutofillResult, 'targetKm' | 'targetIsProposal' | 'plannedQualityKm' | 'plannedAutofillKm' | 'unplannedKm'> | null | undefined): string {
  if (!result) return '';
  const planned = scheduledKm(result);
  return !result.targetIsProposal && result.targetKm != null && result.targetKm > 0
    ? t('{planned}/{target} km', { planned, target: Math.round(result.targetKm) })
    : t('{planned} km', { planned });
}

/** The board's week line, the same as the computer's: km run of the target (or of the plan), and no target the system only proposed. */
export function boardWeekKmText(doneKm: number | undefined, result: Pick<AutofillResult, 'targetKm' | 'targetIsProposal' | 'plannedQualityKm' | 'plannedAutofillKm' | 'unplannedKm'> | null | undefined): string {
  if (!result) return '';
  const done = Math.round(doneKm ?? 0);
  if (result.targetIsProposal) return t('{planned} km', { planned: done });
  return t('{planned}/{target} km', { planned: done, target: Math.round(result.targetKm ?? scheduledKm(result)) });
}

/**
 * The bar beside that line (2026-12-18): the share of the same "done/target", 0 to 1. Null where the line shows
 * no target (a target the system only proposed, or none), so the bar never measures against a number not on screen.
 */
export function boardWeekKmFill(doneKm: number | undefined, result: Pick<AutofillResult, 'targetKm' | 'targetIsProposal' | 'plannedQualityKm' | 'plannedAutofillKm' | 'unplannedKm'> | null | undefined): number | null {
  if (!result || result.targetIsProposal) return null;
  const target = Math.round(result.targetKm ?? scheduledKm(result));
  if (!(target > 0)) return null;
  return Math.min(1, Math.max(0, Math.round(doneKm ?? 0) / target));
}

/** Share of the athletes with at least one workout on a day, 0 to 1 (the fill bar under the day). */
export function dayFill(scheduled: number, total: number): number {
  return total > 0 ? Math.min(1, Math.max(0, scheduled / total)) : 0;
}

/**
 * A finished horizontal swipe as a day step. The board is right to left: time runs leftwards, so a finger moving
 * right (dx > 0) brings the next day. Short or mostly vertical moves are not swipes (0).
 */
export function swipeStep(dx: number, dy: number, rtl = true): -1 | 0 | 1 {
  if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.5) return 0;
  const forward = rtl ? dx > 0 : dx < 0;
  return forward ? 1 : -1;
}

/** The next focused day: inside the week a new index, past an edge the neighbouring week and its first/last day. */
export function stepDay(index: number, step: -1 | 1): { index: number; week: -1 | 0 | 1 } {
  const next = index + step;
  if (next < 0) return { index: 6, week: -1 };
  if (next > 6) return { index: 0, week: 1 };
  return { index: next, week: 0 };
}
