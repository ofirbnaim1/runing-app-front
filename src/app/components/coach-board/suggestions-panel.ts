import { t } from '../../i18n/i18n.ts';
import type { WeekAutofillAthleteContext } from '../../api/planning-contracts';
import type { AutofillResult } from './week-autofill.ts';
import { hasApprovable, racesMissingGoal } from './week-autofill-view.ts';
import { deltaText, planDeltaText, recentAverageKm } from './week-proposal-view.ts';

// The suggestions panel beside the Library (pure, tested in suggestions-panel.test.ts): one card per athlete
// with something to review, the filter chips, and which cards start selected.

export type PanelFilter = 'all' | 'warned' | 'ready' | 'rejected';

export type PanelCard = {
  athleteId: string;
  name: string;
  result: AutofillResult;
  /** Suggested runs (or a run to lengthen) to approve. */
  hasWork: boolean;
  warned: boolean;
  /** The whole week was rejected. */
  rejectedAll: boolean;
  /** Days whose run was rejected. */
  rejectedDates: string[];
  /** Races that still need a goal time (or a distance) before a plan can be offered. */
  missingGoal: boolean;
};

type Row = { athleteId: string; name: string };

export function buildPanelCards(
  rows: ReadonlyArray<Row>,
  results: ReadonlyMap<string, AutofillResult>,
  contexts: ReadonlyMap<string, WeekAutofillAthleteContext>,
): PanelCard[] {
  const cards: PanelCard[] = [];
  rows.forEach((row) => {
    const result = results.get(row.athleteId);
    if (!result) return;
    const context = contexts.get(row.athleteId);
    const rejectedAll = context?.rejectedAllThisWeek ?? false;
    const rejectedDates = context?.rejectedDatesThisWeek ?? [];
    // A rejected week has no runs or extension left, but its race-day plans still wait for the coach.
    const hasWork = hasApprovable(result) || result.extension != null;
    const missingGoal = racesMissingGoal(result).length > 0;
    if (!hasWork && !missingGoal && !rejectedAll && rejectedDates.length === 0) return;
    // A proposal with something to look at first (pain, no recent runs) is never selected by default.
    const warned = hasWork && (result.warnings.length > 0 || (result.proposal?.review.length ?? 0) > 0);
    cards.push({ athleteId: row.athleteId, name: row.name, result, hasWork, warned, rejectedAll, rejectedDates, missingGoal });
  });
  return cards;
}

export function filterPanelCards(cards: readonly PanelCard[], filter: PanelFilter): PanelCard[] {
  if (filter === 'warned') return cards.filter((card) => card.warned);
  if (filter === 'ready') return cards.filter(isReadyCard);
  if (filter === 'rejected') return cards.filter((card) => card.rejectedAll || card.rejectedDates.length > 0);
  return cards.filter((card) => card.hasWork || card.missingGoal);
}

/** A week to approve with nothing to look at first: "אישור N מוכנים" approves exactly these. */
export function isReadyCard(card: PanelCard): boolean {
  return card.hasWork && !card.warned && !card.rejectedAll;
}

/** Warned athletes are not selected until the coach picks them (or "Select all"). */
export function selectedByDefault(card: PanelCard): boolean {
  return card.hasWork && !card.warned;
}

/** The ids selected now: the coach's own picks over the default. Only cards with work can be selected. */
export function selectedIds(cards: readonly PanelCard[], picks: Readonly<Record<string, boolean>>): string[] {
  return cards.filter((card) => card.hasWork && (picks[card.athleteId] ?? selectedByDefault(card))).map((card) => card.athleteId);
}

/** The tab's count: athletes with something to approve. */
export function panelCount(cards: readonly PanelCard[]): number {
  return cards.filter((card) => card.hasWork).length;
}

function round(km: number): number {
  return Math.round(km * 10) / 10;
}

/** "62 מתוך 80 · מוצעים 18 · תחרות 10.2". */
export function cardKmLine(result: AutofillResult): string {
  const solid = round(result.plannedQualityKm + result.plannedAutofillKm + result.unplannedKm);
  const suggested = round(result.suggestedKm + (result.extension ? result.extension.toKm - result.extension.fromKm : 0));
  const race = round(result.raceKm ?? 0);
  // A target the system only proposed is not the coach's: no "of". Past a real one, "of" reads as a typo.
  const target = result.targetIsProposal ? null : result.targetKm;
  const head = target == null ? String(solid)
    : solid > target ? t('{done} · target {target}', { done: solid, target })
    : t('{planned} of {target}', { planned: solid, target });
  const parts = [head];
  if (suggested > 0) parts.push(t('suggested {km}', { km: suggested }));
  if (race > 0) parts.push(t('race {km}', { km: race }));
  return parts.join(' · ');
}

/** The whole proposed week: what is planned plus the suggestions and the race day. */
export function proposedWeekKm(result: AutofillResult): number {
  return round(result.plannedQualityKm + result.plannedAutofillKm + result.unplannedKm + result.suggestedKm
    + (result.extension ? result.extension.toKm - result.extension.fromKm : 0) + (result.raceKm ?? 0));
}

/**
 * How the proposed week compares, as on the week proposal screen: against the season plan's week when the plan
 * built it, else against the 3-week average. `onPlan` marks a week that sits on the plan.
 */
export function cardCompareLine(result: AutofillResult, context: Pick<WeekAutofillAthleteContext, 'history'> | undefined): { text: string; tone: 'ok' | 'warn' | 'plain' } {
  const km = proposedWeekKm(result);
  const planKm = result.proposal?.season?.plannedKm;
  if (planKm != null) {
    const text = planDeltaText(km, planKm);
    return { text, tone: text === t('By the season plan') ? 'ok' : 'warn' };
  }
  return { text: deltaText(km, recentAverageKm(context)), tone: 'plain' };
}
