import type { SeasonApplyRow, SeasonApplyTarget } from '../../../api/planning-contracts.ts';
import { t } from '../../../i18n/i18n.ts';

// "Apply also to": what the sheet shows and sends. Pure helpers, tested in season-apply.test.ts.

/** What the coach typed for one athlete in the preview: text as typed, empty = read from the athlete. */
export type ApplyEdit = { start?: string; peak?: string };

/** A row the coach can tick: a plan can be built for the athlete. */
export const canApply = (row: SeasonApplyRow) => !row.blocked || row.blocked === 'has_plan';

/** The athletes ticked when the sheet opens: the same goal and level, with no plan of their own. */
export function initialPicks(rows: readonly SeasonApplyRow[]): string[] {
  return rows.filter((row) => canApply(row) && row.suggested && row.existing === 'none').map((row) => row.athleteId);
}

/** Suggested first, then the others a plan can be built for, then those it cannot; by name inside each. */
export function orderRows(rows: readonly SeasonApplyRow[], nameOf: (athleteId: string) => string): SeasonApplyRow[] {
  const rank = (row: SeasonApplyRow) => (!canApply(row) ? 2 : row.suggested ? 0 : 1);
  return [...rows].sort((a, b) => rank(a) - rank(b) || nameOf(a.athleteId).localeCompare(nameOf(b.athleteId), 'he'));
}

/** A typed km as a number; null when empty or not a positive number. */
export function typedKm(text: string | undefined): number | null {
  const value = Number((text ?? '').trim().replace(',', '.'));
  return (text ?? '').trim() !== '' && Number.isFinite(value) && value > 0 ? Math.round(value * 10) / 10 : null;
}

/** The target as the server reads it. An athlete with a plan is sent only as "replace": ticking them says so. */
export function toTarget(row: SeasonApplyRow, edit: ApplyEdit | undefined): SeasonApplyTarget {
  return {
    athleteId: row.athleteId,
    startingWeeklyKm: typedKm(edit?.start),
    peakWeeklyKm: typedKm(edit?.peak),
    replaceExisting: row.existing !== 'none',
  };
}

/** Why no plan can be built for the athlete. */
export function blockedText(row: SeasonApplyRow): string | null {
  switch (row.blocked) {
    case 'no_target_race': return t('No A race ahead: add a target race for the athlete first');
    case 'no_weeks': return t('The race is under a week away');
    default: return null;
  }
}

/** The line that says the athlete already has a plan, and what ticking them does. */
export function existingText(row: SeasonApplyRow): string | null {
  if (row.existing === 'approved') return t('Has an approved season plan. Ticking replaces it with a new draft');
  if (row.existing === 'draft') return t('Has a season plan draft. Ticking replaces it');
  return null;
}

/** The one-line summary under the name. */
export function matchText(row: SeasonApplyRow): string {
  if (!canApply(row)) return blockedText(row) ?? '';
  if (!row.sameDistance) return t('Another race distance');
  return row.suggested ? t('Same distance and a level near it') : t('Same distance, another level');
}

/** The button that makes the drafts. */
export function createLabel(count: number): string {
  return count === 1 ? t('Create one draft') : t('Create {count} drafts', { count });
}
