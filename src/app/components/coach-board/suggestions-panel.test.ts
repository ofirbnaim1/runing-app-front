import assert from 'node:assert/strict';
import test from 'node:test';
import type { WeekAutofillAthleteContext } from '../../api/planning-contracts';
import { setLang } from '../../i18n/i18n.ts';
import type { AutofillResult } from './week-autofill.ts';
import { buildPanelCards, cardCompareLine, cardKmLine, filterPanelCards, isReadyCard, panelCount, proposedWeekKm, selectedIds } from './suggestions-panel.ts';

setLang('he');

function result(athleteId: string, suggestedKm: number, warned = false): AutofillResult {
  return {
    athleteId,
    targetKm: 80,
    plannedQualityKm: 40,
    plannedAutofillKm: 0,
    unplannedKm: 22,
    suggestedKm,
    suggestions: suggestedKm > 0 ? [{ id: `${athleteId}-1`, date: '2026-10-27', km: suggestedKm }] : [],
    warnings: warned ? [{ code: 'target_jump' }] : [],
    extension: null,
  } as unknown as AutofillResult;
}

const rows = [
  { athleteId: 'a', name: 'Dana' },
  { athleteId: 'b', name: 'Noa' },
  { athleteId: 'c', name: 'Yael' },
  { athleteId: 'd', name: 'Omer' },
];
const results = new Map([
  ['a', result('a', 18)],
  ['b', result('b', 10, true)],
  ['c', result('c', 0)],
  ['d', result('d', 0)],
]);
const contexts = new Map<string, WeekAutofillAthleteContext>([
  ['c', { rejectedAllThisWeek: true } as WeekAutofillAthleteContext],
  ['a', { rejectedDatesThisWeek: ['2026-10-29'] } as WeekAutofillAthleteContext],
]);

test('cards: athletes with work or a rejection, in board order; nothing to show is left out', () => {
  const cards = buildPanelCards(rows, results, contexts);
  assert.deepEqual(cards.map((card) => card.athleteId), ['a', 'b', 'c']);
  assert.equal(cards[2].hasWork, false);
  assert.equal(cards[2].rejectedAll, true);
  assert.equal(panelCount(cards), 2);
});

test('filters: all = with work, warned, rejected (week or days)', () => {
  const cards = buildPanelCards(rows, results, contexts);
  assert.deepEqual(filterPanelCards(cards, 'all').map((card) => card.athleteId), ['a', 'b']);
  assert.deepEqual(filterPanelCards(cards, 'warned').map((card) => card.athleteId), ['b']);
  assert.deepEqual(filterPanelCards(cards, 'rejected').map((card) => card.athleteId), ['a', 'c']);
});

test('selection: warned athletes start unselected, the coach picks override, select all includes them', () => {
  const cards = buildPanelCards(rows, results, contexts);
  assert.deepEqual(selectedIds(cards, {}), ['a']);
  assert.deepEqual(selectedIds(cards, { a: true, b: true }), ['a', 'b']);
  assert.deepEqual(selectedIds(cards, { a: false }), []);
  // A rejected week cannot be selected.
  assert.deepEqual(selectedIds(cards, { c: true }), ['a']);
});

test('the km line: planned of target and the suggested km', () => {
  assert.equal(cardKmLine(result('a', 18)), '62 מתוך 80 · מוצעים 18');
  assert.equal(cardKmLine(result('a', 0)), '62 מתוך 80');
});

test('a rejected week keeps its race-day plan: the card still has work to approve', () => {
  const race = { ...result('c', 0), racePlans: [{ date: '2026-10-30', status: 'ok', segments: [{ km: 5 }] }] } as unknown as AutofillResult;
  const cards = buildPanelCards([{ athleteId: 'c', name: 'Yael' }], new Map([['c', race]]), contexts);
  assert.equal(cards[0].rejectedAll, true);
  assert.equal(cards[0].hasWork, true);
});

test('"מוכנים": weeks with work, no warning and not rejected; the approve-ready button takes exactly these', () => {
  const cards = buildPanelCards(rows, results, contexts);
  assert.deepEqual(cards.filter(isReadyCard).map((card) => card.athleteId), ['a']);
  assert.deepEqual(filterPanelCards(cards, 'ready').map((card) => card.athleteId), ['a']);
  assert.deepEqual(filterPanelCards(cards, 'warned').map((card) => card.athleteId), ['b']);
});

test('the card compares the proposed week with the season plan when the plan built it, else shows a plain line', () => {
  const base = result('a', 18);
  assert.equal(proposedWeekKm(base), 80);
  const onPlan = { ...base, proposal: { season: { plannedKm: 80, weekNumber: 3, totalWeeks: 12 } } } as unknown as AutofillResult;
  assert.equal(cardCompareLine(onPlan, undefined).tone, 'ok');
  const offPlan = { ...base, proposal: { season: { plannedKm: 60, weekNumber: 3, totalWeeks: 12 } } } as unknown as AutofillResult;
  assert.equal(cardCompareLine(offPlan, undefined).tone, 'warn');
  assert.equal(cardCompareLine(base, undefined).tone, 'plain');
});
