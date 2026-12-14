import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import type { WeekAutofillAthleteContext } from '../../api/planning-contracts.ts';
import { setLang } from '../../i18n/i18n.ts';
import { approvalBarText, ghostDetail, ghostLabel, parseHrInput, parseKmInput, qualityLine, summarizeApproval, warningText } from './week-autofill-view.ts';
import { adjustTarget, buildSettingsItems, draftFromContext, easyHrBand, easyHrOf } from './weekly-targets.ts';
import type { AutofillResult } from './week-autofill.ts';

setLang('he');

const result = (id: string, suggestedKm: number, warnings: AutofillResult['warnings'] = []): AutofillResult => ({
  athleteId: id,
  status: 'ok',
  targetKm: 100,
  plannedQualityKm: 30,
  plannedAutofillKm: 0,
  unplannedKm: 0,
  suggestedKm,
  gapKm: suggestedKm,
  suggestions: suggestedKm > 0 ? [{ id: 'sg', date: '2026-10-19', km: suggestedKm, kind: 'easy', slot: 'single', target: { mode: 'none' }, locked: false }] : [],
  warnings,
  unbalanced: false,
  removableIds: [],
  racePlans: [],
  raceKm: 0,
});

const ctx = (extra: Partial<WeekAutofillAthleteContext> = {}): WeekAutofillAthleteContext => ({
  athleteId: 'a1', targetKm: 80, targetIsCarried: true, previousWeekTargetKm: 75, previousWeekCompletedKm: 70, completedKm: 0,
  unplannedRuns: [], restDays: [5], restDaysThisWeek: null, longRunDay: 6,
  easyTarget: { mode: 'pace', easySlowPaceSeconds: 335, vdot: 48, hrLow: 150, hrHigh: 155, maxHr: 190 }, blockedDates: [], ...extra,
});

test('the meter line reads "30 quality · 70 suggested"', () => {
  assert.equal(qualityLine(result('a', 70)), '30 איכות · 70 מוצע');
  assert.equal(qualityLine({ plannedQualityKm: 30, plannedAutofillKm: 12, suggestedKm: 0 }), '30 איכות · 12 אושרו');
});

test('ghost labels: kind and km, then slot and target', () => {
  assert.equal(ghostLabel({ kind: 'easy', km: 8 }), 'קל · 8');
  assert.equal(ghostLabel({ kind: 'long', km: 26 }), 'ארוכה · 26');
  assert.equal(ghostLabel({ kind: 'long', km: 26, code: 'LNG · 26K@E' }), 'LNG · 26K@E');
  assert.deepEqual(ghostDetail({ slot: 'morning', target: { mode: 'pace', paceSeconds: 335 } }), { slot: 'בוקר', target: '5:35' });
  assert.deepEqual(ghostDetail({ slot: 'single', target: { mode: 'hr', hrLow: 150, hrHigh: 155 } }), { slot: '', target: '150-155' });
});

test('approve-all excludes athletes with warnings until they are approved on their own row', () => {
  const summary = summarizeApproval([result('a', 70), result('b', 40, [{ code: 'target_jump' }]), result('c', 0)]);
  assert.equal(summary.withSuggestions.length, 2);
  assert.deepEqual(summary.approvable.map((item) => item.athleteId), ['a']);
  assert.equal(summary.km, 110);
  assert.equal(summary.warned, 1);
  assert.equal(approvalBarText(summary), '110 ק"מ מוצעים ל-2 ספורטאים · אחד עם אזהרה');
  assert.equal(approvalBarText(summarizeApproval([result('a', 70)])), '70 ק"מ מוצעים לספורטאי אחד');
  assert.equal(approvalBarText(summarizeApproval([result('a', 70, [{ code: 'target_jump' }]), result('b', 20, [{ code: 'cannot_place' }])])), '90 ק"מ מוצעים ל-2 ספורטאים · 2 עם אזהרה');
});

test('warning texts are Hebrew', () => {
  for (const code of ['quality_over_30', 'target_jump', 'cannot_place', 'missing_pace'] as const) assert.match(warningText(code), /[א-ת]/);
});

test('input parsing', () => {
  assert.equal(parseKmInput('12,5'), 12.5);
  assert.equal(parseKmInput('0'), null);
  assert.equal(parseKmInput('abc'), null);
  assert.equal(parseHrInput('150'), 150);
  assert.equal(parseHrInput('15'), null);
});

