import assert from 'node:assert/strict';
import test from 'node:test';
import { setLang } from '../../i18n/i18n.ts';
import type { AutofillAssignment, AutofillResult, AutofillSuggestion } from './week-autofill.ts';
import {
  cellsKm,
  countStatuses,
  deltaText,
  planDeltaText,
  proposalStatus,
  proposalWeekStart,
  proposedCells,
  qualityCount,
  weekCells,
  weekRangeText,
} from './week-proposal-view.ts';

setLang('he');

const WEEK = '2026-11-01'; // a Sunday

const assignment = (id: string, date: string, extra: Partial<AutofillAssignment> = {}): AutofillAssignment => ({
  assignedWorkoutId: id,
  scheduledDate: date,
  status: 'assigned',
  estimatedDistanceMeters: 10_000,
  ...extra,
});

const suggestion = (date: string, km: number, kind: AutofillSuggestion['kind'], extra: Partial<AutofillSuggestion> = {}): AutofillSuggestion => ({
  id: `sg:${date}:${kind}:single`,
  date,
  km,
  kind,
  slot: 'single',
  target: { mode: 'none' },
  locked: false,
  ...extra,
});

const result = (suggestions: AutofillSuggestion[], extra: Partial<AutofillResult> = {}): AutofillResult => ({
  athleteId: 'a1',
  status: 'ok',
  targetKm: 50,
  plannedQualityKm: 0,
  qualityCount: 0,
  qualityDoneCount: 0,
  plannedAutofillKm: 0,
  unplannedKm: 0,
  suggestedKm: suggestions.reduce((sum, item) => sum + item.km, 0),
  gapKm: 0,
  suggestions,
  warnings: [],
  unbalanced: false,
  removableIds: [],
  extension: null,
  racePlans: [],
  raceKm: 0,
  ...extra,
});

const PROPOSAL = { phase: 'בנייה', reason: '', mode: 'normal' as const, volumeKm: 40, review: [], notes: [], whyLines: [] };

test('status: rejected, review, ready, approved, planned', () => {
  const base = { assignments: [], weekStart: WEEK };
  const runs = [suggestion('2026-11-02', 8, 'easy')];
  assert.equal(proposalStatus({ ...base, result: result(runs), context: { rejectedAllThisWeek: true } }), 'rejected');
  assert.equal(proposalStatus({ ...base, result: result(runs, { proposal: { ...PROPOSAL, review: ['כאב'] } }), context: {} }), 'review');
  assert.equal(proposalStatus({ ...base, result: result(runs, { proposal: PROPOSAL }), context: {} }), 'ready');
  assert.equal(proposalStatus({ ...base, assignments: [assignment('x', '2026-11-03', { origin: 'week_autofill' })], result: result([]), context: {} }), 'approved');
  assert.equal(proposalStatus({ ...base, result: result([]), context: {} }), 'planned');
  assert.deepEqual(countStatuses(['ready', 'ready', 'review']), { review: 1, ready: 2, approved: 0, planned: 0, rejected: 0 });
});

test('strips: the coach session stays fixed, suggestions fill the other days', () => {
  const own = [assignment('t', '2026-11-02', { workoutType: 'tempo', code: 'TMPO · 2×15m@T', estimatedDistanceMeters: 12_000 })];
  const runs = [
    suggestion('2026-11-03', 11, 'quality', { workoutType: 'intervals', code: 'INTV · 5×1K@I', templateId: 'int' }),
    suggestion('2026-11-07', 20, 'long'),
    suggestion('2026-11-05', 6, 'easy'),
  ];
  const cells = proposedCells(WEEK, own, result(runs));
  assert.equal(cells[0], null);
  assert.deepEqual(cells[1], { type: 'tempo', label: 'TMPO', km: 12, fixed: true });
  assert.equal(cells[2]?.label, 'INTV');
  assert.equal(cells[6]?.type, 'long');
  assert.equal(cellsKm(cells), 49);
  assert.equal(qualityCount(cells), 2);
  assert.equal(weekCells(WEEK, own).filter(Boolean).length, 1);
});

test('delta against the 3-week average', () => {
  assert.match(deltaText(55, 50), /10%/);
  assert.match(deltaText(45, 50), /10%/);
  assert.notEqual(deltaText(55, 50), deltaText(45, 50));
  assert.notEqual(deltaText(50, null), deltaText(50, 50));
});

test('a season week is measured against the plan, not the recent average', () => {
  assert.equal(planDeltaText(52, 52), planDeltaText(53, 52));
  assert.match(planDeltaText(60, 52), /8/);
  assert.match(planDeltaText(40, 52), /12/);
  assert.notEqual(planDeltaText(60, 52), planDeltaText(44, 52));
});

test('the proposal shows every day, for next week', () => {
  assert.equal(proposalWeekStart('2026-10-25'), WEEK); // Sunday: a season built today finds its weekly approval
  assert.equal(proposalWeekStart('2026-10-28'), WEEK); // Wednesday
  assert.equal(proposalWeekStart('2026-10-29'), WEEK); // Thursday
  assert.equal(proposalWeekStart('2026-10-31'), WEEK); // Saturday
  assert.equal(proposalWeekStart('2026-11-01'), '2026-11-08'); // Sunday: the new week started
  assert.equal(weekRangeText(WEEK), '1–7.11');
  assert.equal(weekRangeText('2026-11-29'), '29.11–5.12');
});

test('a race plan is the cell of its day: the race and its warm-up count in the week', () => {
  const plan = { date: '2026-11-07', status: 'ok', planKm: 15.25, segments: [{ distanceKm: 15.25, paceSeconds: 275 }], warmup: { enabled: true, km: 3, strides: 4 } } as unknown as AutofillResult['racePlans'][number];
  const cells = proposedCells(WEEK, [], { suggestions: [], racePlans: [plan] } as unknown as AutofillResult);
  assert.equal(cells[6]?.type, 'race');
  assert.ok((cells[6]?.km ?? 0) >= 18);
  assert.equal(qualityCount(cells), 0);
});
