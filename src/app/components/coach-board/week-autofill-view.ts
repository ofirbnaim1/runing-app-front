import { t, tn } from '../../i18n/i18n.ts';
import { raceDayKm, type RaceDayPlan } from './race-plan.ts';
import { formatTargetLine, type AutofillResult, type AutofillSlot, type AutofillSuggestion, type AutofillWarningCode } from './week-autofill.ts';

// Text and small calculations the board's autofill UI shares (pure, tested in week-autofill-view.test.ts).

export function warningText(code: AutofillWarningCode): string {
  switch (code) {
    case 'quality_over_30':
      return t('Quality runs are over 30% of the weekly target');
    case 'target_jump':
      return t('The target is more than 10% above last week');
    case 'cannot_place':
      return t('Cannot fit every run without breaking the limits');
    default:
      return t('No pace for easy runs: add a race result or max heart rate');
  }
}

export function slotLabel(slot: AutofillSlot): string {
  if (slot === 'morning') return t('Morning');
  if (slot === 'evening') return t('Evening');
  return '';
}

/** A key session (quality, or the long run from the Library) shows its code; an easy run "קל · 8". */
export function ghostLabel(item: Pick<AutofillSuggestion, 'kind' | 'km' | 'code'>): string {
  if ((item.kind === 'quality' || item.kind === 'long') && item.code) return item.code;
  return item.kind === 'long' ? t('Long · {km}', { km: item.km }) : t('Easy · {km}', { km: item.km });
}

/** The small line under a ghost: morning / evening, and the pace or heart-rate range. */
export function ghostDetail(item: Pick<AutofillSuggestion, 'slot' | 'target'>): { slot: string; target: string } {
  return { slot: slotLabel(item.slot), target: formatTargetLine(item.target) };
}

export function qualityLine(result: Pick<AutofillResult, 'plannedQualityKm' | 'plannedAutofillKm' | 'suggestedKm'>): string {
  const parts = [t('{km} quality', { km: round(result.plannedQualityKm) })];
  if (result.plannedAutofillKm > 0) parts.push(t('{km} approved', { km: round(result.plannedAutofillKm) }));
  if (result.suggestedKm > 0) parts.push(t('{km} suggested', { km: round(result.suggestedKm) }));
  return parts.join(' · ');
}

function round(km: number): number {
  return Math.round(km * 10) / 10;
}

/** Race-day plans ready to approve (a goal and a distance). */
export function readyRacePlans(result: Pick<AutofillResult, 'racePlans'>): RaceDayPlan[] {
  return (result.racePlans ?? []).filter((plan) => plan.status === 'ok' && plan.segments.length > 0);
}

/** Races still missing their goal time or distance. */
export function racesMissingGoal(result: Pick<AutofillResult, 'racePlans'>): RaceDayPlan[] {
  return (result.racePlans ?? []).filter((plan) => plan.status !== 'ok');
}

/** Something to approve: a suggested run or a race-day plan. */
export function hasApprovable(result: Pick<AutofillResult, 'suggestions' | 'racePlans'>): boolean {
  return result.suggestions.length > 0 || readyRacePlans(result).length > 0;
}

/** Km the approval adds: the suggested runs plus the race-day plans (race and warm-up). */
export function approvableKm(result: Pick<AutofillResult, 'suggestedKm' | 'racePlans'>): number {
  return result.suggestedKm + readyRacePlans(result).reduce((sum, plan) => sum + raceDayKm(plan, true), 0);
}

export type ApprovalSummary = {
  /** Athletes with at least one suggestion. */
  withSuggestions: AutofillResult[];
  /** Those approve-all includes: no warning (a warned athlete is approved on their own row). */
  approvable: AutofillResult[];
  km: number;
  warned: number;
};

export function summarizeApproval(results: readonly AutofillResult[]): ApprovalSummary {
  const withSuggestions = results.filter(hasApprovable);
  const approvable = withSuggestions.filter((item) => item.warnings.length === 0);
  return {
    withSuggestions,
    approvable,
    km: Math.round(withSuggestions.reduce((sum, item) => sum + approvableKm(item), 0)),
    warned: withSuggestions.length - approvable.length,
  };
}

/** "70 ק"מ מוצעים ל-3 ספורטאים · 1 עם אזהרה". */
export function approvalBarText(summary: ApprovalSummary): string {
  const count = summary.withSuggestions.length;
  const main = tn(count, '{km} km suggested for one athlete', '{km} km suggested for {count} athletes', { km: summary.km });
  if (summary.warned === 0) return main;
  return `${main} · ${tn(summary.warned, 'one with a warning', '{count} with a warning')}`;
}

/** Parses a km text such as "12" or "12.5" (comma too); null when it is not a usable distance. */
export function parseKmInput(text: string, max = 300): number | null {
  const value = Number(text.trim().replace(',', '.'));
  return Number.isFinite(value) && value > 0 && value <= max ? value : null;
}

export function parseHrInput(text: string): number | null {
  const value = Number(text.trim());
  return Number.isInteger(value) && value >= 40 && value <= 230 ? value : null;
}