// 2026-11-28: the coach typed a goal on a season week, regretted it, and had no way back to the plan's number.
test('weekly targets: a goal typed over the season plan goes back to the plan', () => {
  const typed = ctx({ targetKm: 60, targetIsCarried: false, targetFromSeason: false, seasonTargetKm: 66 });
  const draft = draftFromContext(typed);
  assert.equal(buildSettingsItems('a1', draft, typed), null);
  // "Back to the season plan" writes the plan's number; an emptied field means the same.
  assert.deepEqual(buildSettingsItems('a1', { ...draft, target: '66' }, typed, true), { athleteId: 'a1', clearTargetThisWeek: true });
  assert.deepEqual(buildSettingsItems('a1', { ...draft, target: ' ' }, typed), { athleteId: 'a1', clearTargetThisWeek: true });
  // Another number is still a typed goal.
  assert.deepEqual(buildSettingsItems('a1', { ...draft, target: '55' }, typed), { athleteId: 'a1', targetKm: 55 });
  // A week the plan already drives, or with no plan, clears nothing.
  const driven = ctx({ targetKm: 66, targetIsCarried: false, targetFromSeason: true, seasonTargetKm: 66 });
  assert.equal(buildSettingsItems('a1', draftFromContext(driven), driven), null);
  assert.equal(buildSettingsItems('a1', { ...draftFromContext(ctx()), target: '' }, ctx()), null);
});

test('weekly targets: only changed fields are sent', () => {
  const context = ctx();
  const draft = draftFromContext(context);
  assert.equal(buildSettingsItems('a1', draft, context), null);
  assert.deepEqual(buildSettingsItems('a1', { ...draft, target: '90' }, context), { athleteId: 'a1', targetKm: 90 });
  assert.deepEqual(buildSettingsItems('a1', { ...draft, restWeek: [2, 5] }, context), { athleteId: 'a1', restDaysThisWeek: [2, 5] });
  assert.deepEqual(buildSettingsItems('a1', { ...draft, restStanding: [] , easyMode: 'hr' }, context), { athleteId: 'a1', restDays: [], easyTargetMode: 'hr' });
  assert.equal(buildSettingsItems('a1', { ...draft, target: 'x' }, context), 'invalid');
  const oneWeek = buildSettingsItems('a1', { ...draft, target: '90' }, context, true);
  assert.equal(oneWeek !== null && typeof oneWeek === 'object' && oneWeek.targetThisWeekOnly, true);
  assert.equal(buildSettingsItems('a1', draft, context, true), null);
  assert.deepEqual(buildSettingsItems('a1', { ...draft, easyMode: 'hr', hrLow: '148', hrHigh: '156' }, context),
    { athleteId: 'a1', easyTargetMode: 'hr', easyHrLow: 148, easyHrHigh: 156 });
  assert.equal(buildSettingsItems('a1', { ...draft, easyMode: 'hr', hrLow: '160', hrHigh: '150' }, context), 'invalid_hr');
});

test('quick actions adjust from the typed target, else last week', () => {
  const context = ctx();
  assert.equal(adjustTarget({ ...draftFromContext(context), target: '100' }, context, 1.05), 105);
  assert.equal(adjustTarget({ ...draftFromContext(context), target: '' }, context, 0.9), 68);
  assert.equal(adjustTarget(undefined, undefined, 1.05), null);
});

test('the coach metrics card always shows the 70% heart-rate band, from the same rule', () => {
  const card = readFileSync('src/app/components/metrics/AthleteMetricsCard.tsx', 'utf8');
  assert.match(card, /easyHrBand\(data\?\.current\?\.maxHr\?\.value\)/);
  assert.match(card, /data-testid="easy-hr-band-row"/);
  // The range is isolated left-to-right inside the Hebrew line, so it never reads 131–126.
  assert.match(card, /ltr\(`\$\{easyBand\.low\}–\$\{easyBand\.high\}`\)/);
  assert.match(readFileSync('src/app/i18n/he/metrics.ts', 'utf8'), /"Heart-rate band 70%": "טווח דופק 70%"/);
});

test('easy heart-rate band is 70% of the athlete own max HR, 5 bpm wide', () => {
  assert.deepEqual(easyHrBand(184), { low: 124, high: 129 });
  assert.deepEqual(easyHrBand(187), { low: 126, high: 131 });
  assert.deepEqual(easyHrBand(194), { low: 131, high: 136 });
  assert.deepEqual(easyHrBand(177), { low: 119, high: 124 });
  assert.equal(easyHrBand(null), null);
  assert.equal(easyHrBand(40), null);
  const base = ctx();
  const withMax = { ...base, easyTarget: { ...base.easyTarget, hrLow: 131, hrHigh: 136, maxHr: 194 } };
  assert.deepEqual(easyHrOf(withMax), { low: 131, high: 136 });
  assert.equal(easyHrOf(undefined), undefined);
});
